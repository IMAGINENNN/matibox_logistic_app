using Backend.Data;
using Backend.DTOs;
using Backend.Hubs;
using Backend.Models;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Backend.Controllers;

[ApiController]
[Route("api/route-assignments")]
[Authorize(Roles = "Admin,Dispatcher")]
public class RouteAssignmentsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly IHubContext<LogisticsHub> _hub;

    public RouteAssignmentsController(
        AppDbContext db,
        UserManager<ApplicationUser> userManager,
        IHubContext<LogisticsHub> hub)
    {
        _db = db;
        _userManager = userManager;
        _hub = hub;
    }

    [HttpGet]
    public async Task<ActionResult<List<DailyRouteAssignmentDto>>> GetByDate([FromQuery] string? date)
    {
        var targetDate = OsloTime.ParseOrToday(date);
        return Ok(await LoadForDateAsync(targetDate));
    }

    /// <summary>
    /// Assigns a reusable route to a driver for a specific date, or unassigns if DriverId is null/empty.
    /// Enforces:
    /// - At most one route per driver per date.
    /// - At most one driver per route per date.
    /// Never silently replaces an existing conflicting assignment.
    /// </summary>
    [HttpPut]
    public async Task<ActionResult<DailyRouteAssignmentDto?>> Assign([FromBody] AssignRouteDriverRequest request)
    {
        if (!DateOnly.TryParse(request.DeliveryDate, out var targetDate))
            return BadRequest(new { message = "A valid delivery date (YYYY-MM-DD) is required." });

        var route = await _db.DeliveryRoutes
            .Include(r => r.Kindergartens)
            .FirstOrDefaultAsync(r => r.Id == request.RouteId);

        if (route == null)
            return NotFound(new { message = "Route not found." });

        var existingForRoute = await _db.DailyRouteAssignments
            .Include(a => a.Driver)
            .Include(a => a.Route)
            .FirstOrDefaultAsync(a => a.DeliveryDate == targetDate && a.RouteId == request.RouteId);

        // Unassign route for this date
        if (string.IsNullOrWhiteSpace(request.DriverId))
        {
            if (existingForRoute != null)
            {
                _db.DailyRouteAssignments.Remove(existingForRoute);
                await _db.SaveChangesAsync();

                await _hub.Clients.All.SendAsync("LogisticsChanged", new
                {
                    type = "RouteDriverUnassigned",
                    date = targetDate.ToString("yyyy-MM-dd"),
                    routeId = request.RouteId
                });
            }

            return Ok(null);
        }

        var driverId = request.DriverId.Trim();
        var driver = await _userManager.FindByIdAsync(driverId);
        if (driver == null)
            return NotFound(new { message = "Driver not found." });

        if (!await _userManager.IsInRoleAsync(driver, "Driver"))
            return BadRequest(new { message = "Selected user is not a Driver." });

        // Idempotent if already assigned to the exact same driver
        if (existingForRoute != null && existingForRoute.DriverId == driverId)
        {
            return Ok(await BuildSingleDtoAsync(existingForRoute.Id));
        }

        var existingForDriver = await _db.DailyRouteAssignments
            .Include(a => a.Route)
            .Include(a => a.Driver)
            .FirstOrDefaultAsync(a => a.DeliveryDate == targetDate && a.DriverId == driverId);

        var hasRouteConflict = existingForRoute != null && existingForRoute.DriverId != driverId;
        var hasDriverConflict = existingForDriver != null && existingForDriver.RouteId != request.RouteId;

        if (hasRouteConflict || hasDriverConflict)
        {
            var conflictType = (hasRouteConflict, hasDriverConflict) switch
            {
                (true, true) => "Both",
                (true, false) => "RouteAlreadyAssigned",
                _ => "DriverAlreadyAssigned"
            };

            var parts = new List<string>();
            if (hasRouteConflict)
            {
                parts.Add($"Route '{route.Name}' is already assigned to driver '{existingForRoute!.Driver.Name}' on {targetDate:yyyy-MM-dd}.");
            }
            if (hasDriverConflict)
            {
                parts.Add($"Driver '{driver.Name}' is already assigned to route '{existingForDriver!.Route.Name}' on {targetDate:yyyy-MM-dd}.");
            }
            parts.Add("Unassign the existing assignment first before reassigning.");

            return Conflict(new RouteAssignmentConflictResponse(
                ConflictType: conflictType,
                Message: string.Join(" ", parts),
                DriverExistingRouteId: existingForDriver?.RouteId,
                DriverExistingRouteName: existingForDriver?.Route?.Name,
                RouteExistingDriverId: existingForRoute?.DriverId,
                RouteExistingDriverName: existingForRoute?.Driver?.Name
            ));
        }

        var assignment = new DailyRouteAssignment
        {
            DeliveryDate = targetDate,
            RouteId = request.RouteId,
            DriverId = driverId,
            AssignedAt = DateTime.UtcNow
        };

        _db.DailyRouteAssignments.Add(assignment);
        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return Conflict(new RouteAssignmentConflictResponse(
                ConflictType: "ConcurrentConflict",
                Message: $"A conflicting route assignment for {targetDate:yyyy-MM-dd} was created concurrently. Refresh and review current assignments.",
                DriverExistingRouteId: null,
                DriverExistingRouteName: null,
                RouteExistingDriverId: null,
                RouteExistingDriverName: null
            ));
        }

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "RouteDriverAssigned",
            date = targetDate.ToString("yyyy-MM-dd"),
            routeId = request.RouteId,
            driverId
        });

        return Ok(await BuildSingleDtoAsync(assignment.Id));
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> DeleteById(int id)
    {
        var assignment = await _db.DailyRouteAssignments.FindAsync(id);
        if (assignment == null)
            return NotFound();

        var dateStr = assignment.DeliveryDate.ToString("yyyy-MM-dd");
        var routeId = assignment.RouteId;
        _db.DailyRouteAssignments.Remove(assignment);
        await _db.SaveChangesAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "RouteDriverUnassigned",
            date = dateStr,
            routeId
        });

        return NoContent();
    }

    [HttpDelete]
    public async Task<IActionResult> DeleteByDateAndRoute([FromQuery] string date, [FromQuery] int routeId)
    {
        if (!DateOnly.TryParse(date, out var targetDate))
            return BadRequest(new { message = "A valid date (YYYY-MM-DD) is required." });

        var assignment = await _db.DailyRouteAssignments
            .FirstOrDefaultAsync(a => a.DeliveryDate == targetDate && a.RouteId == routeId);

        if (assignment == null)
            return NoContent();

        _db.DailyRouteAssignments.Remove(assignment);
        await _db.SaveChangesAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "RouteDriverUnassigned",
            date = targetDate.ToString("yyyy-MM-dd"),
            routeId
        });

        return NoContent();
    }

    private async Task<List<DailyRouteAssignmentDto>> LoadForDateAsync(DateOnly targetDate)
    {
        var assignments = await _db.DailyRouteAssignments
            .Include(a => a.Route)
                .ThenInclude(r => r.Kindergartens)
            .Include(a => a.Driver)
            .Where(a => a.DeliveryDate == targetDate)
            .OrderBy(a => a.Route.Name)
            .ToListAsync();

        var deliveries = await _db.DeliveryAssignments
            .Where(d => d.DeliveryDate == targetDate)
            .ToDictionaryAsync(d => d.KindergartenId);

        return assignments.Select(a => MapDto(a, deliveries)).ToList();
    }

    private async Task<DailyRouteAssignmentDto> BuildSingleDtoAsync(int id)
    {
        var a = await _db.DailyRouteAssignments
            .Include(x => x.Route)
                .ThenInclude(r => r.Kindergartens)
            .Include(x => x.Driver)
            .FirstAsync(x => x.Id == id);

        var kgIds = a.Route.Kindergartens.Select(k => k.Id).ToList();
        var deliveries = await _db.DeliveryAssignments
            .Where(d => d.DeliveryDate == a.DeliveryDate && kgIds.Contains(d.KindergartenId))
            .ToDictionaryAsync(d => d.KindergartenId);

        return MapDto(a, deliveries);
    }

    private static DailyRouteAssignmentDto MapDto(
        DailyRouteAssignment a,
        Dictionary<int, DeliveryAssignment> deliveries)
    {
        var scheduledStops = a.Route.Kindergartens
            .Where(k => deliveries.ContainsKey(k.Id))
            .Select(k => deliveries[k.Id])
            .ToList();

        return new DailyRouteAssignmentDto(
            a.Id,
            a.DeliveryDate.ToString("yyyy-MM-dd"),
            a.RouteId,
            a.Route.Name,
            a.DriverId,
            a.Driver.Name,
            a.Driver.Car,
            a.Driver.Color ?? "#276EF1",
            a.Route.Kindergartens.Count,
            scheduledStops.Count,
            scheduledStops.Count(s => s.IsDelivered)
        );
    }
}
