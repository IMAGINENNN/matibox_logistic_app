using System.Net;
using System.Net.Http.Json;
using Backend.Data;
using Backend.DTOs;
using Backend.Models;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace Backend.Tests;

public class RoutesAndDeliveriesIntegrationTests
{
    [Fact]
    public async Task NoAutoScheduling_EmptyDeliveriesBeforeImport_AndCreateKgDoesNotSchedule()
    {
        await using var factory = new TestWebApplicationFactory();
        await factory.InitializeAsync();
        using var dispatcher = await factory.CreateAuthenticatedClientAsync("dispatcher@test.no", "disp123");

        // Creating a kindergarten adds it to the permanent directory only
        var createResp = await dispatcher.PostAsJsonAsync("/api/kindergartens", new SaveKindergartenRequest(
            Name: "Permanent Dir Barnehage",
            Address: "Storgata 10, 0155 Oslo",
            Contact: "90001122",
            Time: "10:00",
            Total: 25,
            Latitude: null,
            Longitude: null,
            GoogleMapsUrl: null
        ));
        createResp.EnsureSuccessStatusCode();
        var kg = await createResp.Content.ReadFromJsonAsync<KindergartenDto>();
        Assert.NotNull(kg);
        Assert.Null(kg!.RouteId);
        Assert.False(kg.HasCoordinates);

        // Deliveries for any date must remain empty before an explicit PDF import
        var deliveries = await dispatcher.GetFromJsonAsync<List<DeliveryAssignmentDto>>("/api/deliveries?date=2026-12-04");
        Assert.NotNull(deliveries);
        Assert.Empty(deliveries!);

        var dayStatus = await dispatcher.GetFromJsonAsync<DayStatusDto>("/api/deliveries/day-status?date=2026-12-04");
        Assert.NotNull(dayStatus);
        Assert.False(dayStatus!.HasImportedDeliveries);
    }

