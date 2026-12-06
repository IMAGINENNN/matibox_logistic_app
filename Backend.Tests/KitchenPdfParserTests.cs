using Backend.Services;

namespace Backend.Tests;

public class KitchenPdfParserTests
{
    private const string ReferencePdfPath = @"C:\Users\imagi\Downloads\MATiBOX - Kjøkken.pdf";
    private readonly KitchenPdfParserService _parser = new();

    [Fact]
    public void ParsesReferenceKitchenPdf_MultipageWrappedRowsPhoneNumbersAndMixedTimes()
    {
        Assert.True(File.Exists(ReferencePdfPath), $"Reference PDF not found at {ReferencePdfPath}");

        using var stream = File.OpenRead(ReferencePdfPath);
        var result = _parser.Parse(stream);

        Assert.True(result.Success, result.ErrorMessage);
        Assert.Equal("Helios- Oslo-kjøkken", result.KitchenHeading);
        // Must come from "Leveringer - fredag 4. desember 2026", NOT print timestamp 03.12.2026
        Assert.Equal(new DateOnly(2026, 12, 4), result.DetectedDate);
        Assert.Equal(49, result.Rows.Count);
        Assert.Equal(2647, result.ReportedTotaltSum);
        Assert.Equal(2647, result.Rows.Sum(r => r.Total ?? 0));

        // 1. Branch numbers preserved separately & mixed time formats normalized to HH:mm
        var kg14 = Assert.Single(result.Rows, r => r.Name == "14 Grefsenlyst FUS barnehage as");
        Assert.Equal("10:30", kg14.NormalizedTime);
        Assert.Equal(34, kg14.Total);
        Assert.Equal("Grefsenkollveien 14 F, 0490 Oslo", kg14.Address);
        Assert.Equal("90982259", kg14.Contact);

        var kg16 = Assert.Single(result.Rows, r => r.Name == "16 Grefsenlyst FUS barnehage as");
        Assert.Equal("10:30", kg16.NormalizedTime); // 10.30 -> 10:30
        Assert.Equal(44, kg16.Total);
        Assert.Equal("Grefsenkollveien 16 D, 0490 Oslo", kg16.Address);

        var andromeda = Assert.Single(result.Rows, r => r.Name == "Andromeda barnehage ULNA AS");
        Assert.Equal("09:30", andromeda.NormalizedTime); // 0930 -> 09:30
        Assert.Equal(61, andromeda.Total);
        Assert.Equal("+ 47 410 35 134", andromeda.Contact);

        var grefsenKirke = Assert.Single(result.Rows, r => r.Name == "Grefsen Kirkes barnehage");
        Assert.Equal("10:30", grefsenKirke.NormalizedTime); // 1030 -> 10:30
        Assert.Equal(28, grefsenKirke.Total);

        var brumlebassen = Assert.Single(result.Rows, r => r.Name == "Brumlebassen barnehage");
        Assert.Equal("09:45", brumlebassen.NormalizedTime); // 9:45 -> 09:45
        Assert.Equal(19, brumlebassen.Total);

        // 2. Non-phone parenthetical "(kr. 0,-)" must NOT be stripped as phone number
        var batchHelios = Assert.Single(result.Rows, r => r.Name == "BATCH- HELIOS (kr. 0,-)");
        Assert.Equal("11:00", batchHelios.NormalizedTime);
        Assert.Equal(1, batchHelios.Total);
        Assert.Equal("", batchHelios.Contact);

        // 3. Rows split across page breaks (73->74, 74->75, 76->77)
        var fossum = Assert.Single(result.Rows, r => r.Name == "FOSSUM Terrasse- Norlandia (2-S)");
        Assert.Equal("Basaltveien 20, 1359 Fossum", fossum.Address);
        Assert.Equal("11:15", fossum.NormalizedTime);
        Assert.Equal(55, fossum.Total);
        Assert.Equal("40 14 62 13", fossum.Contact);

        var kanvasHolmen = Assert.Single(result.Rows, r => r.Name == "Kanvas HOLMEN-barnehage");
        Assert.Equal("Holmenveien 47 E, 0376 Oslo", kanvasHolmen.Address);
        Assert.Equal("10:30", kanvasHolmen.NormalizedTime);
        Assert.Equal(44, kanvasHolmen.Total);
        Assert.Equal("459 62 525", kanvasHolmen.Contact);

        var vaekero = Assert.Single(result.Rows, r => r.Name == "Vækerø Gård Kanvas Barnehage (2-S)");
        Assert.Equal("Drammensveien 256, 0277 Oslo", vaekero.Address);
        Assert.Equal("10:30", vaekero.NormalizedTime);
        Assert.Equal(36, vaekero.Total);
        Assert.Equal("45217311/ 48 99 55 47", vaekero.Contact);

        // 4. Multi-line phone numbers stripped cleanly from Name
        var dokka = Assert.Single(result.Rows, r => r.Name == "DOKKA Barnehage");
        Assert.Equal("402 89 928/ 95 19 34 26", dokka.Contact);
        Assert.DoesNotContain("402", dokka.Name);

        // 5. No phone digits or footer artifacts in any kindergarten name
        Assert.All(result.Rows, r =>
        {
            Assert.DoesNotContain("https://", r.Name, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("Стр.", r.Name);
            Assert.DoesNotContain("EKSTRA LEVERINGER", r.Name, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("havregrøt", r.Name, StringComparison.OrdinalIgnoreCase);
        });
    }

    [Fact]
    public void FailsClearly_WhenKitchenHeadingMissing()
    {
        var pdfBytes = TestWebApplicationFactory.BuildSyntheticPdf(new[]
        {
            (40.0, 760.0, "Random Document Title"),
            (46.0, 700.0, "Barnehage"),
            (164.0, 700.0, "Adr"),
            (260.0, 700.0, "Kl"),
            (400.0, 700.0, "Tot"),
            (46.0, 670.0, "Solstråle barnehage"),
            (164.0, 670.0, "Storgata 1, 0155 Oslo"),
            (260.0, 670.0, "10:00"),
            (400.0, 670.0, "20"),
            (46.0, 640.0, "TOTALT"),
            (400.0, 640.0, "20")
        });

        var result = _parser.ParseBytes(pdfBytes);
        Assert.False(result.Success);
        Assert.Contains("Helios- Oslo-kjøkken", result.ErrorMessage);
        Assert.Empty(result.Rows);
    }

    [Fact]
    public void FailsClearly_WhenTotaltBoundaryMissing()
    {
        var pdfBytes = TestWebApplicationFactory.BuildSyntheticPdf(new[]
        {
            (40.0, 760.0, "Helios- Oslo-kjøkken"),
            (40.0, 735.0, "Leveringer - fredag 4. desember 2026"),
            (46.0, 700.0, "Barnehage"),
            (164.0, 700.0, "Adr"),
            (260.0, 700.0, "Kl"),
            (400.0, 700.0, "Tot"),
            (46.0, 670.0, "Solstråle barnehage"),
            (164.0, 670.0, "Storgata 1, 0155 Oslo"),
            (260.0, 670.0, "10:00"),
            (400.0, 670.0, "20")
        });

        var result = _parser.ParseBytes(pdfBytes);
        Assert.False(result.Success);
        Assert.Contains("TOTALT", result.ErrorMessage);
        Assert.Empty(result.Rows);
    }

    [Theory]
    [InlineData("10:30", "10:30")]
    [InlineData("10.30", "10:30")]
    [InlineData("0930", "09:30")]
    [InlineData("1030", "10:30")]
    [InlineData("9:45", "09:45")]
    [InlineData("9.45", "09:45")]
    [InlineData("25:00", null)]
    [InlineData("invalid", null)]
    [InlineData("", null)]
    public void NormalizesMixedTimeFormats(string input, string? expected)
    {
        Assert.Equal(expected, KitchenPdfParserService.NormalizeDeliveryTime(input));
    }

    [Theory]
    [InlineData("Leveringer - fredag 4. desember 2026", 2026, 12, 4)]
    [InlineData("Leveringer – mandag 12. januar 2027", 2027, 1, 12)]
    [InlineData("Leveringer - 05.03.2026", 2026, 3, 5)]
    public void ParsesNorwegianSummaryDates(string heading, int y, int m, int d)
    {
        Assert.Equal(new DateOnly(y, m, d), KitchenPdfParserService.TryParseSummaryHeadingDate(heading));
    }
}
