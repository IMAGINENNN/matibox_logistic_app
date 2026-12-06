using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Backend.DTOs;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;

namespace Backend.Services;

public record KitchenPdfParseResult(
    bool Success,
    string? ErrorMessage,
    string? KitchenHeading,
    DateOnly? DetectedDate,
    int? ReportedTotaltSum,
    List<ParsedPdfRowDto> Rows,
    List<string> Warnings
);

/// <summary>
/// Coordinate/layout-aware parser for MATiBOX kitchen summary PDFs.
/// Parses ONLY the main delivery summary table starting beneath "Helios- Oslo-kjøkken"
/// and stops strictly at its corresponding "TOTALT" row.
/// </summary>
public partial class KitchenPdfParserService
{
    private static readonly Dictionary<string, int> NorwegianMonths = new(StringComparer.OrdinalIgnoreCase)
    {
        ["januar"] = 1,
        ["februar"] = 2,
        ["mars"] = 3,
        ["april"] = 4,
        ["mai"] = 5,
        ["juni"] = 6,
        ["juli"] = 7,
        ["august"] = 8,
        ["september"] = 9,
        ["oktober"] = 10,
        ["november"] = 11,
        ["desember"] = 12
    };

    private sealed record VisualLine(double Y, List<Word> Words)
    {
        public string FullText => string.Join(" ", Words.OrderBy(w => w.BoundingBox.Left).Select(w => w.Text));
    }

    private sealed record ColumnBounds(
        double BarnehageEnd,
        double AdrEnd,
        double KlEnd,
        double TotStart,
        double TotEnd,
        double? StdStart,
        double? StdEnd
    );

    private sealed class MutableRow
    {
        public int PageNumber { get; init; }
        public List<string> NameAndPhoneLines { get; } = new();
        public List<string> AddressLines { get; } = new();
        public string RawTime { get; set; } = string.Empty;
        public string RawTot { get; set; } = string.Empty;
    }

    public KitchenPdfParseResult Parse(Stream pdfStream)
    {
        var warnings = new List<string>();
        try
        {
            using var document = PdfDocument.Open(pdfStream);
            return ParseDocument(document, warnings);
        }
        catch (Exception ex)
        {
            return new KitchenPdfParseResult(
                Success: false,
                ErrorMessage: $"Could not read PDF file: {ex.Message}",
                KitchenHeading: null,
                DetectedDate: null,
                ReportedTotaltSum: null,
                Rows: new List<ParsedPdfRowDto>(),
                Warnings: warnings
            );
        }
    }

    public KitchenPdfParseResult ParseBytes(byte[] bytes)
    {
        using var ms = new MemoryStream(bytes);
        return Parse(ms);
    }