    [Fact]
    public async Task RouteMembership_MoveRequiresConfirmation_PreventsDuplicates_AndDetectsConcurrency()
    {
        await using var factory = new TestWebApplicationFactory();
        await factory.InitializeAsync();
        using var dispatcher = await factory.CreateAuthenticatedClientAsync("dispatcher@test.no", "disp123");

        // Create two routes & one kindergarten
        var r1 = await (await dispatcher.PostAsJsonAsync("/api/routes", new CreateRouteRequest("Oslo Nord")))
            .Content.ReadFromJsonAsync<DeliveryRouteDto>();
        var r2 = await (await dispatcher.PostAsJsonAsync("/api/routes", new CreateRouteRequest("Oslo Vest")))
            .Content.ReadFromJsonAsync<DeliveryRouteDto>();
        var r3 = await (await dispatcher.PostAsJsonAsync("/api/routes", new CreateRouteRequest("Sentrum")))
            .Content.ReadFromJsonAsync<DeliveryRouteDto>();

        var kg = await (await dispatcher.PostAsJsonAsync("/api/kindergartens", new SaveKindergartenRequest(
            "Solstråle Barnehage", "Veien 1, 0150 Oslo", "91112222", "10:00", 30, 59.91, 10.75, null)))
            .Content.ReadFromJsonAsync<KindergartenDto>();

        // Add kindergarten to Route 1
        var add1 = await dispatcher.PostAsJsonAsync($"/api/routes/{r1!.Id}/kindergartens",
            new AddKindergartenToRouteRequest(kg!.Id));
        add1.EnsureSuccessStatusCode();

        // Attempt to add to Route 2 WITHOUT confirmation -> 409 with exact prompt message
        var conflictResp = await dispatcher.PostAsJsonAsync($"/api/routes/{r2!.Id}/kindergartens",
            new AddKindergartenToRouteRequest(kg.Id, ConfirmMove: false));
        Assert.Equal(HttpStatusCode.Conflict, conflictResp.StatusCode);

        var conflict = await conflictResp.Content.ReadFromJsonAsync<RouteMoveConflictResponse>();
        Assert.NotNull(conflict);
        Assert.True(conflict!.RequiresMoveConfirmation);
        Assert.Equal("Solstråle Barnehage is already assigned to route 'Oslo Nord'. Would you like to move it to 'Oslo Vest'?", conflict.Message);
        Assert.Equal(r1.Id, conflict.CurrentRouteId);

        // Verify Cancel left everything unchanged
        var routesAfterCancel = await dispatcher.GetFromJsonAsync<List<DeliveryRouteDto>>("/api/routes");
        Assert.NotNull(routesAfterCancel);
        Assert.Single(routesAfterCancel!.First(r => r.Id == r1.Id).Kindergartens);
        Assert.Empty(routesAfterCancel!.First(r => r.Id == r2.Id).Kindergartens);

        // Simulate concurrent dispatcher moving it to Route 3 first
        var concurrentMove = await dispatcher.PostAsJsonAsync($"/api/routes/{r3!.Id}/kindergartens",
            new AddKindergartenToRouteRequest(kg.Id, ConfirmMove: true, ExpectedCurrentRouteId: r1.Id));
        concurrentMove.EnsureSuccessStatusCode();

        // Now original dispatcher confirms move from stale ExpectedCurrentRouteId = r1.Id -> MUST be rejected (409) instead of silently overwriting!
        var staleMoveResp = await dispatcher.PostAsJsonAsync($"/api/routes/{r2.Id}/kindergartens",
            new AddKindergartenToRouteRequest(kg.Id, ConfirmMove: true, ExpectedCurrentRouteId: r1.Id));
        Assert.Equal(HttpStatusCode.Conflict, staleMoveResp.StatusCode);
        var staleConflict = await staleMoveResp.Content.ReadFromJsonAsync<RouteMoveConflictResponse>();
        Assert.True(staleConflict!.ConcurrentChange);
        Assert.Equal(r3.Id, staleConflict.CurrentRouteId);

        // Confirming with the fresh ExpectedCurrentRouteId = r3.Id succeeds atomically
        var validMove = await dispatcher.PostAsJsonAsync($"/api/routes/{r2.Id}/kindergartens",
            new AddKindergartenToRouteRequest(kg.Id, ConfirmMove: true, ExpectedCurrentRouteId: r3.Id));
        validMove.EnsureSuccessStatusCode();

        // Verify no duplicate membership across all routes
        var allRoutes = await dispatcher.GetFromJsonAsync<List<DeliveryRouteDto>>("/api/routes");
        Assert.NotNull(allRoutes);
        var membershipCount = allRoutes!.Sum(r => r.Kindergartens.Count(k => k.Id == kg.Id));
        Assert.Equal(1, membershipCount);
        Assert.Single(allRoutes!.First(r => r.Id == r2.Id).Kindergartens);

        // Remove from route makes it unassigned again
        var rem = await dispatcher.DeleteAsync($"/api/routes/{r2.Id}/kindergartens/{kg.Id}");
        rem.EnsureSuccessStatusCode();
        var kgsAfter = await dispatcher.GetFromJsonAsync<List<KindergartenDto>>("/api/kindergartens");
        Assert.Null(kgsAfter!.Single(k => k.Id == kg.Id).RouteId);
    }

