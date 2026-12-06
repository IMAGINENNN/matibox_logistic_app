using System.Text;
using System.Text.RegularExpressions;
using Backend.Data;
using Backend.DTOs;
using Backend.Models;
using Microsoft.EntityFrameworkCore;

namespace Backend.Services;

public partial class DeliveryImportService
{
    private static readonly HashSet<string> GenericNameTokens = new(StringComparer.OrdinalIgnoreCase)
    {
        "barnehage", "barnehager", "bhg", "fus", "as", "sa", "kanvas", "norlandia",
        "espira", "ulna", "sfo", "skole", "barnegård", "og", "avd", "avdeling"
    };

    private readonly AppDbContext _db;
    private readonly KitchenPdfParserService _parser;

    public DeliveryImportService(AppDbContext db, KitchenPdfParserService parser)
    {
        _db = db;
        _parser = parser;
    }

    public async Task<PdfImportPreviewResponse> PreviewAsync(
        Stream pdfStream,
        string sourceFileName,
        DateOnly selectedDate,
        DateOnly? overrideTargetDate = null)
    {
        var parsed = _parser.Parse(pdfStream);
        if (!parsed.Success)
        {
            return new PdfImportPreviewResponse(
                Success: false,
                ErrorMessage: parsed.ErrorMessage,
                SourceFileName: sourceFileName,
                KitchenHeading: parsed.KitchenHeading,
                DetectedDate: parsed.DetectedDate?.ToString("yyyy-MM-dd"),
                SelectedDate: selectedDate.ToString("yyyy-MM-dd"),
                HasDateMismatch: parsed.DetectedDate.HasValue && parsed.DetectedDate.Value != selectedDate,
                TotalParsedRows: 0,
                ReportedTotaltSum: parsed.ReportedTotaltSum,
                ParsedTotaltSum: 0,
                Warnings: parsed.Warnings,
                Matched: new List<ImportPreviewRowDto>(),
                NewKindergartens: new List<ImportPreviewRowDto>(),
                AmbiguousOrInvalid: new List<ImportPreviewRowDto>(),
                Duplicates: new List<ImportPreviewRowDto>(),
                RouteWarnings: new List<RouteImportWarningDto>(),
                RevisionDiff: new RevisionDiffDto(false, new(), new(), new(), new())
            );
        }

        var effectiveTargetDate = overrideTargetDate ?? selectedDate;
        var hasDateMismatch = parsed.DetectedDate.HasValue && parsed.DetectedDate.Value != effectiveTargetDate;

        var analysis = await AnalyzeParsedRowsAsync(parsed, effectiveTargetDate);

        return new PdfImportPreviewResponse(
            Success: true,
            ErrorMessage: null,
            SourceFileName: sourceFileName,
            KitchenHeading: parsed.KitchenHeading,
            DetectedDate: parsed.DetectedDate?.ToString("yyyy-MM-dd"),
            SelectedDate: effectiveTargetDate.ToString("yyyy-MM-dd"),
            HasDateMismatch: hasDateMismatch,
            TotalParsedRows: parsed.Rows.Count,
            ReportedTotaltSum: parsed.ReportedTotaltSum,
            ParsedTotaltSum: parsed.Rows.Sum(r => r.Total ?? 0),
            Warnings: parsed.Warnings,
            Matched: analysis.Matched,
            NewKindergartens: analysis.NewKindergartens,
            AmbiguousOrInvalid: analysis.AmbiguousOrInvalid,
            Duplicates: analysis.Duplicates,
            RouteWarnings: analysis.RouteWarnings,
            RevisionDiff: analysis.RevisionDiff
        );
    }

