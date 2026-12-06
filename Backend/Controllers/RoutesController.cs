using System.Text;
using System.Text.RegularExpressions;
using Backend.Data;
using Backend.DTOs;
using Backend.Hubs;
using Backend.Models;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Backend.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Admin,Dispatcher")]
public class RoutesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IHubContext<LogisticsHub> _hub;

    public RoutesController(AppDbContext db, IHubContext<LogisticsHub> hub)
    {
        _db = db;
        _hub = hub;
    }

    [HttpGet]
    public async Task<ActionResult<List<DeliveryRouteDto>>> GetAll([FromQuery] string? date)
    {
        var targetDate = OsloTime.ParseOrToday(date);

        var routes = await _db.DeliveryRoutes
            .Include(r => r.Kindergartens)
            .OrderBy(r => r.Name)
            .ToListAsync();

        var dailyRouteAssignments = await _db.DailyRouteAssignments
            .Include(a => a.Driver)
            .Where(a => a.DeliveryDate == targetDate)
            .ToDictionaryAsync(a => a.RouteId);

        var dailyDeliveries = await _db.DeliveryAssignments
            .Include(d => d.OverrideDriver)
            .Where(d => d.DeliveryDate == targetDate)
            .ToDictionaryAsync(d => d.KindergartenId);

        var dtos = routes.Select(r => ToDto(r, dailyRouteAssignments, dailyDeliveries)).ToList();
        return Ok(dtos);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<DeliveryRouteDto>> GetById(int id, [FromQuery] string? date)
    {
        var targetDate = OsloTime.ParseOrToday(date);
        var route = await _db.DeliveryRoutes
            .Include(r => r.Kindergartens)
            .FirstOrDefaultAsync(r => r.Id == id);

        if (route == null)
            return NotFound(new { message = "Route not found." });

        var dailyRouteAssignments = await _db.DailyRouteAssignments
            .Include(a => a.Driver)
            .Where(a => a.DeliveryDate == targetDate && a.RouteId == id)
            .ToDictionaryAsync(a => a.RouteId);

        var kgIds = route.Kindergartens.Select(k => k.Id).ToList();
        var dailyDeliveries = await _db.DeliveryAssignments
            .Include(d => d.OverrideDriver)
            .Where(d => d.DeliveryDate == targetDate && kgIds.Contains(d.KindergartenId))
            .ToDictionaryAsync(d => d.KindergartenId);

        return Ok(ToDto(route, dailyRouteAssignments, dailyDeliveries));
    }

    [HttpPost]
    public async Task<ActionResult<DeliveryRouteDto>> Create([FromBody] CreateRouteRequest request)
    {
        var cleaned = CollapseWhitespace(request.Name);
        if (string.IsNullOrWhiteSpace(cleaned))
            return BadRequest(new { message = "Route name is required." });

        var normalized = NormalizeRouteName(cleaned);
        var exists = await _db.DeliveryRoutes.AnyAsync(r => r.NormalizedName == normalized);
        if (exists)
            return Conflict(new { message = $"A route named '{cleaned}' already exists." });

        var now = DateTime.UtcNow;
        var route = new DeliveryRoute
        {
            Name = cleaned,
            NormalizedName = normalized,
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.DeliveryRoutes.Add(route);
        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return Conflict(new { message = $"A route named '{cleaned}' already exists." });
        }

        await _hub.Clients.All.SendAsync("LogisticsChanged", new { type = "RouteCreated", routeId = route.Id });

        return CreatedAtAction(
            nameof(GetById),
            new { id = route.Id },
            ToDto(route, new Dictionary<int, DailyRouteAssignment>(), new Dictionary<int, DeliveryAssignment>())
        );
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<DeliveryRouteDto>> Rename(int id, [FromBody] RenameRouteRequest request, [FromQuery] string? date)
    {
        var cleaned = CollapseWhitespace(request.Name);
        if (string.IsNullOrWhiteSpace(cleaned))
            return BadRequest(new { message = "Route name is required." });

        var route = await _db.DeliveryRoutes
            .Include(r => r.Kindergartens)
            .FirstOrDefaultAsync(r => r.Id == id);

        if (route == null)
            return NotFound(new { message = "Route not found." });

        var normalized = NormalizeRouteName(cleaned);
        var duplicate = await _db.DeliveryRoutes.AnyAsync(r => r.Id != id && r.NormalizedName == normalized);
        if (duplicate)
            return Conflict(new { message = $"A route named '{cleaned}' already exists." });

        route.Name = cleaned;
        route.NormalizedName = normalized;
        route.UpdatedAt = DateTime.UtcNow;

        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return Conflict(new { message = $"A route named '{cleaned}' already exists." });
        }

        await _hub.Clients.All.SendAsync("LogisticsChanged", new { type = "RouteRenamed", routeId = route.Id });

        var targetDate = OsloTime.ParseOrToday(date);
        var dailyRouteAssignments = await _db.DailyRouteAssignments
            .Include(a => a.Driver)
            .Where(a => a.DeliveryDate == targetDate && a.RouteId == id)
            .ToDictionaryAsync(a => a.RouteId);
        var kgIds = route.Kindergartens.Select(k => k.Id).ToList();
        var dailyDeliveries = await _db.DeliveryAssignments
            .Include(d => d.OverrideDriver)
            .Where(d => d.DeliveryDate == targetDate && kgIds.Contains(d.KindergartenId))
            .ToDictionaryAsync(d => d.KindergartenId);

        return Ok(ToDto(route, dailyRouteAssignments, dailyDeliveries));
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var route = await _db.DeliveryRoutes
            .Include(r => r.Kindergartens)
            .FirstOrDefaultAsync(r => r.Id == id);

        if (route == null)
            return NotFound(new { message = "Route not found." });

        foreach (var kg in route.Kindergartens)
        {
            kg.RouteId = null;
        }

        _db.DeliveryRoutes.Remove(route);
        await _db.SaveChangesAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new { type = "RouteDeleted", routeId = id });

        return NoContent();
    }

    /// <summary>
    /// Adds a kindergarten from the permanent directory to this route.
    /// Enforces global 0-or-1 route membership with explicit move confirmation and concurrency recheck.
    /// </summary>
    [HttpPost("{routeId:int}/kindergartens")]
    public async Task<ActionResult<DeliveryRouteDto>> AddKindergarten(
        int routeId,
        [FromBody] AddKindergartenToRouteRequest request,
        [FromQuery] string? date)
    {
        await using var tx = await _db.Database.BeginTransactionAsync();

        var targetRoute = await _db.DeliveryRoutes.FirstOrDefaultAsync(r => r.Id == routeId);
        if (targetRoute == null)
            return NotFound(new { message = "Target route not found." });

        var kg = await _db.Kindergartens
            .Include(k => k.Route)
            .AsNoTracking()
            .FirstOrDefaultAsync(k => k.Id == request.KindergartenId);

        if (kg == null)
            return NotFound(new { message = "Kindergarten not found." });

        if (kg.RouteId == routeId)
        {
            await tx.CommitAsync();
            return await BuildSingleRouteResponseAsync(routeId, date);
        }

        if (kg.RouteId.HasValue)
        {
            var currentRouteId = kg.RouteId.Value;
            var currentRouteName = kg.Route?.Name ?? "another route";

            if (!request.ConfirmMove)
            {
                await tx.RollbackAsync();
                return Conflict(BuildMoveConflict(kg.Id, kg.Name, currentRouteId, currentRouteName, targetRoute.Id, targetRoute.Name, concurrentChange: false));
            }

            if (!request.ExpectedCurrentRouteId.HasValue || request.ExpectedCurrentRouteId.Value != currentRouteId)
            {
                await tx.RollbackAsync();
                return Conflict(BuildMoveConflict(kg.Id, kg.Name, currentRouteId, currentRouteName, targetRoute.Id, targetRoute.Name, concurrentChange: true));
            }

            // Atomic conditional update: only move if RouteId is still ExpectedCurrentRouteId
            var updated = await _db.Kindergartens
                .Where(k => k.Id == kg.Id && k.RouteId == currentRouteId)
                .ExecuteUpdateAsync(s => s.SetProperty(k => k.RouteId, routeId));

            if (updated == 0)
            {
                var fresh = await _db.Kindergartens
                    .Include(k => k.Route)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(k => k.Id == kg.Id);
                await tx.RollbackAsync();
                if (fresh == null)
                    return NotFound(new { message = "Kindergarten no longer exists." });

                return Conflict(BuildMoveConflict(
                    fresh.Id,
                    fresh.Name,
                    fresh.RouteId,
                    fresh.Route?.Name,
                    targetRoute.Id,
                    targetRoute.Name,
                    concurrentChange: true
                ));
            }
        }
        else
        {
            // Kindergarten is currently unassigned.
            // If caller was confirming a move from a specific prior route, another dispatcher removed it concurrently.
            if (request.ConfirmMove && request.ExpectedCurrentRouteId.HasValue)
            {
                await tx.RollbackAsync();
                return Conflict(new RouteMoveConflictResponse(
                    RequiresMoveConfirmation: false,
                    KindergartenId: kg.Id,
                    KindergartenName: kg.Name,
                    CurrentRouteId: null,
                    CurrentRouteName: null,
                    TargetRouteId: targetRoute.Id,
                    TargetRouteName: targetRoute.Name,
                    Message: $"'{kg.Name}' was concurrently removed from its previous route and is now unassigned. Please try adding it again.",
                    ConcurrentChange: true
                ));
            }

            var updated = await _db.Kindergartens
                .Where(k => k.Id == kg.Id && k.RouteId == null)
                .ExecuteUpdateAsync(s => s.SetProperty(k => k.RouteId, routeId));

            if (updated == 0)
            {
                var fresh = await _db.Kindergartens
                    .Include(k => k.Route)
                    .AsNoTracking()
                    .FirstOrDefaultAsync(k => k.Id == kg.Id);
                await tx.RollbackAsync();
                if (fresh == null)
                    return NotFound(new { message = "Kindergarten no longer exists." });

                return Conflict(BuildMoveConflict(
                    fresh.Id,
                    fresh.Name,
                    fresh.RouteId,
                    fresh.Route?.Name,
                    targetRoute.Id,
                    targetRoute.Name,
                    concurrentChange: true
                ));
            }
        }

        await _db.DeliveryRoutes
            .Where(r => r.Id == routeId)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.UpdatedAt, DateTime.UtcNow));

        // If a date was provided, clear any single-day override for that date so the kindergarten follows its newly assigned route cleanly
        if (!string.IsNullOrWhiteSpace(date) && DateOnly.TryParse(date, out var parsedDate))
        {
            await _db.DeliveryAssignments
                .Where(d => d.KindergartenId == kg.Id && d.DeliveryDate == parsedDate && d.OverrideDriverId != null)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(d => d.OverrideDriverId, (string?)null)
                    .SetProperty(d => d.SequenceOrder, 0));
        }

        await tx.CommitAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "RouteMembershipChanged",
            routeId,
            kindergartenId = kg.Id
        });

        return await BuildSingleRouteResponseAsync(routeId, date);
    }

    /// <summary>
    /// Removes a kindergarten from this route, making it unassigned.
    /// </summary>
    [HttpDelete("{routeId:int}/kindergartens/{kindergartenId:int}")]
    public async Task<ActionResult<DeliveryRouteDto>> RemoveKindergarten(
        int routeId,
        int kindergartenId,
        [FromQuery] string? date)
    {
        var routeExists = await _db.DeliveryRoutes.AnyAsync(r => r.Id == routeId);
        if (!routeExists)
            return NotFound(new { message = "Route not found." });

        var kg = await _db.Kindergartens.FirstOrDefaultAsync(k => k.Id == kindergartenId);
        if (kg == null)
            return NotFound(new { message = "Kindergarten not found." });

        if (kg.RouteId == routeId)
        {
            kg.RouteId = null;
            await _db.SaveChangesAsync();

            await _hub.Clients.All.SendAsync("LogisticsChanged", new
            {
                type = "RouteMembershipChanged",
                routeId,
                kindergartenId
            });
        }

        return await BuildSingleRouteResponseAsync(routeId, date);
    }

    private async Task<ActionResult<DeliveryRouteDto>> BuildSingleRouteResponseAsync(int routeId, string? date)
    {
        var targetDate = OsloTime.ParseOrToday(date);
        var route = await _db.DeliveryRoutes
            .Include(r => r.Kindergartens)
            .AsNoTracking()
            .FirstAsync(r => r.Id == routeId);

        var dailyRouteAssignments = await _db.DailyRouteAssignments
            .Include(a => a.Driver)
            .AsNoTracking()
            .Where(a => a.DeliveryDate == targetDate && a.RouteId == routeId)
            .ToDictionaryAsync(a => a.RouteId);

        var kgIds = route.Kindergartens.Select(k => k.Id).ToList();
        var dailyDeliveries = await _db.DeliveryAssignments
            .Include(d => d.OverrideDriver)
            .AsNoTracking()
            .Where(d => d.DeliveryDate == targetDate && kgIds.Contains(d.KindergartenId))
            .ToDictionaryAsync(d => d.KindergartenId);

        return Ok(ToDto(route, dailyRouteAssignments, dailyDeliveries));
    }

    private static RouteMoveConflictResponse BuildMoveConflict(
        int kgId,
        string kgName,
        int? currentRouteId,
        string? currentRouteName,
        int targetRouteId,
        string targetRouteName,
        bool concurrentChange)
    {
        var msg = currentRouteName != null
            ? $"{kgName} is already assigned to route '{currentRouteName}'. Would you like to move it to '{targetRouteName}'?"
            : $"{kgName}'s route membership changed concurrently. Please review and confirm.";

        return new RouteMoveConflictResponse(
            RequiresMoveConfirmation: currentRouteId.HasValue,
            KindergartenId: kgId,
            KindergartenName: kgName,
            CurrentRouteId: currentRouteId,
            CurrentRouteName: currentRouteName,
            TargetRouteId: targetRouteId,
            TargetRouteName: targetRouteName,
            Message: msg,
            ConcurrentChange: concurrentChange
        );
    }

    private static DeliveryRouteDto ToDto(
        DeliveryRoute route,
        Dictionary<int, DailyRouteAssignment> dailyRouteAssignments,
        Dictionary<int, DeliveryAssignment> dailyDeliveries)
    {
        dailyRouteAssignments.TryGetValue(route.Id, out var assignment);

        var kgDtos = route.Kindergartens
            .OrderBy(k => k.Name)
            .Select(k =>
            {
                var scheduled = dailyDeliveries.TryGetValue(k.Id, out var d);
                var hasCoords = k.Latitude.HasValue && k.Longitude.HasValue;
                var isIncomplete = string.IsNullOrWhiteSpace(k.Address) || string.IsNullOrWhiteSpace(k.Time);
                return new RouteKindergartenDto(
                    k.Id,
                    k.Name,
                    k.Address,
                    k.Contact,
                    k.Time,
                    k.Total,
                    k.Latitude,
                    k.Longitude,
                    hasCoords,
                    isIncomplete,
                    scheduled,
                    scheduled ? (d!.DeliveryTime ?? k.Time) : null,
                    scheduled ? (d!.Total ?? k.Total) : null,
                    scheduled && d!.IsDelivered,
                    scheduled ? d!.OverrideDriverId : null,
                    scheduled ? d!.OverrideDriver?.Name : null
                );
            })
            .ToList();

        var scheduledCount = kgDtos.Count(k => k.IsScheduledForDate);
        var deliveredCount = kgDtos.Count(k => k.IsDelivered);

        return new DeliveryRouteDto(
            route.Id,
            route.Name,
            kgDtos.Count,
            scheduledCount,
            deliveredCount,
            assignment?.DriverId,
            assignment?.Driver?.Name,
            assignment?.Driver?.Car,
            assignment?.Driver != null ? (assignment.Driver.Color ?? "#276EF1") : null,
            kgDtos
        );
    }

    private static string CollapseWhitespace(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
            return string.Empty;
        var normalized = value.Normalize(NormalizationForm.FormC).Trim();
        return Regex.Replace(normalized, @"\s+", " ");
    }

    public static string NormalizeRouteName(string name)
        => CollapseWhitespace(name).ToLowerInvariant();
}