    [Fact]
    public async Task DailyDriverRouteAssignments_EnforceOneToOnePerDate_AndDriverSeesExactIntersection()
    {
        await using var factory = new TestWebApplicationFactory();
        await factory.InitializeAsync();
        using var dispatcher = await factory.CreateAuthenticatedClientAsync("dispatcher@test.no", "disp123");
        using var driver1 = await factory.CreateAuthenticatedClientAsync("driver1@test.no", "drv123");
        using var driver2 = await factory.CreateAuthenticatedClientAsync("driver2@test.no", "drv123");

        // Create two routes
        var routeA = await (await dispatcher.PostAsJsonAsync("/api/routes", new CreateRouteRequest("Route A")))
            .Content.ReadFromJsonAsync<DeliveryRouteDto>();
        var routeB = await (await dispatcher.PostAsJsonAsync("/api/routes", new CreateRouteRequest("Route B")))
            .Content.ReadFromJsonAsync<DeliveryRouteDto>();

        // Assign Route A to Driver 1 on 2026-12-04 BEFORE any deliveries exist (tests pre-import assignment!)
        var assignOk = await dispatcher.PutAsJsonAsync("/api/route-assignments",
            new AssignRouteDriverRequest("2026-12-04", routeA!.Id, factory.Driver1Id));
        assignOk.EnsureSuccessStatusCode();

        // Driver 1 CANNOT receive Route B on the same date (409 Conflict with current assignment info)
        var driverConflict = await dispatcher.PutAsJsonAsync("/api/route-assignments",
            new AssignRouteDriverRequest("2026-12-04", routeB!.Id, factory.Driver1Id));
        Assert.Equal(HttpStatusCode.Conflict, driverConflict.StatusCode);
        var drvConflictBody = await driverConflict.Content.ReadFromJsonAsync<RouteAssignmentConflictResponse>();
        Assert.Equal("DriverAlreadyAssigned", drvConflictBody!.ConflictType);
        Assert.Equal("Route A", drvConflictBody.DriverExistingRouteName);

        // Route A CANNOT receive Driver 2 on the same date (409 Conflict with current assignment info)
        var routeConflict = await dispatcher.PutAsJsonAsync("/api/route-assignments",
            new AssignRouteDriverRequest("2026-12-04", routeA.Id, factory.Driver2Id));
        Assert.Equal(HttpStatusCode.Conflict, routeConflict.StatusCode);
        var rteConflictBody = await routeConflict.Content.ReadFromJsonAsync<RouteAssignmentConflictResponse>();
        Assert.Equal("RouteAlreadyAssigned", rteConflictBody!.ConflictType);
        Assert.Equal("Ola Sjåfør", rteConflictBody.RouteExistingDriverName);

        // Driver 1 CAN have Route B on a DIFFERENT date (2026-12-05)
        var diffDateOk = await dispatcher.PutAsJsonAsync("/api/route-assignments",
            new AssignRouteDriverRequest("2026-12-05", routeB.Id, factory.Driver1Id));
        diffDateOk.EnsureSuccessStatusCode();

        // Seed 5 kindergartens in Route A (one with null coords!), 1 in Route B, 1 unassigned;
        // schedule ONLY 3 of Route A's kindergartens + Route B's + Unassigned on 2026-12-04
        int scheduledStopOnRouteAId;
        int scheduledStopOnRouteBId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var kgsA = new List<Kindergarten>();
            for (int i = 1; i <= 5; i++)
            {
                var k = new Kindergarten
                {
                    Name = $"RouteA Kg {i}",
                    Address = $"Gate {i}, 0150 Oslo",
                    Time = $"10:{i * 10:D2}",
                    Total = 10 + i,
                    Latitude = i == 3 ? null : 59.90 + i * 0.01,
                    Longitude = i == 3 ? null : 10.70 + i * 0.01,
                    RouteId = routeA.Id
                };
                db.Kindergartens.Add(k);
                kgsA.Add(k);
            }
            var kgB = new Kindergarten { Name = "RouteB Kg", Address = "Gate B, 0150 Oslo", Time = "10:00", Total = 20, Latitude = 59.92, Longitude = 10.72, RouteId = routeB.Id };
            var kgNoRoute = new Kindergarten { Name = "NoRoute Kg", Address = "Gate C, 0150 Oslo", Time = "10:30", Total = 15, Latitude = 59.93, Longitude = 10.73, RouteId = null };
            db.Kindergartens.AddRange(kgB, kgNoRoute);
            await db.SaveChangesAsync();

            var date = new DateOnly(2026, 12, 4);
            var dA1 = new DeliveryAssignment { KindergartenId = kgsA[0].Id, DeliveryDate = date, DeliveryTime = "10:15", Total = 33 };
            var dA2 = new DeliveryAssignment { KindergartenId = kgsA[1].Id, DeliveryDate = date, DeliveryTime = "10:30", Total = 44 };
            var dA3 = new DeliveryAssignment { KindergartenId = kgsA[2].Id, DeliveryDate = date, DeliveryTime = "10:45", Total = 55 };
            var dB = new DeliveryAssignment { KindergartenId = kgB.Id, DeliveryDate = date, DeliveryTime = "10:00", Total = 20 };
            var dNone = new DeliveryAssignment { KindergartenId = kgNoRoute.Id, DeliveryDate = date, DeliveryTime = "10:30", Total = 15 };
            db.DeliveryAssignments.AddRange(dA1, dA2, dA3, dB, dNone);
            await db.SaveChangesAsync();

            scheduledStopOnRouteAId = dA1.Id;
            scheduledStopOnRouteBId = dB.Id;
        }

        // Dispatcher sees all 5 scheduled stops with distinct AssignmentStatus labels
        var dispStops = await dispatcher.GetFromJsonAsync<List<DeliveryAssignmentDto>>("/api/deliveries?date=2026-12-04");
        Assert.Equal(5, dispStops!.Count);
        Assert.Equal(3, dispStops.Count(s => s.AssignmentStatus == "Assigned" && s.DriverId == factory.Driver1Id));
        Assert.Single(dispStops, s => s.AssignmentStatus == "RouteWithoutDriver" && s.RouteName == "Route B");
        Assert.Single(dispStops, s => s.AssignmentStatus == "NoRoute" && s.Kindergarten.Name == "NoRoute Kg");