    public async Task<(bool Success, int StatusCode, string? ErrorMessage, PdfImportCommitResponse? Result)> CommitAsync(
        Stream pdfStream,
        string sourceFileName,
        DateOnly targetDate,
        bool confirmDateMismatch,
        bool applyRemovals,
        bool allowRemoveCompleted,
        List<RowResolutionRequest>? resolutions,
        string? importedByUserId)
    {
        var parsed = _parser.Parse(pdfStream);
        if (!parsed.Success)
        {
            return (false, 400, parsed.ErrorMessage ?? "Invalid delivery PDF.", null);
        }

        if (parsed.DetectedDate.HasValue && parsed.DetectedDate.Value != targetDate && !confirmDateMismatch)
        {
            return (
                false,
                409,
                $"PDF delivery date ({parsed.DetectedDate.Value:yyyy-MM-dd}) differs from target date ({targetDate:yyyy-MM-dd}). Explicitly choose which date to import before committing.",
                null
            );
        }

        if (!parsed.DetectedDate.HasValue && !confirmDateMismatch)
        {
            return (
                false,
                409,
                $"Could not detect a delivery date in the PDF heading. Explicitly confirm importing into {targetDate:yyyy-MM-dd}.",
                null
            );
        }

        var resolutionMap = (resolutions ?? new List<RowResolutionRequest>())
            .ToDictionary(r => r.RowIndex);

        await using var tx = await _db.Database.BeginTransactionAsync();
        try
        {
            var analysis = await AnalyzeParsedRowsAsync(parsed, targetDate);

            // Check that all ambiguous and invalid rows have valid dispatcher resolutions
            var unresolvedErrors = new List<string>();
            var resolvedOperations = new List<ResolvedImportOperation>();

            // 1. Automatically matched rows
            foreach (var row in analysis.Matched)
            {
                if (resolutionMap.TryGetValue(row.RowIndex, out var res) && res.Action.Equals("Skip", StringComparison.OrdinalIgnoreCase))
                    continue;

                resolvedOperations.Add(new ResolvedImportOperation(
                    RowIndex: row.RowIndex,
                    ExistingKindergartenId: row.MatchedKindergartenId,
                    Name: row.Name,
                    Address: row.Address,
                    Contact: row.Contact,
                    NormalizedTime: row.NormalizedTime!,
                    Total: row.Total!.Value
                ));
            }

            // 2. Genuinely new kindergartens
            foreach (var row in analysis.NewKindergartens)
            {
                if (resolutionMap.TryGetValue(row.RowIndex, out var res))
                {
                    if (res.Action.Equals("Skip", StringComparison.OrdinalIgnoreCase))
                        continue;

                    if (res.Action.Equals("MatchExisting", StringComparison.OrdinalIgnoreCase) && res.TargetKindergartenId.HasValue)
                    {
                        resolvedOperations.Add(new ResolvedImportOperation(
                            RowIndex: row.RowIndex,
                            ExistingKindergartenId: res.TargetKindergartenId.Value,
                            Name: row.Name,
                            Address: row.Address,
                            Contact: row.Contact,
                            NormalizedTime: row.NormalizedTime!,
                            Total: row.Total!.Value
                        ));
                        continue;
                    }
                }

                resolvedOperations.Add(new ResolvedImportOperation(
                    RowIndex: row.RowIndex,
                    ExistingKindergartenId: null,
                    Name: row.Name,
                    Address: row.Address,
                    Contact: row.Contact,
                    NormalizedTime: row.NormalizedTime!,
                    Total: row.Total!.Value
                ));
            }

            // 3. Ambiguous or invalid/incomplete rows MUST be explicitly resolved (MatchExisting / CreateNew with valid data / Skip)
            foreach (var row in analysis.AmbiguousOrInvalid)
            {
                if (!resolutionMap.TryGetValue(row.RowIndex, out var res))
                {
                    unresolvedErrors.Add($"Row #{row.RowIndex} ('{row.Name}'): {string.Join("; ", row.Issues)}");
                    continue;
                }

                if (res.Action.Equals("Skip", StringComparison.OrdinalIgnoreCase))
                    continue;

                var effName = !string.IsNullOrWhiteSpace(res.CorrectedName) ? CollapseWhitespace(res.CorrectedName) : row.Name;
                var effAddress = !string.IsNullOrWhiteSpace(res.CorrectedAddress) ? CollapseWhitespace(res.CorrectedAddress) : row.Address;
                var effTime = !string.IsNullOrWhiteSpace(res.CorrectedTime)
                    ? KitchenPdfParserService.NormalizeDeliveryTime(res.CorrectedTime)
                    : row.NormalizedTime;
                var effTotal = res.CorrectedTotal ?? row.Total;

                if (res.Action.Equals("MatchExisting", StringComparison.OrdinalIgnoreCase))
                {
                    if (!res.TargetKindergartenId.HasValue)
                    {
                        unresolvedErrors.Add($"Row #{row.RowIndex}: TargetKindergartenId is required for MatchExisting.");
                        continue;
                    }
                    if (string.IsNullOrWhiteSpace(effTime) || !effTotal.HasValue || effTotal.Value <= 0)
                    {
                        unresolvedErrors.Add($"Row #{row.RowIndex}: Valid delivery time (HH:mm) and positive Tot quantity are required.");
                        continue;
                    }

                    resolvedOperations.Add(new ResolvedImportOperation(
                        RowIndex: row.RowIndex,
                        ExistingKindergartenId: res.TargetKindergartenId.Value,
                        Name: effName,
                        Address: effAddress,
                        Contact: row.Contact,
                        NormalizedTime: effTime,
                        Total: effTotal.Value
                    ));
                }
                else if (res.Action.Equals("CreateNew", StringComparison.OrdinalIgnoreCase))
                {
                    if (string.IsNullOrWhiteSpace(effName) ||
                        string.IsNullOrWhiteSpace(effAddress) ||
                        string.IsNullOrWhiteSpace(effTime) ||
                        !effTotal.HasValue || effTotal.Value <= 0)
                    {
                        unresolvedErrors.Add($"Row #{row.RowIndex}: Name, address, valid time (HH:mm), and positive Tot are required to create a kindergarten.");
                        continue;
                    }

                    resolvedOperations.Add(new ResolvedImportOperation(
                        RowIndex: row.RowIndex,
                        ExistingKindergartenId: null,
                        Name: effName,
                        Address: effAddress,
                        Contact: row.Contact,
                        NormalizedTime: effTime,
                        Total: effTotal.Value
                    ));
                }
                else
                {
                    unresolvedErrors.Add($"Row #{row.RowIndex}: Unknown resolution action '{res.Action}'.");
                }
            }

            if (unresolvedErrors.Count > 0)
            {
                await tx.RollbackAsync();
                return (
                    false,
                    400,
                    $"Import contains unresolved ambiguous or incomplete rows: {string.Join(" | ", unresolvedErrors.Take(5))}",
                    null
                );
            }

            if (resolvedOperations.Count == 0)
            {
                await tx.RollbackAsync();
                return (false, 400, "No valid rows to import.", null);
            }

            // Verify all referenced existing kindergarten IDs exist and deduplicate within this import
            var existingKgs = await _db.Kindergartens.ToDictionaryAsync(k => k.Id);
            var existingByNormalizedName = existingKgs.Values
                .GroupBy(k => NormalizeName(k.Name))
                .ToDictionary(g => g.Key, g => g.First());

            var dedupedByKindergartenId = new Dictionary<int, ResolvedImportOperation>();
            var newKgsByNormalizedName = new Dictionary<string, (Kindergarten Kg, ResolvedImportOperation Op)>();

            int createdKgCount = 0;
            int matchedKgCount = 0;

            foreach (var op in resolvedOperations)
            {
                if (op.ExistingKindergartenId.HasValue)
                {
                    if (!existingKgs.ContainsKey(op.ExistingKindergartenId.Value))
                    {
                        await tx.RollbackAsync();
                        return (false, 400, $"Row #{op.RowIndex} references unknown kindergarten ID {op.ExistingKindergartenId.Value}.", null);
                    }

                    if (dedupedByKindergartenId.TryAdd(op.ExistingKindergartenId.Value, op))
                    {
                        matchedKgCount++;
                    }
                }
                else
                {
                    var normName = NormalizeName(op.Name);
                    if (newKgsByNormalizedName.ContainsKey(normName))
                    {
                        // Duplicate new kindergarten within same PDF — do not create twice
                        continue;
                    }

                    if (existingByNormalizedName.TryGetValue(normName, out var existingMatch))
                    {
                        if (dedupedByKindergartenId.TryAdd(existingMatch.Id, op))
                        {
                            matchedKgCount++;
                        }
                        continue;
                    }

                    // Create genuinely new kindergarten (no route, no invented coordinates)
                    var newKg = new Kindergarten
                    {
                        Name = op.Name,
                        Address = op.Address,
                        Contact = op.Contact,
                        Time = op.NormalizedTime,
                        Total = op.Total,
                        Latitude = null,
                        Longitude = null,
                        GoogleMapsUrl = string.Empty,
                        RouteId = null
                    };
                    _db.Kindergartens.Add(newKg);
                    newKgsByNormalizedName[normName] = (newKg, op);
                    createdKgCount++;
                }
            }

            // Save new kindergartens first to obtain database IDs
            if (createdKgCount > 0)
            {
                await _db.SaveChangesAsync();
                foreach (var (_, (newKg, op)) in newKgsByNormalizedName)
                {
                    dedupedByKindergartenId[newKg.Id] = op;
                }
            }

            // Upsert daily DeliveryAssignment rows transactionally for targetDate
            var existingDeliveries = await _db.DeliveryAssignments
                .Where(d => d.DeliveryDate == targetDate)
                .ToDictionaryAsync(d => d.KindergartenId);

            int addedDeliveries = 0;
            int retainedDeliveries = 0;
            int removedPending = 0;
            int protectedCompleted = 0;

            foreach (var (kgId, op) in dedupedByKindergartenId)
            {
                if (existingDeliveries.TryGetValue(kgId, out var existing))
                {
                    // Retained stop: update delivery-specific time & Tot while preserving IsDelivered, DeliveredAt, SequenceOrder
                    existing.DeliveryTime = op.NormalizedTime;
                    existing.Total = op.Total;
                    retainedDeliveries++;
                }
                else
                {
                    _db.DeliveryAssignments.Add(new DeliveryAssignment
                    {
                        KindergartenId = kgId,
                        DeliveryDate = targetDate,
                        DeliveryTime = op.NormalizedTime,
                        Total = op.Total,
                        SequenceOrder = 0,
                        IsDelivered = false,
                        DeliveredAt = null,
                        DriverId = null
                    });
                    addedDeliveries++;
                }
            }

            // Handle stops currently scheduled for targetDate that are absent from the revised PDF
            foreach (var (kgId, existing) in existingDeliveries)
            {
                if (dedupedByKindergartenId.ContainsKey(kgId))
                    continue;

                if (existing.IsDelivered)
                {
                    if (applyRemovals && allowRemoveCompleted)
                    {
                        _db.DeliveryAssignments.Remove(existing);
                    }
                    else
                    {
                        // Protect completed deliveries from silent removal or reset
                        protectedCompleted++;
                    }
                }
                else if (applyRemovals)
                {
                    _db.DeliveryAssignments.Remove(existing);
                    removedPending++;
                }
            }

            // Record import batch metadata
            _db.DailyImportBatches.Add(new DailyImportBatch
            {
                DeliveryDate = targetDate,
                DetectedPdfDate = parsed.DetectedDate,
                SourceFileName = sourceFileName.Length > 255 ? sourceFileName[..255] : sourceFileName,
                ImportedAt = DateTime.UtcNow,
                ImportedByUserId = importedByUserId,
                TotalRows = dedupedByKindergartenId.Count,
                CreatedKindergartensCount = createdKgCount,
                MatchedKindergartensCount = matchedKgCount
            });

            await _db.SaveChangesAsync();
            await tx.CommitAsync();

            return (
                true,
                200,
                null,
                new PdfImportCommitResponse(
                    Success: true,
                    DeliveryDate: targetDate.ToString("yyyy-MM-dd"),
                    ImportedCount: dedupedByKindergartenId.Count,
                    MatchedCount: matchedKgCount,
                    CreatedKindergartensCount: createdKgCount,
                    AddedDeliveriesCount: addedDeliveries,
                    RetainedDeliveriesCount: retainedDeliveries,
                    RemovedPendingCount: removedPending,
                    ProtectedCompletedCount: protectedCompleted,
                    Warnings: parsed.Warnings
                )
            );
        }
        catch (Exception ex)
        {
            await tx.RollbackAsync();
            return (false, 500, $"Import failed and was rolled back: {ex.Message}", null);
        }
    }

