using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Backend.Data;
using Backend.DTOs;
using Backend.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Backend.Tests;

public class PdfImportIntegrationTests
{
    private const string ReferencePdfPath = @"C:\Users\imagi\Downloads\MATiBOX - Kjøkken.pdf";

    private static MultipartFormDataContent BuildPdfForm(
        byte[] pdfBytes,
        string fileName,
        Dictionary<string, string>? fields = null)
    {
        var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(pdfBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", fileName);
        if (fields != null)
        {
            foreach (var (k, v) in fields)
            {
                form.Add(new StringContent(v), k);
            }
        }
        return form;
    }

    [Fact]
    public async Task ReferencePdfImport_HandlesDateMismatch_PreservesMasterData_CreatesNewUnassigned_AndIsIdempotent()
    {
        Assert.True(File.Exists(ReferencePdfPath), $"Reference PDF not found at {ReferencePdfPath}");
        var pdfBytes = await File.ReadAllBytesAsync(ReferencePdfPath);

        await using var factory = new TestWebApplicationFactory();
        await factory.InitializeAsync();
        using var dispatcher = await factory.CreateAuthenticatedClientAsync("dispatcher@test.no", "disp123");

        // Seed 2 existing kindergartens:
        // 1) "14 Grefsenlyst FUS barnehage as" on Route Nord with custom master data & coordinates
        // 2) "Unrelated Directory Kg" NOT in the PDF (must NEVER be deleted by PDF import!)
        int routeNordId;
        int existing14Id;
        int unrelatedId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var route = new DeliveryRoute { Name = "Nord", NormalizedName = "nord" };
            db.DeliveryRoutes.Add(route);
            await db.SaveChangesAsync();
            routeNordId = route.Id;

            var kg14 = new Kindergarten
            {
                Name = "14 Grefsenlyst FUS barnehage as",
                Address = "Curated Master Address 14F, 0490 Oslo",
                Contact = "CURATED-PHONE",
                Time = "09:15",
                Total = 999,
                Latitude = 59.951111,
                Longitude = 10.781111,
                GoogleMapsUrl = "https://maps.example/14",
                RouteId = routeNordId
            };
            var unrelated = new Kindergarten
            {
                Name = "Unrelated Directory Barnehage",
                Address = "Andre veien 5, 0150 Oslo",
                Time = "09:00",
                Total = 10,
                Latitude = 59.91,
                Longitude = 10.75,
                RouteId = routeNordId
            };
            db.Kindergartens.AddRange(kg14, unrelated);
            await db.SaveChangesAsync();
            existing14Id = kg14.Id;
            unrelatedId = unrelated.Id;
        }

        // 1. Preview with DIFFERENT selectedDate (2026-12-06) -> HasDateMismatch == true
        using (var form = BuildPdfForm(pdfBytes, "MATiBOX - Kjøkken.pdf", new() { ["selectedDate"] = "2026-12-06" }))
        {
            var previewResp = await dispatcher.PostAsync("/api/imports/pdf/preview", form);
            previewResp.EnsureSuccessStatusCode();
            var preview = await previewResp.Content.ReadFromJsonAsync<PdfImportPreviewResponse>();
            Assert.NotNull(preview);
            Assert.True(preview!.Success);
            Assert.Equal("2026-12-04", preview.DetectedDate);
            Assert.True(preview.HasDateMismatch);
            Assert.Equal(49, preview.TotalParsedRows);
            Assert.Single(preview.Matched);
            Assert.Equal(existing14Id, preview.Matched[0].MatchedKindergartenId);
            Assert.Equal(48, preview.NewKindergartens.Count);
            Assert.Contains(preview.NewKindergartens, n => n.Name == "16 Grefsenlyst FUS barnehage as");
            Assert.Empty(preview.AmbiguousOrInvalid);
            Assert.Empty(preview.Duplicates);
        }

        // 2. Commit with date mismatch WITHOUT confirmDateMismatch=true -> 409 Conflict, ZERO DB writes
        using (var form = BuildPdfForm(pdfBytes, "MATiBOX - Kjøkken.pdf", new()
        {
            ["targetDate"] = "2026-12-06",
            ["confirmDateMismatch"] = "false"
        }))
        {
            var mismatchResp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            Assert.Equal(HttpStatusCode.Conflict, mismatchResp.StatusCode);
        }

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Assert.Equal(2, await db.Kindergartens.CountAsync());
            Assert.Equal(0, await db.DeliveryAssignments.CountAsync());
        }