        // Driver 1 sees ONLY the 3 scheduled stops from Route A (intersection of 5 route members & scheduled date!)
        var drv1Schedule = await driver1.GetFromJsonAsync<DriverDailyScheduleDto>("/api/deliveries/my-day?date=2026-12-04");
        Assert.NotNull(drv1Schedule);
        Assert.Equal("Route A", drv1Schedule!.AssignedRouteName);
        Assert.Equal(5, drv1Schedule.RouteKindergartenCount);
        Assert.Equal(3, drv1Schedule.Stops.Count);
        Assert.All(drv1Schedule.Stops, s => Assert.Equal(routeA.Id, s.RouteId));

        // Driver 2 (no route assigned on 2026-12-04) sees 0 stops
        var drv2Stops = await driver2.GetFromJsonAsync<List<DeliveryAssignmentDto>>("/api/deliveries?date=2026-12-04");
        Assert.Empty(drv2Stops!);

        // Driver authorization checks: Drivers cannot access management/import endpoints or update unauthorized stops
        Assert.Equal(HttpStatusCode.Forbidden, (await driver1.GetAsync("/api/routes")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await driver1.GetAsync("/api/kindergartens")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await driver1.PutAsJsonAsync("/api/route-assignments",
            new AssignRouteDriverRequest("2026-12-04", routeB.Id, factory.Driver2Id))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await driver2.PatchAsJsonAsync($"/api/deliveries/{scheduledStopOnRouteAId}/toggle-delivered",
            new ToggleDeliveredRequest(true))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await driver1.PatchAsJsonAsync($"/api/deliveries/{scheduledStopOnRouteBId}/toggle-delivered",
            new ToggleDeliveredRequest(true))).StatusCode);

        // Legacy individual stop claim/unclaim/assign endpoints MUST NOT bypass route rules
        Assert.Equal(HttpStatusCode.BadRequest, (await driver2.PostAsync($"/api/deliveries/{scheduledStopOnRouteBId}/claim", null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await driver1.PostAsync($"/api/deliveries/{scheduledStopOnRouteAId}/unclaim", null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await dispatcher.PostAsJsonAsync($"/api/deliveries/{scheduledStopOnRouteBId}/assign",
            new AssignDriverRequest(factory.Driver2Id))).StatusCode);

        // Driver 1 optimizes stops (including stop without coordinates!) and reorders stops cleanly
        var optResp = await driver1.PostAsJsonAsync("/api/deliveries/optimize", new OptimizeRouteRequest(null, "2026-12-04", 59.95, 10.76));
        optResp.EnsureSuccessStatusCode();
        var optimized = await optResp.Content.ReadFromJsonAsync<List<DeliveryAssignmentDto>>();
        Assert.Equal(3, optimized!.Count);
        Assert.Equal(new[] { 1, 2, 3 }, optimized.Select(s => s.SequenceOrder).OrderBy(x => x).ToArray());

        // SignalR live update verification when Driver 1 completes a stop
        var token = await factory.GetTokenAsync("dispatcher@test.no", "disp123");
        var hubEventReceived = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var hubConn = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/logistics"), options =>
            {
                options.AccessTokenProvider = () => Task.FromResult<string?>(token);
                options.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
            })
            .Build();

        hubConn.On<object>("LogisticsChanged", payload =>
        {
            hubEventReceived.TrySetResult(payload.ToString() ?? "changed");
        });
        await hubConn.StartAsync();

        var toggleResp = await driver1.PatchAsJsonAsync(
            $"/api/deliveries/{scheduledStopOnRouteAId}/toggle-delivered",
            new ToggleDeliveredRequest(true));
        toggleResp.EnsureSuccessStatusCode();
        var toggled = await toggleResp.Content.ReadFromJsonAsync<DeliveryAssignmentDto>();
        Assert.True(toggled!.IsDelivered);
        Assert.NotNull(toggled.DeliveredAt);

        var received = await Task.WhenAny(hubEventReceived.Task, Task.Delay(TimeSpan.FromSeconds(5)));
        Assert.Same(hubEventReceived.Task, received);
    }