    private sealed record ResolvedImportOperation(
        int RowIndex,
        int? ExistingKindergartenId,
        string Name,
        string Address,
        string Contact,
        string NormalizedTime,
        int Total
    );

    private sealed record AnalysisResult(
        List<ImportPreviewRowDto> Matched,
        List<ImportPreviewRowDto> NewKindergartens,
        List<ImportPreviewRowDto> AmbiguousOrInvalid,
        List<ImportPreviewRowDto> Duplicates,
        List<RouteImportWarningDto> RouteWarnings,
        RevisionDiffDto RevisionDiff
    );

    private async Task<AnalysisResult> AnalyzeParsedRowsAsync(KitchenPdfParseResult parsed, DateOnly targetDate)
    {
        var allKindergartens = await _db.Kindergartens
            .Include(k => k.Route)
            .AsNoTracking()
            .ToListAsync();

        var dailyRouteAssignments = await _db.DailyRouteAssignments
            .Include(a => a.Driver)
            .AsNoTracking()
            .Where(a => a.DeliveryDate == targetDate)
            .ToDictionaryAsync(a => a.RouteId);

        var existingDeliveries = await _db.DeliveryAssignments
            .Include(d => d.Kindergarten)
                .ThenInclude(k => k.Route)
            .AsNoTracking()
            .Where(d => d.DeliveryDate == targetDate)
            .ToListAsync();

        var byExactName = allKindergartens
            .GroupBy(k => NormalizeName(k.Name))
            .ToDictionary(g => g.Key, g => g.ToList());

        var byPunctLooseName = allKindergartens
            .GroupBy(k => NormalizeNameLoosePunctuation(k.Name))
            .ToDictionary(g => g.Key, g => g.ToList());

        var matched = new List<ImportPreviewRowDto>();
        var newKindergartens = new List<ImportPreviewRowDto>();
        var ambiguousOrInvalid = new List<ImportPreviewRowDto>();
        var duplicates = new List<ImportPreviewRowDto>();

        var seenNormalizedNames = new HashSet<string>();
        var seenMatchedKgIds = new HashSet<int>();

        foreach (var row in parsed.Rows)
        {
            var issues = new List<string>();
            if (string.IsNullOrWhiteSpace(row.Name))
                issues.Add("Missing kindergarten name");
            if (string.IsNullOrWhiteSpace(row.Address))
                issues.Add("Missing address");
            if (string.IsNullOrWhiteSpace(row.NormalizedTime))
                issues.Add(string.IsNullOrWhiteSpace(row.RawTime) ? "Missing delivery time" : $"Invalid delivery time '{row.RawTime}'");
            if (!row.Total.HasValue || row.Total.Value <= 0)
                issues.Add("Missing or invalid Tot quantity");

            var normName = NormalizeName(row.Name);
            if (!string.IsNullOrWhiteSpace(normName) && !seenNormalizedNames.Add(normName))
            {
                duplicates.Add(new ImportPreviewRowDto(
                    RowIndex: row.RowIndex,
                    Status: "Duplicate",
                    Name: row.Name,
                    Address: row.Address,
                    Contact: row.Contact,
                    RawTime: row.RawTime,
                    NormalizedTime: row.NormalizedTime,
                    Total: row.Total,
                    PageNumber: row.PageNumber,
                    MatchedKindergartenId: null,
                    MatchedKindergartenName: null,
                    RouteId: null,
                    RouteName: null,
                    AssignedDriverName: null,
                    Issues: new List<string> { "Duplicate kindergarten row in uploaded PDF" },
                    Candidates: new List<CandidateMatchDto>()
                ));
                continue;
            }

            var matchResult = FindConservativeMatch(row, allKindergartens, byExactName, byPunctLooseName);

            if (matchResult.Matched != null)
            {
                var kg = matchResult.Matched;
                if (!seenMatchedKgIds.Add(kg.Id))
                {
                    duplicates.Add(new ImportPreviewRowDto(
                        RowIndex: row.RowIndex,
                        Status: "Duplicate",
                        Name: row.Name,
                        Address: row.Address,
                        Contact: row.Contact,
                        RawTime: row.RawTime,
                        NormalizedTime: row.NormalizedTime,
                        Total: row.Total,
                        PageNumber: row.PageNumber,
                        MatchedKindergartenId: kg.Id,
                        MatchedKindergartenName: kg.Name,
                        RouteId: kg.RouteId,
                        RouteName: kg.Route?.Name,
                        AssignedDriverName: kg.RouteId.HasValue && dailyRouteAssignments.TryGetValue(kg.RouteId.Value, out var draDup)
                            ? draDup.Driver.Name
                            : null,
                        Issues: new List<string> { $"Duplicate row resolving to existing kindergarten '{kg.Name}'" },
                        Candidates: new List<CandidateMatchDto>()
                    ));
                    continue;
                }

                string? assignedDriverName = kg.RouteId.HasValue && dailyRouteAssignments.TryGetValue(kg.RouteId.Value, out var dra)
                    ? dra.Driver.Name
                    : null;

                // Even for matched kindergartens, missing time or invalid Tot must be flagged
                var deliveryIssues = new List<string>();
                if (string.IsNullOrWhiteSpace(row.NormalizedTime))
                    deliveryIssues.Add(string.IsNullOrWhiteSpace(row.RawTime) ? "Missing delivery time" : $"Invalid delivery time '{row.RawTime}'");
                if (!row.Total.HasValue || row.Total.Value <= 0)
                    deliveryIssues.Add("Missing or invalid Tot quantity");

                if (deliveryIssues.Count > 0)
                {
                    ambiguousOrInvalid.Add(new ImportPreviewRowDto(
                        RowIndex: row.RowIndex,
                        Status: "Invalid",
                        Name: row.Name,
                        Address: row.Address,
                        Contact: row.Contact,
                        RawTime: row.RawTime,
                        NormalizedTime: row.NormalizedTime,
                        Total: row.Total,
                        PageNumber: row.PageNumber,
                        MatchedKindergartenId: kg.Id,
                        MatchedKindergartenName: kg.Name,
                        RouteId: kg.RouteId,
                        RouteName: kg.Route?.Name,
                        AssignedDriverName: assignedDriverName,
                        Issues: deliveryIssues,
                        Candidates: new List<CandidateMatchDto>
                        {
                            new(kg.Id, kg.Name, kg.Address, kg.Route?.Name, "Exact name match")
                        }
                    ));
                }
                else
                {
                    matched.Add(new ImportPreviewRowDto(
                        RowIndex: row.RowIndex,
                        Status: "Matched",
                        Name: row.Name,
                        Address: row.Address,
                        Contact: row.Contact,
                        RawTime: row.RawTime,
                        NormalizedTime: row.NormalizedTime,
                        Total: row.Total,
                        PageNumber: row.PageNumber,
                        MatchedKindergartenId: kg.Id,
                        MatchedKindergartenName: kg.Name,
                        RouteId: kg.RouteId,
                        RouteName: kg.Route?.Name,
                        AssignedDriverName: assignedDriverName,
                        Issues: new List<string>(),
                        Candidates: new List<CandidateMatchDto>()
                    ));
                }

                continue;
            }

            if (issues.Count > 0)
            {
                ambiguousOrInvalid.Add(new ImportPreviewRowDto(
                    RowIndex: row.RowIndex,
                    Status: "Invalid",
                    Name: row.Name,
                    Address: row.Address,
                    Contact: row.Contact,
                    RawTime: row.RawTime,
                    NormalizedTime: row.NormalizedTime,
                    Total: row.Total,
                    PageNumber: row.PageNumber,
                    MatchedKindergartenId: null,
                    MatchedKindergartenName: null,
                    RouteId: null,
                    RouteName: null,
                    AssignedDriverName: null,
                    Issues: issues,
                    Candidates: matchResult.AmbiguousCandidates
                ));
                continue;
            }

            if (matchResult.AmbiguousCandidates.Count > 0)
            {
                ambiguousOrInvalid.Add(new ImportPreviewRowDto(
                    RowIndex: row.RowIndex,
                    Status: "Ambiguous",
                    Name: row.Name,
                    Address: row.Address,
                    Contact: row.Contact,
                    RawTime: row.RawTime,
                    NormalizedTime: row.NormalizedTime,
                    Total: row.Total,
                    PageNumber: row.PageNumber,
                    MatchedKindergartenId: null,
                    MatchedKindergartenName: null,
                    RouteId: null,
                    RouteName: null,
                    AssignedDriverName: null,
                    Issues: new List<string> { matchResult.AmbiguityReason ?? "Similar existing kindergarten found; please confirm whether to match or create new." },
                    Candidates: matchResult.AmbiguousCandidates
                ));
                continue;
            }

            newKindergartens.Add(new ImportPreviewRowDto(
                RowIndex: row.RowIndex,
                Status: "New",
                Name: row.Name,
                Address: row.Address,
                Contact: row.Contact,
                RawTime: row.RawTime,
                NormalizedTime: row.NormalizedTime,
                Total: row.Total,
                PageNumber: row.PageNumber,
                MatchedKindergartenId: null,
                MatchedKindergartenName: null,
                RouteId: null,
                RouteName: null,
                AssignedDriverName: null,
                Issues: new List<string>(),
                Candidates: new List<CandidateMatchDto>()
            ));
        }

        // Build route assignment warnings
        var routeWarnings = new List<RouteImportWarningDto>();
        foreach (var m in matched.Where(x => !x.RouteId.HasValue))
        {
            routeWarnings.Add(new RouteImportWarningDto(
                WarningType: "KindergartenNoRoute",
                Message: $"'{m.MatchedKindergartenName}' is not assigned to any route.",
                KindergartenId: m.MatchedKindergartenId,
                KindergartenName: m.MatchedKindergartenName,
                RouteId: null,
                RouteName: null
            ));
        }

        foreach (var n in newKindergartens)
        {
            routeWarnings.Add(new RouteImportWarningDto(
                WarningType: "KindergartenNoRoute",
                Message: $"New kindergarten '{n.Name}' will be created without a route.",
                KindergartenId: null,
                KindergartenName: n.Name,
                RouteId: null,
                RouteName: null
            ));
        }

        var routesWithoutDriver = matched
            .Where(x => x.RouteId.HasValue && string.IsNullOrEmpty(x.AssignedDriverName))
            .GroupBy(x => x.RouteId!.Value)
            .ToList();

        foreach (var grp in routesWithoutDriver)
        {
            var routeName = grp.First().RouteName ?? $"Route #{grp.Key}";
            routeWarnings.Add(new RouteImportWarningDto(
                WarningType: "RouteNoDriver",
                Message: $"Route '{routeName}' ({grp.Count()} scheduled stops) has no driver assigned for {targetDate:yyyy-MM-dd}.",
                KindergartenId: null,
                KindergartenName: null,
                RouteId: grp.Key,
                RouteName: routeName
            ));
        }

        // Build revision diff for targetDate
        var incomingMatchedIds = matched
            .Where(m => m.MatchedKindergartenId.HasValue)
            .Select(m => m.MatchedKindergartenId!.Value)
            .ToHashSet();

        var existingByKgId = existingDeliveries.ToDictionary(d => d.KindergartenId);

        var addedNames = new List<string>();
        foreach (var m in matched)
        {
            if (m.MatchedKindergartenId.HasValue && !existingByKgId.ContainsKey(m.MatchedKindergartenId.Value))
            {
                addedNames.Add(m.MatchedKindergartenName ?? m.Name);
            }
        }
        addedNames.AddRange(newKindergartens.Select(n => n.Name));

        var retained = new List<RevisionDiffItemDto>();
        var removedPending = new List<RevisionDiffItemDto>();
        var protectedCompleted = new List<RevisionDiffItemDto>();

        foreach (var existing in existingDeliveries.OrderBy(d => d.Kindergarten.Name))
        {
            var dto = new RevisionDiffItemDto(
                DeliveryAssignmentId: existing.Id,
                KindergartenId: existing.KindergartenId,
                KindergartenName: existing.Kindergarten.Name,
                RouteName: existing.Kindergarten.Route?.Name,
                IsDelivered: existing.IsDelivered,
                DeliveryTime: existing.DeliveryTime ?? existing.Kindergarten.Time,
                Total: existing.Total ?? existing.Kindergarten.Total
            );

            if (incomingMatchedIds.Contains(existing.KindergartenId))
            {
                retained.Add(dto);
            }
            else if (existing.IsDelivered)
            {
                protectedCompleted.Add(dto);
            }
            else
            {
                removedPending.Add(dto);
            }
        }

        var revisionDiff = new RevisionDiffDto(
            HasExistingDeliveries: existingDeliveries.Count > 0,
            AddedNames: addedNames,
            Retained: retained,
            RemovedPending: removedPending,
            ProtectedCompletedRemovals: protectedCompleted
        );

        return new AnalysisResult(matched, newKindergartens, ambiguousOrInvalid, duplicates, routeWarnings, revisionDiff);
    }