        // 3. Commit to the detected PDF date (2026-12-04)
        using (var form = BuildPdfForm(pdfBytes, "MATiBOX - Kjøkken.pdf", new()
        {
            ["targetDate"] = "2026-12-04",
            ["confirmDateMismatch"] = "false",
            ["applyRemovals"] = "false"
        }))
        {
            var commitResp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            commitResp.EnsureSuccessStatusCode();
            var commit = await commitResp.Content.ReadFromJsonAsync<PdfImportCommitResponse>();
            Assert.Equal(49, commit!.ImportedCount);
            Assert.Equal(1, commit.MatchedCount);
            Assert.Equal(48, commit.CreatedKindergartensCount);
        }

        // Verify database state after first import
        int delivery14Id;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            // Permanent directory: 2 original + 48 new = 50 (unrelated kindergarten preserved!)
            Assert.Equal(50, await db.Kindergartens.CountAsync());
            Assert.NotNull(await db.Kindergartens.FindAsync(unrelatedId));

            // Curated master data & route membership on existing kindergarten preserved untouched!
            var kg14 = await db.Kindergartens.FindAsync(existing14Id);
            Assert.Equal("Curated Master Address 14F, 0490 Oslo", kg14!.Address);
            Assert.Equal("CURATED-PHONE", kg14.Contact);
            Assert.Equal("09:15", kg14.Time);
            Assert.Equal(999, kg14.Total);
            Assert.Equal(59.951111, kg14.Latitude);
            Assert.Equal(routeNordId, kg14.RouteId);

            // Daily delivery stores delivery-specific time (10:30) and Tot (34)
            var d14 = await db.DeliveryAssignments.SingleAsync(d => d.KindergartenId == existing14Id && d.DeliveryDate == new DateOnly(2026, 12, 4));
            Assert.Equal("10:30", d14.DeliveryTime);
            Assert.Equal(34, d14.Total);
            delivery14Id = d14.Id;