    [Fact]
    public async Task TransferDeliveryDriver_DriverOnlyKeepsRouteAndRefreshesNextDay_AndNeverDuplicatesAcrossDrivers()
    {
        await using var factory = new TestWebApplicationFactory();
        await factory.InitializeAsync();
        using var dispatcher = await factory.CreateAuthenticatedClientAsync("dispatcher@test.no", "disp123");
        using var driver1 = await factory.CreateAuthenticatedClientAsync("driver1@test.no", "drv123");
        using var driver2 = await factory.CreateAuthenticatedClientAsync("driver2@test.no", "drv123");

        var routeA = await (await dispatcher.PostAsJsonAsync("/api/routes", new CreateRouteRequest("Route A")))
            .Content.ReadFromJsonAsync<DeliveryRouteDto>();
        var routeB = await (await dispatcher.PostAsJsonAsync("/api/routes", new CreateRouteRequest("Route B")))
            .Content.ReadFromJsonAsync<DeliveryRouteDto>();

        // Assign Route A -> Driver 1 and Route B -> Driver 2 on BOTH Day 1 and Day 2
        foreach (var day in new[] { "2026-12-04", "2026-12-05" })
        {
            (await dispatcher.PutAsJsonAsync("/api/route-assignments",
                new AssignRouteDriverRequest(day, routeA!.Id, factory.Driver1Id))).EnsureSuccessStatusCode();
            (await dispatcher.PutAsJsonAsync("/api/route-assignments",
                new AssignRouteDriverRequest(day, routeB!.Id, factory.Driver2Id))).EnsureSuccessStatusCode();
        }

        int kg1Id, kg2Id, kg3Id;
        int day1Kg1DeliveryId, day1Kg2DeliveryId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var kg1 = new Kindergarten { Name = "Kg 1", Address = "Gate 1, 0150 Oslo", Time = "10:00", Total = 20, Latitude = 59.91, Longitude = 10.71, RouteId = routeA!.Id };
            var kg2 = new Kindergarten { Name = "Kg 2", Address = "Gate 2, 0150 Oslo", Time = "10:15", Total = 30, Latitude = 59.92, Longitude = 10.72, RouteId = routeA.Id };
            var kg3 = new Kindergarten { Name = "Kg 3", Address = "Gate 3, 0150 Oslo", Time = "10:30", Total = 40, Latitude = 59.93, Longitude = 10.73, RouteId = routeB!.Id };
            db.Kindergartens.AddRange(kg1, kg2, kg3);
            await db.SaveChangesAsync();

            kg1Id = kg1.Id;
            kg2Id = kg2.Id;
            kg3Id = kg3.Id;

            var d1 = new DateOnly(2026, 12, 4);
            var d2 = new DateOnly(2026, 12, 5);
            var deliv1_1 = new DeliveryAssignment { KindergartenId = kg1Id, DeliveryDate = d1, DeliveryTime = "10:00", Total = 20 };
            var deliv1_2 = new DeliveryAssignment { KindergartenId = kg2Id, DeliveryDate = d1, DeliveryTime = "10:15", Total = 30 };
            var deliv1_3 = new DeliveryAssignment { KindergartenId = kg3Id, DeliveryDate = d1, DeliveryTime = "10:30", Total = 40 };
            var deliv2_1 = new DeliveryAssignment { KindergartenId = kg1Id, DeliveryDate = d2, DeliveryTime = "10:00", Total = 20 };
            var deliv2_2 = new DeliveryAssignment { KindergartenId = kg2Id, DeliveryDate = d2, DeliveryTime = "10:15", Total = 30 };
            var deliv2_3 = new DeliveryAssignment { KindergartenId = kg3Id, DeliveryDate = d2, DeliveryTime = "10:30", Total = 40 };
            db.DeliveryAssignments.AddRange(deliv1_1, deliv1_2, deliv1_3, deliv2_1, deliv2_2, deliv2_3);
            await db.SaveChangesAsync();

            day1Kg1DeliveryId = deliv1_1.Id;
            day1Kg2DeliveryId = deliv1_2.Id;
        }

        // Drivers cannot call transfer-driver
        Assert.Equal(HttpStatusCode.Forbidden, (await driver1.PostAsJsonAsync(
            $"/api/deliveries/{day1Kg2DeliveryId}/transfer-driver",
            new TransferDeliveryDriverRequest(factory.Driver2Id, "DriverOnly"))).StatusCode);