    private sealed record MatchResult(
        Kindergarten? Matched,
        List<CandidateMatchDto> AmbiguousCandidates,
        string? AmbiguityReason
    );

    private static MatchResult FindConservativeMatch(
        ParsedPdfRowDto row,
        List<Kindergarten> allKindergartens,
        Dictionary<string, List<Kindergarten>> byExactName,
        Dictionary<string, List<Kindergarten>> byPunctLooseName)
    {
        if (string.IsNullOrWhiteSpace(row.Name))
            return new MatchResult(null, new List<CandidateMatchDto>(), null);

        var normName = NormalizeName(row.Name);
        var normAdr = NormalizeAddress(row.Address);

        // Tier 1: Conservative exact normalized name match
        if (byExactName.TryGetValue(normName, out var exactMatches))
        {
            if (exactMatches.Count == 1)
                return new MatchResult(exactMatches[0], new List<CandidateMatchDto>(), null);

            // Disambiguate multiple records with the same normalized name using address
            if (!string.IsNullOrWhiteSpace(normAdr))
            {
                var adrMatched = exactMatches.Where(k => NormalizeAddress(k.Address) == normAdr).ToList();
                if (adrMatched.Count == 1)
                    return new MatchResult(adrMatched[0], new List<CandidateMatchDto>(), null);
            }

            return new MatchResult(
                null,
                exactMatches.Select(k => new CandidateMatchDto(k.Id, k.Name, k.Address, k.Route?.Name, "Multiple kindergartens share this name")).ToList(),
                $"Multiple existing kindergartens match '{row.Name}'. Select the intended record."
            );
        }

        // Tier 2: Hyphen/punctuation spacing variant (e.g. "HOLMEN-barnehage" vs "HOLMEN - barnehage")
        // ONLY auto-match if numeric tokens are identical AND normalized address matches uniquely; otherwise flag ambiguous!
        var looseName = NormalizeNameLoosePunctuation(row.Name);
        var rowNumbers = ExtractNumberTokens(row.Name);

        if (byPunctLooseName.TryGetValue(looseName, out var looseMatches))
        {
            var sameNumberMatches = looseMatches
                .Where(k => ExtractNumberTokens(k.Name).SequenceEqual(rowNumbers))
                .ToList();

            if (sameNumberMatches.Count == 1 && !string.IsNullOrWhiteSpace(normAdr) &&
                AddressesMatch(row.Address, sameNumberMatches[0].Address))
            {
                return new MatchResult(sameNumberMatches[0], new List<CandidateMatchDto>(), null);
            }

            if (sameNumberMatches.Count > 0)
            {
                return new MatchResult(
                    null,
                    sameNumberMatches.Select(k => new CandidateMatchDto(k.Id, k.Name, k.Address, k.Route?.Name, "Name differs only in punctuation/spacing")).ToList(),
                    $"Possible match for '{row.Name}' (minor punctuation/spacing difference). Please confirm."
                );
            }
        }

        // Tier 3: Detect ambiguous near-matches WITHOUT silently merging!
        // Preserves branch numbers (e.g., "14 Grefsenlyst" and "16 Grefsenlyst" have different number tokens so they will NOT collide).
        var candidates = new List<CandidateMatchDto>();
        var rowTokens = ExtractDistinctiveTokens(row.Name);

        foreach (var existing in allKindergartens)
        {
            var existingNumbers = ExtractNumberTokens(existing.Name);
            bool numbersDiffer = !rowNumbers.SequenceEqual(existingNumbers);
            if (numbersDiffer)
            {
                // Preserve meaningful numeric / branch differences (e.g. 14 vs 16, 1-S vs 2-S)
                continue;
            }

            var existingTokens = ExtractDistinctiveTokens(existing.Name);
            double jaccard = ComputeJaccard(rowTokens, existingTokens);
            bool sameAddress = !string.IsNullOrWhiteSpace(normAdr) && AddressesMatch(row.Address, existing.Address);

            if (jaccard >= 0.72)
            {
                candidates.Add(new CandidateMatchDto(
                    existing.Id,
                    existing.Name,
                    existing.Address,
                    existing.Route?.Name,
                    sameAddress ? "Similar name and matching address" : "Similar name"
                ));
            }
            else if (sameAddress && rowTokens.Overlaps(existingTokens))
            {
                candidates.Add(new CandidateMatchDto(
                    existing.Id,
                    existing.Name,
                    existing.Address,
                    existing.Route?.Name,
                    "Matching address with overlapping name"
                ));
            }
        }

        if (candidates.Count > 0)
        {
            return new MatchResult(
                null,
                candidates,
                $"Ambiguous match for '{row.Name}'. Choose an existing kindergarten or confirm creating a new record."
            );
        }

        return new MatchResult(null, new List<CandidateMatchDto>(), null);
    }