            // "16 Grefsenlyst" was created as a separate record, unassigned (RouteId == null), NO invented coordinates!
            var kg16 = await db.Kindergartens.SingleAsync(k => k.Name == "16 Grefsenlyst FUS barnehage as");
            Assert.NotEqual(existing14Id, kg16.Id);
            Assert.Null(kg16.RouteId);
            Assert.Null(kg16.Latitude);
            Assert.Null(kg16.Longitude);
        }

        // Mark delivery 14 as completed before re-importing
        var markResp = await dispatcher.PatchAsJsonAsync($"/api/deliveries/{delivery14Id}/toggle-delivered", new ToggleDeliveredRequest(true));
        markResp.EnsureSuccessStatusCode();

        // 4. Re-import the exact same PDF -> 100% idempotent, zero duplicates, preserves IsDelivered!
        using (var form = BuildPdfForm(pdfBytes, "MATiBOX - Kjøkken.pdf", new()
        {
            ["targetDate"] = "2026-12-04",
            ["confirmDateMismatch"] = "false",
            ["applyRemovals"] = "false"
        }))
        {
            var secondCommit = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            secondCommit.EnsureSuccessStatusCode();
            var result2 = await secondCommit.Content.ReadFromJsonAsync<PdfImportCommitResponse>();
            Assert.Equal(0, result2!.CreatedKindergartensCount);
            Assert.Equal(49, result2.RetainedDeliveriesCount);
            Assert.Equal(0, result2.AddedDeliveriesCount);
        }

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Assert.Equal(50, await db.Kindergartens.CountAsync());
            Assert.Equal(49, await db.DeliveryAssignments.CountAsync(d => d.DeliveryDate == new DateOnly(2026, 12, 4)));
            var d14 = await db.DeliveryAssignments.FindAsync(delivery14Id);
            Assert.True(d14!.IsDelivered);
        }
    }

    [Fact]
    public async Task InvalidImport_DoesNotPartiallyModifyData_AndRevisedPdfProtectsCompletedDeliveries()
    {
        await using var factory = new TestWebApplicationFactory();
        await factory.InitializeAsync();
        using var dispatcher = await factory.CreateAuthenticatedClientAsync("dispatcher@test.no", "disp123");

        // 1. Invalid PDF (missing TOTALT) must return 400 and modify nothing
        var invalidPdf = TestWebApplicationFactory.BuildSyntheticPdf(new[]
        {
            (40.0, 760.0, "Helios- Oslo-kjøkken"),
            (40.0, 735.0, "Leveringer - fredag 4. desember 2026"),
            (46.0, 700.0, "Barnehage"),
            (164.0, 700.0, "Adr"),
            (260.0, 700.0, "Kl"),
            (400.0, 700.0, "Tot"),
            (46.0, 670.0, "Broken Row Kg"),
            (164.0, 670.0, "Gate 1, 0150 Oslo"),
            (260.0, 670.0, "10:00"),
            (400.0, 670.0, "15")
        });

        using (var form = BuildPdfForm(invalidPdf, "broken.pdf", new()
        {
            ["targetDate"] = "2026-12-04",
            ["confirmDateMismatch"] = "true"
        }))
        {
            var resp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
        }

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Assert.Equal(0, await db.Kindergartens.CountAsync());
            Assert.Equal(0, await db.DeliveryAssignments.CountAsync());
        }

        // 2. Valid initial PDF with 2 kindergartens (Alpha & Beta)
        var initialPdf = TestWebApplicationFactory.BuildSyntheticPdf(new[]
        {
            (40.0, 760.0, "Helios- Oslo-kjøkken"),
            (40.0, 735.0, "Leveringer - fredag 4. desember 2026"),
            (46.0, 700.0, "Barnehage"),
            (164.0, 700.0, "Adr"),
            (260.0, 700.0, "Kl"),
            (400.0, 700.0, "Tot"),
            (46.0, 670.0, "Alpha Barnehage"),
            (164.0, 670.0, "Veien 1, 0150 Oslo"),
            (260.0, 670.0, "10:00"),
            (400.0, 670.0, "20"),
            (46.0, 640.0, "Beta Barnehage"),
            (164.0, 640.0, "Veien 2, 0150 Oslo"),
            (260.0, 640.0, "10:30"),
            (400.0, 640.0, "30"),
            (46.0, 600.0, "TOTALT"),
            (400.0, 600.0, "50")
        });

        using (var form = BuildPdfForm(initialPdf, "v1.pdf", new() { ["targetDate"] = "2026-12-04" }))
        {
            var resp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            resp.EnsureSuccessStatusCode();
        }

        // Mark Alpha as DELIVERED, keep Beta as pending
        var deliveriesV1 = await dispatcher.GetFromJsonAsync<List<DeliveryAssignmentDto>>("/api/deliveries?date=2026-12-04");
        var alphaDelivery = deliveriesV1!.Single(d => d.Kindergarten.Name == "Alpha Barnehage");
        var markAlphaResp = await dispatcher.PatchAsJsonAsync($"/api/deliveries/{alphaDelivery.Id}/toggle-delivered", new ToggleDeliveredRequest(true));
        markAlphaResp.EnsureSuccessStatusCode();

        // 3. Revised PDF for same date omits BOTH Alpha (completed) and Beta (pending), adds Gamma
        var revisedPdf = TestWebApplicationFactory.BuildSyntheticPdf(new[]
        {
            (40.0, 760.0, "Helios- Oslo-kjøkken"),
            (40.0, 735.0, "Leveringer - fredag 4. desember 2026"),
            (46.0, 700.0, "Barnehage"),
            (164.0, 700.0, "Adr"),
            (260.0, 700.0, "Kl"),
            (400.0, 700.0, "Tot"),
            (46.0, 670.0, "Gamma Barnehage"),
            (164.0, 670.0, "Veien 3, 0150 Oslo"),
            (260.0, 670.0, "11:00"),
            (400.0, 670.0, "40"),
            (46.0, 630.0, "TOTALT"),
            (400.0, 630.0, "40")
        });

        // Preview shows Gamma added, Beta removed pending, Alpha protected completed!
        using (var form = BuildPdfForm(revisedPdf, "v2.pdf", new() { ["selectedDate"] = "2026-12-04" }))
        {
            var prevResp = await dispatcher.PostAsync("/api/imports/pdf/preview", form);
            prevResp.EnsureSuccessStatusCode();
            var prev = await prevResp.Content.ReadFromJsonAsync<PdfImportPreviewResponse>();
            Assert.True(prev!.RevisionDiff.HasExistingDeliveries);
            Assert.Contains("Gamma Barnehage", prev.RevisionDiff.AddedNames);
            Assert.Single(prev.RevisionDiff.RemovedPending, x => x.KindergartenName == "Beta Barnehage");
            Assert.Single(prev.RevisionDiff.ProtectedCompletedRemovals, x => x.KindergartenName == "Alpha Barnehage");
        }

        // Commit revised PDF with applyRemovals=true -> Beta removed, Gamma added, Alpha PROTECTED & still delivered!
        using (var form = BuildPdfForm(revisedPdf, "v2.pdf", new()
        {
            ["targetDate"] = "2026-12-04",
            ["applyRemovals"] = "true",
            ["allowRemoveCompleted"] = "false"
        }))
        {
            var commitResp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            commitResp.EnsureSuccessStatusCode();
            var commit = await commitResp.Content.ReadFromJsonAsync<PdfImportCommitResponse>();
            Assert.Equal(1, commit!.RemovedPendingCount);
            Assert.Equal(1, commit.ProtectedCompletedCount);
        }

        var deliveriesV2 = await dispatcher.GetFromJsonAsync<List<DeliveryAssignmentDto>>("/api/deliveries?date=2026-12-04");
        Assert.Equal(2, deliveriesV2!.Count);
        var alphaAfter = Assert.Single(deliveriesV2, d => d.Kindergarten.Name == "Alpha Barnehage");
        Assert.True(alphaAfter.IsDelivered);
        Assert.Single(deliveriesV2, d => d.Kindergarten.Name == "Gamma Barnehage");
        Assert.DoesNotContain(deliveriesV2, d => d.Kindergarten.Name == "Beta Barnehage");

        // Also verify invalid/incomplete row blocks commit without partial write
        var incompletePdf = TestWebApplicationFactory.BuildSyntheticPdf(new[]
        {
            (40.0, 760.0, "Helios- Oslo-kjøkken"),
            (40.0, 735.0, "Leveringer - lørdag 5. desember 2026"),
            (46.0, 700.0, "Barnehage"),
            (164.0, 700.0, "Adr"),
            (260.0, 700.0, "Kl"),
            (400.0, 700.0, "Tot"),
            (46.0, 670.0, "Delta Valid Barnehage"),
            (164.0, 670.0, "Veien 4, 0150 Oslo"),
            (260.0, 670.0, "10:00"),
            (400.0, 670.0, "12"),
            (46.0, 640.0, "Epsilon Missing Time"),
            (164.0, 640.0, "Veien 5, 0150 Oslo"),
            (400.0, 640.0, "15"),
            (46.0, 600.0, "TOTALT"),
            (400.0, 600.0, "27")
        });

        using (var form = BuildPdfForm(incompletePdf, "incomplete.pdf", new() { ["targetDate"] = "2026-12-05" }))
        {
            var resp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
        }

        // Neither Delta nor Epsilon should have been created (transactional rollback!)
        var kgsAfterRollback = await dispatcher.GetFromJsonAsync<List<KindergartenDto>>("/api/kindergartens");
        Assert.DoesNotContain(kgsAfterRollback!, k => k.Name == "Delta Valid Barnehage");
        Assert.DoesNotContain(kgsAfterRollback!, k => k.Name == "Epsilon Missing Time");

        // Providing explicit Skip resolution for row #2 commits Delta cleanly
        var resolutions = JsonSerializer.Serialize(new[] { new RowResolutionRequest(2, "Skip") });
        using (var form = BuildPdfForm(incompletePdf, "incomplete.pdf", new()
        {
            ["targetDate"] = "2026-12-05",
            ["resolutionsJson"] = resolutions
        }))
        {
            var resp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            resp.EnsureSuccessStatusCode();
        }

        var kgsFinal = await dispatcher.GetFromJsonAsync<List<KindergartenDto>>("/api/kindergartens");
        Assert.Contains(kgsFinal!, k => k.Name == "Delta Valid Barnehage");
        Assert.DoesNotContain(kgsFinal!, k => k.Name == "Epsilon Missing Time");
    }

    [Fact]
    public async Task AmbiguousNamesAndDuplicateRows_FlaggedWithoutSilentMerge_AndRouteAssignmentWorksAfterImport()
    {
        await using var factory = new TestWebApplicationFactory();
        await factory.InitializeAsync();
        using var dispatcher = await factory.CreateAuthenticatedClientAsync("dispatcher@test.no", "disp123");
        using var driver1 = await factory.CreateAuthenticatedClientAsync("driver1@test.no", "drv123");

        // Seed an existing kindergarten with a closely similar name ("Grefsen Kirke barnehage")
        var existingKg = await (await dispatcher.PostAsJsonAsync("/api/kindergartens", new SaveKindergartenRequest(
            "Grefsen Kirke barnehage", "Gladsvei 47, 0489 Oslo", "40814133", "10:30", 28, 59.95, 10.78, null)))
            .Content.ReadFromJsonAsync<KindergartenDto>();

        var pdfWithAmbiguousAndDup = TestWebApplicationFactory.BuildSyntheticPdf(new[]
        {
            (40.0, 760.0, "Helios- Oslo-kjøkken"),
            (40.0, 735.0, "Leveringer - mandag 7. desember 2026"),
            (46.0, 700.0, "Barnehage"),
            (170.0, 700.0, "Adr"),
            (310.0, 700.0, "Kl"),
            (410.0, 700.0, "Tot"),
            // Row 1: Similar name + same address -> MUST be flagged Ambiguous, NOT silently merged!
            (46.0, 670.0, "Grefsen Kirkes barnehage"),
            (170.0, 670.0, "Gladsvei 47, 0489 Oslo"),
            (310.0, 670.0, "10:30"),
            (410.0, 670.0, "28"),
            // Row 2: New kindergarten
            (46.0, 640.0, "Furu Barnehage"),
            (170.0, 640.0, "Skogsveien 1, 0150 Oslo"),
            (310.0, 640.0, "10:00"),
            (410.0, 640.0, "20"),
            // Row 3: Duplicate of Row 2 within same PDF
            (46.0, 610.0, "Furu Barnehage"),
            (170.0, 610.0, "Skogsveien 1, 0150 Oslo"),
            (310.0, 610.0, "10:00"),
            (410.0, 610.0, "20"),
            (46.0, 570.0, "TOTALT"),
            (410.0, 570.0, "68")
        });

        using (var form = BuildPdfForm(pdfWithAmbiguousAndDup, "ambig.pdf", new() { ["selectedDate"] = "2026-12-07" }))
        {
            var prevResp = await dispatcher.PostAsync("/api/imports/pdf/preview", form);
            prevResp.EnsureSuccessStatusCode();
            var prev = await prevResp.Content.ReadFromJsonAsync<PdfImportPreviewResponse>();
            Assert.NotNull(prev);
            var ambig = Assert.Single(prev!.AmbiguousOrInvalid);
            Assert.Equal("Ambiguous", ambig.Status);
            Assert.Contains(ambig.Candidates, c => c.KindergartenId == existingKg!.Id);
            Assert.Single(prev.Duplicates, d => d.Name == "Furu Barnehage");
        }

        // Committing without resolving the ambiguous row fails cleanly (no silent merge, no partial writes)
        using (var form = BuildPdfForm(pdfWithAmbiguousAndDup, "ambig.pdf", new() { ["targetDate"] = "2026-12-07" }))
        {
            var resp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
        }

        // Resolve Row 1 explicitly as MatchExisting -> commits cleanly with 0 duplicate Furu rows
        var resolutions = JsonSerializer.Serialize(new[]
        {
            new RowResolutionRequest(1, "MatchExisting", TargetKindergartenId: existingKg!.Id)
        });
        using (var form = BuildPdfForm(pdfWithAmbiguousAndDup, "ambig.pdf", new()
        {
            ["targetDate"] = "2026-12-07",
            ["resolutionsJson"] = resolutions
        }))
        {
            var resp = await dispatcher.PostAsync("/api/imports/pdf/commit", form);
            resp.EnsureSuccessStatusCode();
            var commit = await resp.Content.ReadFromJsonAsync<PdfImportCommitResponse>();
            Assert.Equal(2, commit!.ImportedCount);
            Assert.Equal(1, commit.MatchedCount);
            Assert.Equal(1, commit.CreatedKindergartensCount);
        }

        // Now assign a route & driver AFTER PDF import -> Driver 1 immediately receives the intersected stop!
        var routePost = await (await dispatcher.PostAsJsonAsync("/api/routes", new CreateRouteRequest("PostImport Route")))
            .Content.ReadFromJsonAsync<DeliveryRouteDto>();
        var addMemberResp = await dispatcher.PostAsJsonAsync($"/api/routes/{routePost!.Id}/kindergartens",
            new AddKindergartenToRouteRequest(existingKg.Id));
        addMemberResp.EnsureSuccessStatusCode();
        var assignDrvResp = await dispatcher.PutAsJsonAsync("/api/route-assignments",
            new AssignRouteDriverRequest("2026-12-07", routePost.Id, factory.Driver1Id));
        assignDrvResp.EnsureSuccessStatusCode();

        var drvSchedule = await driver1.GetFromJsonAsync<DriverDailyScheduleDto>("/api/deliveries/my-day?date=2026-12-07");
        Assert.NotNull(drvSchedule);
        Assert.Equal("PostImport Route", drvSchedule!.AssignedRouteName);
        var singleStop = Assert.Single(drvSchedule.Stops);
        Assert.Equal(existingKg.Id, singleStop.KindergartenId);
    }
}