    private KitchenPdfParseResult ParseDocument(PdfDocument document, List<string> warnings)
    {
        int startPageNumber = -1;
        int headerLineIndex = -1;
        string? kitchenHeading = null;
        DateOnly? detectedDate = null;
        ColumnBounds? columns = null;
        List<VisualLine>? startPageLines = null;

        // 1. Scan pages to locate the FIRST main "Helios- Oslo-kjøkken" summary table (never hardcode page numbers)
        foreach (var page in document.GetPages())
        {
            var lines = BuildVisualLines(page);
            if (lines.Count == 0)
                continue;

            int kitchenIdx = -1;
            bool hasExtraDeliveryBannerBeforeHeading = false;

            for (int i = 0; i < lines.Count; i++)
            {
                var lineText = CleanText(lines[i].FullText);

                if (IsExtraDeliveriesBanner(lineText))
                {
                    hasExtraDeliveryBannerBeforeHeading = true;
                }

                if (IsKitchenHeading(lineText))
                {
                    kitchenIdx = i;
                    kitchenHeading = lineText;
                    break;
                }
            }

            if (kitchenIdx < 0 || hasExtraDeliveryBannerBeforeHeading)
                continue;

            // Look below the kitchen heading for the summary date line and the table header row
            for (int i = kitchenIdx + 1; i < Math.Min(lines.Count, kitchenIdx + 10); i++)
            {
                var candidateText = CleanText(lines[i].FullText);
                if (detectedDate == null)
                {
                    var parsedDate = TryParseSummaryHeadingDate(candidateText);
                    if (parsedDate.HasValue)
                    {
                        detectedDate = parsedDate.Value;
                    }
                }

                var detectedColumns = TryDetectTableHeaderColumns(lines[i]);
                if (detectedColumns != null)
                {
                    startPageNumber = page.Number;
                    headerLineIndex = i;
                    columns = detectedColumns;
                    startPageLines = lines;
                    break;
                }
            }

            if (startPageNumber > 0)
                break;
        }

        if (startPageNumber < 0 || columns == null || startPageLines == null)
        {
            return new KitchenPdfParseResult(
                Success: false,
                ErrorMessage: "Could not locate the 'Helios- Oslo-kjøkken' main delivery summary table (expected columns: Barnehage, Adr, Kl, Tot).",
                KitchenHeading: kitchenHeading,
                DetectedDate: detectedDate,
                ReportedTotaltSum: null,
                Rows: new List<ParsedPdfRowDto>(),
                Warnings: warnings
            );
        }

        if (!detectedDate.HasValue)
        {
            warnings.Add("Could not detect delivery date from the summary heading beneath 'Helios- Oslo-kjøkken'.");
        }

        // 2. Walk lines from right below the header row across continuation pages until TOTALT
        var rawRows = new List<MutableRow>();
        MutableRow? currentRow = null;
        bool foundTotalt = false;
        int? reportedTotaltSum = null;

        for (int p = startPageNumber; p <= document.NumberOfPages && !foundTotalt; p++)
        {
            var page = document.GetPage(p);
            var lines = p == startPageNumber ? startPageLines : BuildVisualLines(page);
            int startIdx = p == startPageNumber ? headerLineIndex + 1 : 0;

            for (int i = startIdx; i < lines.Count; i++)
            {
                var line = lines[i];
                var fullText = CleanText(line.FullText);

                if (string.IsNullOrWhiteSpace(fullText))
                    continue;

                // Ignore headers, footers, URLs, print timestamps, and page numbers
                if (IsPageChromeOrFooter(line, page.Height, fullText))
                    continue;

                // On continuation pages, skip repeated table header rows or sub-header fragments like "Sign." / "mottatt"
                if (p > startPageNumber)
                {
                    var repeatedCols = TryDetectTableHeaderColumns(line);
                    if (repeatedCols != null)
                    {
                        columns = repeatedCols;
                        continue;
                    }

                    // If an extra delivery section or another kitchen heading appears BEFORE TOTALT, stop and report missing TOTALT
                    if (IsExtraDeliveriesBanner(fullText) || IsKitchenHeading(fullText))
                    {
                        break;
                    }
                }

                // Skip stray header continuation words on the start page (e.g., "mottatt" directly beneath "Sign.")
                if (p == startPageNumber && i <= headerLineIndex + 2 && IsHeaderContinuationLine(fullText))
                    continue;

                var barnehageWords = new List<Word>();
                var adrWords = new List<Word>();
                var klWords = new List<Word>();
                var stdHalVegWords = new List<Word>();
                var totWords = new List<Word>();

                foreach (var word in line.Words.OrderBy(w => w.BoundingBox.Left))
                {
                    double left = word.BoundingBox.Left;
                    double center = (word.BoundingBox.Left + word.BoundingBox.Right) / 2.0;

                    if (left < columns.BarnehageEnd)
                    {
                        barnehageWords.Add(word);
                    }
                    else if (left < columns.AdrEnd)
                    {
                        adrWords.Add(word);
                    }
                    else if (left < columns.KlEnd)
                    {
                        klWords.Add(word);
                    }
                    else if (center >= columns.TotStart && center <= columns.TotEnd)
                    {
                        totWords.Add(word);
                    }
                    else if (columns.StdStart.HasValue && left >= columns.KlEnd && center < columns.TotStart)
                    {
                        stdHalVegWords.Add(word);
                    }
                }

                var barnehageText = CleanText(string.Join(" ", barnehageWords.Select(w => w.Text)));
                var adrText = CleanText(string.Join(" ", adrWords.Select(w => w.Text)));
                var klText = CleanText(string.Join(" ", klWords.Select(w => w.Text)));
                var totText = CleanText(string.Join(" ", totWords.Select(w => w.Text)));
                var hasNumericStdHalVeg = stdHalVegWords.Any(w => int.TryParse(w.Text.Trim(), out _));

                // Check for TOTALT boundary row
                if (IsTotaltRow(barnehageText, totText, hasNumericStdHalVeg))
                {
                    if (int.TryParse(totText, NumberStyles.Integer, CultureInfo.InvariantCulture, out var totalSum))
                    {
                        reportedTotaltSum = totalSum;
                    }

                    foundTotalt = true;
                    break;
                }

                bool hasKl = !string.IsNullOrWhiteSpace(klText);
                bool hasNumericTot = int.TryParse(totText, NumberStyles.Integer, CultureInfo.InvariantCulture, out _);

                // A new delivery row starts when Kl, Tot, or Std/Hal/Veg numbers appear on the line
                bool startsNewRow = hasKl || hasNumericTot || hasNumericStdHalVeg;

                if (startsNewRow)
                {
                    currentRow = new MutableRow
                    {
                        PageNumber = p,
                        RawTime = klText,
                        RawTot = totText
                    };
                    if (!string.IsNullOrWhiteSpace(barnehageText))
                        currentRow.NameAndPhoneLines.Add(barnehageText);
                    if (!string.IsNullOrWhiteSpace(adrText))
                        currentRow.AddressLines.Add(adrText);
                    rawRows.Add(currentRow);
                }
                else if (currentRow != null)
                {
                    // Continuation line (including rows split across page boundaries)
                    if (!string.IsNullOrWhiteSpace(barnehageText))
                        currentRow.NameAndPhoneLines.Add(barnehageText);
                    if (!string.IsNullOrWhiteSpace(adrText))
                        currentRow.AddressLines.Add(adrText);
                }
            }
        }

        if (!foundTotalt)
        {
            return new KitchenPdfParseResult(
                Success: false,
                ErrorMessage: "Could not reliably identify the 'TOTALT' end boundary of the 'Helios- Oslo-kjøkken' delivery summary table. Import aborted to avoid importing incomplete or unrelated content.",
                KitchenHeading: kitchenHeading,
                DetectedDate: detectedDate,
                ReportedTotaltSum: null,
                Rows: new List<ParsedPdfRowDto>(),
                Warnings: warnings
            );
        }

        // 3. Finalize rows: separate names from telephone numbers, join addresses, normalize times
        var parsedRows = new List<ParsedPdfRowDto>(rawRows.Count);
        for (int idx = 0; idx < rawRows.Count; idx++)
        {
            var r = rawRows[idx];
            var (name, phone) = SplitNameAndPhone(r.NameAndPhoneLines);
            var address = JoinAddressLines(r.AddressLines);
            var normalizedTime = NormalizeDeliveryTime(r.RawTime);
            int? total = int.TryParse(r.RawTot, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsedTot)
                ? parsedTot
                : null;

            parsedRows.Add(new ParsedPdfRowDto(
                RowIndex: idx + 1,
                Name: name,
                Address: address,
                Contact: phone,
                RawTime: r.RawTime,
                NormalizedTime: normalizedTime,
                Total: total,
                PageNumber: r.PageNumber
            ));
        }

        if (parsedRows.Count == 0)
        {
            return new KitchenPdfParseResult(
                Success: false,
                ErrorMessage: "The 'Helios- Oslo-kjøkken' delivery summary table contained no delivery rows before 'TOTALT'.",
                KitchenHeading: kitchenHeading,
                DetectedDate: detectedDate,
                ReportedTotaltSum: reportedTotaltSum,
                Rows: parsedRows,
                Warnings: warnings
            );
        }

        var sumParsed = parsedRows.Sum(r => r.Total ?? 0);
        if (reportedTotaltSum.HasValue && reportedTotaltSum.Value != sumParsed)
        {
            warnings.Add($"Parsed total sum ({sumParsed}) differs from PDF TOTALT row ({reportedTotaltSum.Value}). Please verify rows before committing.");
        }

        return new KitchenPdfParseResult(
            Success: true,
            ErrorMessage: null,
            KitchenHeading: kitchenHeading,
            DetectedDate: detectedDate,
            ReportedTotaltSum: reportedTotaltSum,
            Rows: parsedRows,
            Warnings: warnings
        );
    }