    public static string NormalizeName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
            return string.Empty;

        var nfc = name.Normalize(NormalizationForm.FormC)
            .Replace('\u00A0', ' ')
            .Trim();
        return MultiSpaceRegex().Replace(nfc, " ").ToLowerInvariant();
    }

    private static string NormalizeNameLoosePunctuation(string? name)
    {
        var baseNorm = NormalizeName(name)
            .Replace('\u2010', '-')
            .Replace('\u2013', '-')
            .Replace('\u2014', '-');
        // Normalize spacing around hyphens and commas only
        baseNorm = Regex.Replace(baseNorm, @"\s*-\s*", "-");
        baseNorm = Regex.Replace(baseNorm, @"[.,]", " ");
        return MultiSpaceRegex().Replace(baseNorm, " ").Trim();
    }

    public static string NormalizeAddress(string? address)
    {
        if (string.IsNullOrWhiteSpace(address))
            return string.Empty;

        var s = address.Normalize(NormalizationForm.FormC)
            .Replace('\u00A0', ' ')
            .ToLowerInvariant();

        // Remove parenthetical delivery notes like "(bhg ligger i ...)" when comparing addresses
        s = Regex.Replace(s, @"\([^)]*\)", " ");
        s = Regex.Replace(s, @"[,.;:/\-]+", " ");
        s = Regex.Replace(s, @"\bgt\b", "gate");
        s = Regex.Replace(s, @"\bvn\b", "veien");
        s = MultiSpaceRegex().Replace(s, " ").Trim();
        return s;
    }

    private static bool AddressesMatch(string? a, string? b)
    {
        var na = NormalizeAddress(a);
        var nb = NormalizeAddress(b);
        if (string.IsNullOrWhiteSpace(na) || string.IsNullOrWhiteSpace(nb))
            return false;
        return na == nb;
    }

    private static List<string> ExtractNumberTokens(string name)
    {
        return NumberTokenRegex().Matches(NormalizeName(name))
            .Select(m => m.Value)
            .ToList();
    }

    private static HashSet<string> ExtractDistinctiveTokens(string name)
    {
        var tokens = WordTokenRegex().Matches(NormalizeName(name))
            .Select(m => m.Value)
            .Where(t => t.Length >= 2 && !GenericNameTokens.Contains(t))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return tokens;
    }

    private static double ComputeJaccard(HashSet<string> a, HashSet<string> b)
    {
        if (a.Count == 0 || b.Count == 0)
            return 0.0;
        int intersection = a.Count(b.Contains);
        int union = a.Count + b.Count - intersection;
        return union == 0 ? 0.0 : (double)intersection / union;
    }

    private static string CollapseWhitespace(string value)
    {
        var nfc = value.Normalize(NormalizationForm.FormC).Replace('\u00A0', ' ').Trim();
        return MultiSpaceRegex().Replace(nfc, " ");
    }

    [GeneratedRegex(@"\s+")]
    private static partial Regex MultiSpaceRegex();

    [GeneratedRegex(@"\d+")]
    private static partial Regex NumberTokenRegex();

    [GeneratedRegex(@"[\p{L}\d]+")]
    private static partial Regex WordTokenRegex();
}