        // 1. Send Kg 2 to Driver 2 for Day 1 ONLY (keeps permanent Route A!)
        var transferDayOnlyResp = await dispatcher.PostAsJsonAsync(
            $"/api/deliveries/{day1Kg2DeliveryId}/transfer-driver",
            new TransferDeliveryDriverRequest(factory.Driver2Id, "DriverOnly"));
        transferDayOnlyResp.EnsureSuccessStatusCode();
        var transferred = await transferDayOnlyResp.Content.ReadFromJsonAsync<DeliveryAssignmentDto>();
        Assert.NotNull(transferred);
        Assert.Equal(routeA!.Id, transferred!.RouteId);
        Assert.Equal("Route A", transferred.RouteName);
        Assert.Equal(factory.Driver2Id, transferred.DriverId);
        Assert.True(transferred.IsDriverOverride);

        // Day 1: Driver 1 has ONLY Kg 1; Driver 2 has Kg 2 + Kg 3 (ZERO overlap — strictly one driver per kindergarten!)
        var d1Drv1 = await driver1.GetFromJsonAsync<DriverDailyScheduleDto>("/api/deliveries/my-day?date=2026-12-04");
        var d1Drv2 = await driver2.GetFromJsonAsync<DriverDailyScheduleDto>("/api/deliveries/my-day?date=2026-12-04");
        Assert.Single(d1Drv1!.Stops, s => s.KindergartenId == kg1Id);
        Assert.DoesNotContain(d1Drv1.Stops, s => s.KindergartenId == kg2Id);
        Assert.Equal(2, d1Drv2!.Stops.Count);
        Assert.Contains(d1Drv2.Stops, s => s.KindergartenId == kg2Id && s.IsDriverOverride);
        Assert.Contains(d1Drv2.Stops, s => s.KindergartenId == kg3Id && !s.IsDriverOverride);

        // Driver 1 is FORBIDDEN from completing Kg 2 on Day 1, while Driver 2 CAN complete it
        Assert.Equal(HttpStatusCode.Forbidden, (await driver1.PatchAsJsonAsync(
            $"/api/deliveries/{day1Kg2DeliveryId}/toggle-delivered",
            new ToggleDeliveredRequest(true))).StatusCode);
        var drv2Complete = await driver2.PatchAsJsonAsync(
            $"/api/deliveries/{day1Kg2DeliveryId}/toggle-delivered",
            new ToggleDeliveredRequest(true));
        drv2Complete.EnsureSuccessStatusCode();

        // Day 2 (NEXT DAY): Kg 2 automatically refreshes back to Route A -> Driver 1!
        var d2Drv1 = await driver1.GetFromJsonAsync<DriverDailyScheduleDto>("/api/deliveries/my-day?date=2026-12-05");
        var d2Drv2 = await driver2.GetFromJsonAsync<DriverDailyScheduleDto>("/api/deliveries/my-day?date=2026-12-05");
        Assert.Equal(2, d2Drv1!.Stops.Count);
        Assert.Contains(d2Drv1.Stops, s => s.KindergartenId == kg2Id && !s.IsDriverOverride);
        Assert.Single(d2Drv2!.Stops, s => s.KindergartenId == kg3Id);

        // 2. Move Kg 1 permanently to Route B via MoveToRoute
        var moveRouteResp = await dispatcher.PostAsJsonAsync(
            $"/api/deliveries/{day1Kg1DeliveryId}/transfer-driver",
            new TransferDeliveryDriverRequest(factory.Driver2Id, "MoveToRoute", TargetRouteId: routeB!.Id));
        moveRouteResp.EnsureSuccessStatusCode();
        var moved = await moveRouteResp.Content.ReadFromJsonAsync<DeliveryAssignmentDto>();
        Assert.Equal(routeB.Id, moved!.RouteId);
        Assert.Equal(factory.Driver2Id, moved.DriverId);
        Assert.False(moved.IsDriverOverride);

        // Both Day 1 AND Day 2 reflect the permanent move of Kg 1 to Route B (Driver 2)
        var d2Drv1After = await driver1.GetFromJsonAsync<DriverDailyScheduleDto>("/api/deliveries/my-day?date=2026-12-05");
        var d2Drv2After = await driver2.GetFromJsonAsync<DriverDailyScheduleDto>("/api/deliveries/my-day?date=2026-12-05");
        Assert.Single(d2Drv1After!.Stops, s => s.KindergartenId == kg2Id);
        Assert.Equal(2, d2Drv2After!.Stops.Count);
        Assert.Contains(d2Drv2After.Stops, s => s.KindergartenId == kg1Id);
        Assert.Contains(d2Drv2After.Stops, s => s.KindergartenId == kg3Id);
    }
}