    private static List<VisualLine> BuildVisualLines(Page page)
    {
        var words = page.GetWords().ToList();
        if (words.Count == 0)
            return new List<VisualLine>();

        // Sort top-to-bottom (higher Y = closer to top in PDF coordinates)
        var sorted = words
            .OrderByDescending(w => w.BoundingBox.Bottom)
            .ThenBy(w => w.BoundingBox.Left)
            .ToList();

        var lines = new List<VisualLine>();
        const double lineTolerance = 3.2;

        foreach (var word in sorted)
        {
            var existing = lines.FirstOrDefault(l => Math.Abs(l.Y - word.BoundingBox.Bottom) <= lineTolerance);
            if (existing != null)
            {
                existing.Words.Add(word);
            }
            else
            {
                lines.Add(new VisualLine(word.BoundingBox.Bottom, new List<Word> { word }));
            }
        }

        return lines.OrderByDescending(l => l.Y).ToList();
    }

    private static bool IsKitchenHeading(string text)
    {
        // Match "Helios- Oslo-kjøkken" with tolerance for spacing, capitalization, and hyphen/dash variants
        var normalized = NormalizeDashAndSpace(text);
        return KitchenHeadingRegex().IsMatch(normalized);
    }

    private static bool IsExtraDeliveriesBanner(string text)
    {
        var normalized = NormalizeDashAndSpace(text);
        return normalized.Contains("ekstra leveringer", StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsHeaderContinuationLine(string text)
    {
        var trimmed = text.Trim();
        return trimmed.Equals("mottatt", StringComparison.OrdinalIgnoreCase) ||
               trimmed.Equals("Sign.", StringComparison.OrdinalIgnoreCase) ||
               trimmed.Equals("Sign. mottatt", StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsPageChromeOrFooter(VisualLine line, double pageHeight, string text)
    {
        // Bottom margin print footer (URL, timestamp, page X of Y)
        if (line.Y < 65.0)
            return true;

        // Top right vendor watermark ("Levert av MatiBox AS")
        if (line.Y > pageHeight - 75.0 && text.Contains("Levert av MatiBox", StringComparison.OrdinalIgnoreCase))
            return true;

        if (text.Contains("http://", StringComparison.OrdinalIgnoreCase) ||
            text.Contains("https://", StringComparison.OrdinalIgnoreCase))
            return true;

        if (PageNumberFooterRegex().IsMatch(text))
            return true;

        if (PrintTimestampRegex().IsMatch(text))
            return true;

        return false;
    }

    private static ColumnBounds? TryDetectTableHeaderColumns(VisualLine line)
    {
        Word? barnehage = null;
        Word? adr = null;
        Word? kl = null;
        Word? std = null;
        Word? veg = null;
        Word? tot = null;
        Word? tidTemp = null;

        foreach (var w in line.Words)
        {
            var token = w.Text.Trim().TrimEnd('.', ':');
            if (token.Equals("Barnehage", StringComparison.OrdinalIgnoreCase))
                barnehage = w;
            else if (token.Equals("Adr", StringComparison.OrdinalIgnoreCase) || token.Equals("Adresse", StringComparison.OrdinalIgnoreCase))
                adr = w;
            else if (token.Equals("Kl", StringComparison.OrdinalIgnoreCase))
                kl = w;
            else if (token.Equals("Std", StringComparison.OrdinalIgnoreCase))
                std = w;
            else if (token.Equals("Veg", StringComparison.OrdinalIgnoreCase))
                veg = w;
            else if (token.Equals("Tot", StringComparison.OrdinalIgnoreCase) || token.Equals("To", StringComparison.OrdinalIgnoreCase))
                tot = w;
            else if (token.StartsWith("Tid", StringComparison.OrdinalIgnoreCase))
                tidTemp = w;
        }

        if (barnehage == null || adr == null || kl == null || tot == null)
            return null;

        // Verify left-to-right column order
        if (!(barnehage.BoundingBox.Left < adr.BoundingBox.Left &&
              adr.BoundingBox.Left < kl.BoundingBox.Left &&
              kl.BoundingBox.Left < tot.BoundingBox.Left))
        {
            return null;
        }

        double barnehageEnd = adr.BoundingBox.Left - 4.5;
        double adrEnd = kl.BoundingBox.Left - 4.5;
        double klEnd = std != null
            ? std.BoundingBox.Left - 6.0
            : tot.BoundingBox.Left - 10.0;

        double totStart = veg != null
            ? (veg.BoundingBox.Right + tot.BoundingBox.Left) / 2.0
            : tot.BoundingBox.Left - 12.0;

        double totEnd = tidTemp != null
            ? (tot.BoundingBox.Right + tidTemp.BoundingBox.Left) / 2.0
            : tot.BoundingBox.Right + 18.0;

        return new ColumnBounds(
            BarnehageEnd: barnehageEnd,
            AdrEnd: adrEnd,
            KlEnd: klEnd,
            TotStart: totStart,
            TotEnd: totEnd,
            StdStart: std?.BoundingBox.Left - 6.0,
            StdEnd: veg?.BoundingBox.Right + 6.0
        );
    }

    private static bool IsTotaltRow(string barnehageText, string totText, bool hasNumericStdHalVeg)
    {
        var cleaned = barnehageText.Trim().TrimEnd(':');
        if (!cleaned.Equals("TOTALT", StringComparison.OrdinalIgnoreCase) &&
            !cleaned.Equals("TOTAL", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return int.TryParse(totText, NumberStyles.Integer, CultureInfo.InvariantCulture, out _) || hasNumericStdHalVeg;
    }

    public static DateOnly? TryParseSummaryHeadingDate(string text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return null;

        var normalized = NormalizeDashAndSpace(text);

        // Pattern 1: "Leveringer - fredag 4. desember 2026" or "Leveringer 4. desember 2026"
        var m = NorwegianLongDateRegex().Match(normalized);
        if (m.Success)
        {
            var day = int.Parse(m.Groups["day"].Value, CultureInfo.InvariantCulture);
            var monthName = m.Groups["month"].Value.Trim();
            var year = int.Parse(m.Groups["year"].Value, CultureInfo.InvariantCulture);

            if (NorwegianMonths.TryGetValue(monthName, out var month))
            {
                try
                {
                    return new DateOnly(year, month, day);
                }
                catch (ArgumentOutOfRangeException)
                {
                }
            }
        }

        // Pattern 2: "Leveringer - 04.12.2026"
        if (normalized.Contains("leveringer", StringComparison.OrdinalIgnoreCase))
        {
            var numeric = NumericDateRegex().Match(normalized);
            if (numeric.Success)
            {
                var day = int.Parse(numeric.Groups["day"].Value, CultureInfo.InvariantCulture);
                var month = int.Parse(numeric.Groups["month"].Value, CultureInfo.InvariantCulture);
                var year = int.Parse(numeric.Groups["year"].Value, CultureInfo.InvariantCulture);
                try
                {
                    return new DateOnly(year, month, day);
                }
                catch (ArgumentOutOfRangeException)
                {
                }
            }
        }

        return null;
    }

    /// <summary>
    /// Normalizes time values like 10:30, 10.30, 0930, 1030, 9:45, 9.45 to strict "HH:mm".
    /// Returns null if missing or invalid (never invents a time).
    /// </summary>
    public static string? NormalizeDeliveryTime(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        var cleaned = raw.Trim();

        // Format: H:mm, HH:mm, H.mm, HH.mm
        var sepMatch = SeparatedTimeRegex().Match(cleaned);
        if (sepMatch.Success)
        {
            var h = int.Parse(sepMatch.Groups["h"].Value, CultureInfo.InvariantCulture);
            var m = int.Parse(sepMatch.Groups["m"].Value, CultureInfo.InvariantCulture);
            if (h is >= 0 and <= 23 && m is >= 0 and <= 59)
            {
                return $"{h:D2}:{m:D2}";
            }
            return null;
        }

        // Compact format: HHmm (e.g. 0930, 1030) or Hmm (e.g. 945)
        var compactMatch = CompactTimeRegex().Match(cleaned);
        if (compactMatch.Success)
        {
            var digits = compactMatch.Value;
            int h, m;
            if (digits.Length == 4)
            {
                h = int.Parse(digits[..2], CultureInfo.InvariantCulture);
                m = int.Parse(digits[2..], CultureInfo.InvariantCulture);
            }
            else // 3 digits
            {
                h = int.Parse(digits[..1], CultureInfo.InvariantCulture);
                m = int.Parse(digits[1..], CultureInfo.InvariantCulture);
            }

            if (h is >= 0 and <= 23 && m is >= 0 and <= 59)
            {
                return $"{h:D2}:{m:D2}";
            }
        }

        return null;
    }

    private static (string Name, string Phone) SplitNameAndPhone(List<string> lines)
    {
        if (lines.Count == 0)
            return (string.Empty, string.Empty);

        // Identify where the trailing phone block begins by scanning from bottom up
        int phoneStartIdx = lines.Count;
        for (int i = lines.Count - 1; i >= 1; i--)
        {
            var line = lines[i].Trim();
            if (IsStandalonePhoneLine(line))
            {
                phoneStartIdx = i;
            }
            else if (IsTrailingPhoneFragment(line) && i >= 2 && IsStandalonePhoneLine(lines[i - 1].Trim()))
            {
                // Wrapped trailing digits of a multi-line phone number (e.g. "402 89 928/ 95 19 34" + "26")
                phoneStartIdx = i;
            }
            else if (phoneStartIdx < lines.Count && IsStandalonePhoneLine(line))
            {
                phoneStartIdx = i;
            }
            else
            {
                break;
            }
        }

        // Second pass: if a short fragment at the bottom was skipped before we checked the line above it,
        // re-check cleanly top-down starting from index 1 so wrapped fragments like "... / 95 19 34" -> "26" are captured!
        int detectedPhoneStart = lines.Count;
        for (int i = 1; i < lines.Count; i++)
        {
            if (IsStandalonePhoneLine(lines[i].Trim()))
            {
                // Verify all remaining lines from i onward are either phone lines or trailing phone fragments
                bool allRemainingArePhone = true;
                for (int j = i + 1; j < lines.Count; j++)
                {
                    var next = lines[j].Trim();
                    if (!IsStandalonePhoneLine(next) && !IsTrailingPhoneFragment(next))
                    {
                        allRemainingArePhone = false;
                        break;
                    }
                }

                if (allRemainingArePhone)
                {
                    detectedPhoneStart = i;
                    break;
                }
            }
        }

        var nameLines = lines.Take(detectedPhoneStart).ToList();
        var phoneLines = lines.Skip(detectedPhoneStart).ToList();

        var joinedName = JoinNameLines(nameLines);
        var joinedPhone = CleanText(string.Join(" ", phoneLines));

        return (joinedName, joinedPhone);
    }

    private static bool IsStandalonePhoneLine(string line)
    {
        if (string.IsNullOrWhiteSpace(line))
            return false;

        // Never treat lines with parentheses like "0,-)" or "(2-S)" as phone numbers
        if (line.Contains('(') || line.Contains(')'))
            return false;

        // Strip optional "tlf:" / "mob:" prefix
        var candidate = PhonePrefixRegex().Replace(line, "").Trim();
        if (string.IsNullOrWhiteSpace(candidate))
            return false;

        // Must contain only digits and phone separators (+, /, ;, -, space)
        if (!PhoneAllowedCharsRegex().IsMatch(candidate))
            return false;

        int digitCount = candidate.Count(char.IsDigit);
        // Norwegian phone numbers are 8 digits (or +47 + 8 = 10 digits); allow >= 7 digits or slash-prefixed continuation
        return digitCount >= 7 || (digitCount >= 4 && (candidate.Contains('/') || candidate.Contains(';')));
    }

    private static bool IsTrailingPhoneFragment(string line)
    {
        if (string.IsNullOrWhiteSpace(line))
            return false;

        if (line.Contains('(') || line.Contains(')'))
            return false;

        var trimmed = line.Trim();
        if (!PhoneAllowedCharsRegex().IsMatch(trimmed))
            return false;

        int digitCount = trimmed.Count(char.IsDigit);
        return digitCount is >= 1 and <= 10;
    }

    private static string JoinNameLines(List<string> nameLines)
    {
        if (nameLines.Count == 0)
            return string.Empty;

        var sb = new StringBuilder();
        foreach (var rawLine in nameLines)
        {
            var line = CleanText(rawLine);
            if (string.IsNullOrWhiteSpace(line))
                continue;

            if (sb.Length == 0)
            {
                sb.Append(line);
                continue;
            }

            var current = sb.ToString();
            bool endsWithHyphen = current.EndsWith('-') || current.EndsWith('\u2010') || current.EndsWith('\u2013');
            bool hasUnclosedParen = current.Count(c => c == '(') > current.Count(c => c == ')');
            bool nextStartsLower = char.IsLower(line[0]);

            if (endsWithHyphen && (nextStartsLower || hasUnclosedParen))
            {
                sb.Append(line);
            }
            else
            {
                sb.Append(' ').Append(line);
            }
        }

        return CleanText(sb.ToString());
    }

    private static string JoinAddressLines(List<string> addressLines)
    {
        if (addressLines.Count == 0)
            return string.Empty;

        var sb = new StringBuilder();
        foreach (var rawLine in addressLines)
        {
            var line = CleanText(rawLine);
            if (string.IsNullOrWhiteSpace(line))
                continue;

            if (sb.Length == 0)
            {
                sb.Append(line);
                continue;
            }

            var current = sb.ToString();
            bool isPostalLine = NorwegianPostalLineRegex().IsMatch(line);

            if (isPostalLine && !current.EndsWith(','))
            {
                sb.Append(", ").Append(line);
            }
            else if (current.EndsWith('-') && char.IsLower(line[0]))
            {
                sb.Append(line);
            }
            else
            {
                sb.Append(' ').Append(line);
            }
        }

        var result = CleanText(sb.ToString());
        // Clean redundant commas like "25B,," or "47 , 0489"
        result = Regex.Replace(result, @"\s*,\s*,+", ",");
        result = Regex.Replace(result, @"\s+,", ",");
        return CleanText(result);
    }

    private static string CleanText(string? input)
    {
        if (string.IsNullOrWhiteSpace(input))
            return string.Empty;

        var normalized = input.Normalize(NormalizationForm.FormC)
            .Replace('\u00A0', ' ')
            .Replace('\u200B', ' ')
            .Trim();

        return MultiWhitespaceRegex().Replace(normalized, " ");
    }

    private static string NormalizeDashAndSpace(string input)
    {
        var s = CleanText(input)
            .Replace('\u2010', '-')
            .Replace('\u2011', '-')
            .Replace('\u2012', '-')
            .Replace('\u2013', '-')
            .Replace('\u2014', '-');
        return MultiWhitespaceRegex().Replace(s, " ");
    }

    [GeneratedRegex(@"helios\s*-\s*oslo\s*-\s*kj[øo]kken", RegexOptions.IgnoreCase)]
    private static partial Regex KitchenHeadingRegex();

    [GeneratedRegex(@"(?:^|\b)(?:leveringer\b.*?)?(?<day>\d{1,2})\.\s*(?<month>januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember)\s+(?<year>\d{4})\b", RegexOptions.IgnoreCase)]
    private static partial Regex NorwegianLongDateRegex();

    [GeneratedRegex(@"\b(?<day>\d{1,2})\.(?<month>\d{1,2})\.(?<year>\d{4})\b")]
    private static partial Regex NumericDateRegex();

    [GeneratedRegex(@"^(?<h>\d{1,2})[:.](?<m>\d{2})$")]
    private static partial Regex SeparatedTimeRegex();

    [GeneratedRegex(@"^\d{3,4}$")]
    private static partial Regex CompactTimeRegex();

    [GeneratedRegex(@"^\s*(?:tlf|telefon|mob|mobil)\.?\s*:?\s*", RegexOptions.IgnoreCase)]
    private static partial Regex PhonePrefixRegex();

    [GeneratedRegex(@"^[\d\s\+\/\-\.;]+$")]
    private static partial Regex PhoneAllowedCharsRegex();

    [GeneratedRegex(@"^\d{4}\s+\p{L}")]
    private static partial Regex NorwegianPostalLineRegex();

    [GeneratedRegex(@"(?:Стр\.|Side|Page)\s*\d+\s*(?:из|av|of)\s*\d+", RegexOptions.IgnoreCase)]
    private static partial Regex PageNumberFooterRegex();

    [GeneratedRegex(@"^\d{2}\.\d{2}\.\d{4},\s*\d{2}\s*:\s*\d{2}$")]
    private static partial Regex PrintTimestampRegex();

    [GeneratedRegex(@"\s+")]
    private static partial Regex MultiWhitespaceRegex();
}
