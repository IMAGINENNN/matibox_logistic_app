using System.Security.Claims;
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
[Authorize]
public class DeliveriesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly RouteOptimizerService _optimizer;
    private readonly IHubContext<LogisticsHub> _hub;

    public DeliveriesController(
        AppDbContext db,
        RouteOptimizerService optimizer,
        IHubContext<LogisticsHub> hub)
    {
        _db = db;
        _optimizer = optimizer;
        _hub = hub;
    }

    private bool IsAdminOrDispatcher =>
        User.IsInRole("Admin") || User.IsInRole("Dispatcher");

    /// <summary>
    /// Returns ONLY kindergartens scheduled for the selected date (never auto-creates deliveries).
    /// - Admin/Dispatcher: all scheduled deliveries for the date, resolved against routes & daily route assignments.
    /// - Driver: ONLY the intersection of kindergartens in their assigned route for that date AND scheduled for that date.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<List<DeliveryAssignmentDto>>> GetByDate([FromQuery] string? date)
    {
        var targetDate = OsloTime.ParseOrToday(date);
        var currentUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        var items = await LoadAssignmentsForDateAsync(targetDate, IsAdminOrDispatcher ? null : currentUserId);
        return Ok(items);
    }

    /// <summary>
    /// Returns the authenticated driver's daily schedule: assigned route metadata + intersected stops.
    /// </summary>
    [HttpGet("my-day")]
    public async Task<ActionResult<DriverDailyScheduleDto>> GetMyDay(
        [FromQuery] string? date,
        [FromQuery] string? driverId)
    {
        var currentUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        var targetDriverId = IsAdminOrDispatcher && !string.IsNullOrWhiteSpace(driverId)
            ? driverId.Trim()
            : currentUserId;

        if (string.IsNullOrEmpty(targetDriverId))
            return Unauthorized();

        var targetDate = OsloTime.ParseOrToday(date);
        var hasImportedDeliveries = await _db.DeliveryAssignments.AnyAsync(d => d.DeliveryDate == targetDate);

        var routeAssignment = await _db.DailyRouteAssignments
            .Include(a => a.Route)
                .ThenInclude(r => r.Kindergartens)
            .FirstOrDefaultAsync(a => a.DeliveryDate == targetDate && a.DriverId == targetDriverId);

        var stops = routeAssignment == null
            ? new List<DeliveryAssignmentDto>()
            : await LoadAssignmentsForDateAsync(targetDate, targetDriverId);

        return Ok(new DriverDailyScheduleDto(
            DeliveryDate: targetDate.ToString("yyyy-MM-dd"),
            HasImportedDeliveries: hasImportedDeliveries,
            AssignedRouteId: routeAssignment?.RouteId,
            AssignedRouteName: routeAssignment?.Route?.Name,
            RouteKindergartenCount: routeAssignment?.Route?.Kindergartens.Count ?? 0,
            Stops: stops
        ));
    }

    /// <summary>
    /// Summary status for the selected date (whether a delivery list was imported, unassigned counts, last import batch).
    /// </summary>
    [Authorize(Roles = "Admin,Dispatcher")]
    [HttpGet("day-status")]
    public async Task<ActionResult<DayStatusDto>> GetDayStatus([FromQuery] string? date)
    {
        var targetDate = OsloTime.ParseOrToday(date);
        var stops = await LoadAssignmentsForDateAsync(targetDate, driverOnlyFilterId: null);

        var lastImport = await _db.DailyImportBatches
            .Where(b => b.DeliveryDate == targetDate)
            .OrderByDescending(b => b.ImportedAt)
            .FirstOrDefaultAsync();

        var lastImportDto = lastImport == null
            ? null
            : new DailyImportBatchDto(
                lastImport.Id,
                lastImport.DeliveryDate.ToString("yyyy-MM-dd"),
                lastImport.DetectedPdfDate?.ToString("yyyy-MM-dd"),
                lastImport.SourceFileName,
                lastImport.ImportedAt,
                lastImport.TotalRows,
                lastImport.CreatedKindergartensCount,
                lastImport.MatchedKindergartensCount
            );

        return Ok(new DayStatusDto(
            DeliveryDate: targetDate.ToString("yyyy-MM-dd"),
            HasImportedDeliveries: stops.Count > 0 || lastImport != null,
            TotalScheduled: stops.Count,
            NoRouteCount: stops.Count(s => s.AssignmentStatus == "NoRoute"),
            RouteWithoutDriverCount: stops.Count(s => s.AssignmentStatus == "RouteWithoutDriver"),
            AssignedCount: stops.Count(s => s.AssignmentStatus == "Assigned"),
            DeliveredCount: stops.Count(s => s.IsDelivered),
            LastImport: lastImportDto
        ));
    }

    /// <summary>
    /// Legacy individual stop claiming endpoint — disabled to enforce route-based daily assignment rules.
    /// </summary>
    [HttpPost("{id:int}/claim")]
    public IActionResult ClaimStop(int id)
    {
        return BadRequest(new
        {
            message = "Individual stop claiming is disabled. Stops are assigned via reusable routes and daily route assignments."
        });
    }

    /// <summary>
    /// Legacy individual stop unclaiming endpoint — disabled to enforce route-based daily assignment rules.
    /// </summary>
    [HttpPost("{id:int}/unclaim")]
    public IActionResult UnclaimStop(int id)
    {
        return BadRequest(new
        {
            message = "Individual stop unclaiming is disabled. Manage route membership and daily route assignments instead."
        });
    }

    /// <summary>
    /// Legacy individual stop driver assignment endpoint — disabled to enforce route-based daily assignment rules.
    /// </summary>
    [Authorize(Roles = "Admin,Dispatcher")]
    [HttpPost("{id:int}/assign")]
    public IActionResult AssignStop(int id, [FromBody] AssignDriverRequest request)
    {
        return BadRequest(new
        {
            message = "Individual stop driver assignment is disabled. Add the kindergarten to a route and assign that route to a driver for the date."
        });
    }

    /// <summary>
    /// Hybrid Priority (Time Deadline) + Haversine Distance optimization for a driver's assigned route on a date.
    /// </summary>
    [HttpPost("optimize")]
    public async Task<ActionResult<List<DeliveryAssignmentDto>>> OptimizeRoute([FromBody] OptimizeRouteRequest request)
    {
        var currentUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(currentUserId))
            return Unauthorized();

        var targetDriverId = IsAdminOrDispatcher && !string.IsNullOrWhiteSpace(request.DriverId)
            ? request.DriverId.Trim()
            : currentUserId;

        if (!IsAdminOrDispatcher && targetDriverId != currentUserId)
            return Forbid();

        var targetDate = OsloTime.ParseOrToday(request.Date);

        var routeAssignment = await _db.DailyRouteAssignments
            .FirstOrDefaultAsync(a => a.DeliveryDate == targetDate && a.DriverId == targetDriverId);

        if (routeAssignment == null)
            return BadRequest(new { message = "No route is assigned to this driver for the selected date." });

        var stops = await _db.DeliveryAssignments
            .Include(d => d.Kindergarten)
            .Where(d => d.DeliveryDate == targetDate && d.Kindergarten.RouteId == routeAssignment.RouteId)
            .ToListAsync();

        _optimizer.OptimizeDriverStops(stops, request.StartLatitude, request.StartLongitude);
        await _db.SaveChangesAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "RouteOptimized",
            date = targetDate.ToString("yyyy-MM-dd"),
            driverId = targetDriverId,
            routeId = routeAssignment.RouteId
        });

        var items = await LoadAssignmentsForDateAsync(targetDate, IsAdminOrDispatcher ? null : currentUserId);
        return Ok(items);
    }

    /// <summary>
    /// Manual override of SequenceOrder for a driver's assigned route stops on a date.
    /// </summary>
    [HttpPut("reorder")]
    public async Task<ActionResult<List<DeliveryAssignmentDto>>> ReorderRoute([FromBody] ReorderRouteRequest request)
    {
        var currentUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(currentUserId))
            return Unauthorized();

        var targetDriverId = IsAdminOrDispatcher && !string.IsNullOrWhiteSpace(request.DriverId)
            ? request.DriverId.Trim()
            : currentUserId;

        if (!IsAdminOrDispatcher && targetDriverId != currentUserId)
            return Forbid();

        var targetDate = OsloTime.ParseOrToday(request.Date);

        var routeAssignment = await _db.DailyRouteAssignments
            .FirstOrDefaultAsync(a => a.DeliveryDate == targetDate && a.DriverId == targetDriverId);

        if (routeAssignment == null)
            return BadRequest(new { message = "No route is assigned to this driver for the selected date." });

        var driverStops = await _db.DeliveryAssignments
            .Include(d => d.Kindergarten)
            .Where(d => d.DeliveryDate == targetDate && d.Kindergarten.RouteId == routeAssignment.RouteId)
            .ToListAsync();

        var allowedIds = driverStops.Select(s => s.Id).ToHashSet();
        if (!IsAdminOrDispatcher && request.OrderedAssignmentIds.Any(id => !allowedIds.Contains(id)))
        {
            return Forbid();
        }

        int seq = 1;
        var seen = new HashSet<int>();
        foreach (var assignmentId in request.OrderedAssignmentIds)
        {
            var match = driverStops.FirstOrDefault(a => a.Id == assignmentId);
            if (match != null && seen.Add(match.Id))
            {
                match.SequenceOrder = seq++;
            }
        }

        foreach (var remaining in driverStops
            .Where(a => !seen.Contains(a.Id))
            .OrderBy(a => a.SequenceOrder)
            .ThenBy(a => a.DeliveryTime ?? a.Kindergarten.Time))
        {
            remaining.SequenceOrder = seq++;
        }

        await _db.SaveChangesAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "RouteReordered",
            date = targetDate.ToString("yyyy-MM-dd"),
            driverId = targetDriverId,
            routeId = routeAssignment.RouteId
        });

        var items = await LoadAssignmentsForDateAsync(targetDate, IsAdminOrDispatcher ? null : currentUserId);
        return Ok(items);
    }

    /// <summary>
    /// Toggle IsDelivered status and broadcast immediately to Admin, Dispatchers & Drivers via SignalR.
    /// Drivers can only update stops belonging to their assigned route on that delivery date.
    /// </summary>
    [HttpPatch("{id:int}/toggle-delivered")]
    public async Task<ActionResult<DeliveryAssignmentDto>> ToggleDelivered(
        int id,
        [FromBody] ToggleDeliveredRequest request)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(userId))
            return Unauthorized();

        var assignment = await _db.DeliveryAssignments
            .Include(d => d.Kindergarten)
                .ThenInclude(k => k.Route)
            .FirstOrDefaultAsync(d => d.Id == id);

        if (assignment == null)
            return NotFound();

        DailyRouteAssignment? dailyRoute = null;
        if (assignment.Kindergarten.RouteId.HasValue)
        {
            dailyRoute = await _db.DailyRouteAssignments
                .Include(a => a.Driver)
                .FirstOrDefaultAsync(a =>
                    a.DeliveryDate == assignment.DeliveryDate &&
                    a.RouteId == assignment.Kindergarten.RouteId.Value);
        }

        var authorizedDriverId = dailyRoute?.DriverId;
        if (!IsAdminOrDispatcher && authorizedDriverId != userId)
        {
            return Forbid();
        }

        assignment.IsDelivered = request.IsDelivered;
        assignment.DeliveredAt = request.IsDelivered ? DateTime.UtcNow : null;

        await _db.SaveChangesAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "DeliveryStatusToggled",
            date = assignment.DeliveryDate.ToString("yyyy-MM-dd"),
            assignmentId = id,
            isDelivered = assignment.IsDelivered,
            driverId = authorizedDriverId,
            routeId = assignment.Kindergarten.RouteId
        });

        return Ok(MapDto(assignment, dailyRoute));
    }

    /// <summary>
    /// Resets daily driver route assignments, stop ordering, and delivered checkmarks for the specified date.
    /// Does NOT delete scheduled deliveries or auto-create missing ones.
    /// </summary>
    [Authorize(Roles = "Admin,Dispatcher")]
    [HttpPost("reset")]
    public async Task<ActionResult<List<DeliveryAssignmentDto>>> ResetDateAssignments([FromQuery] string? date)
    {
        var targetDate = OsloTime.ParseOrToday(date);

        var routeAssignments = await _db.DailyRouteAssignments
            .Where(a => a.DeliveryDate == targetDate)
            .ToListAsync();
        if (routeAssignments.Count > 0)
        {
            _db.DailyRouteAssignments.RemoveRange(routeAssignments);
        }

        var deliveries = await _db.DeliveryAssignments
            .Where(d => d.DeliveryDate == targetDate)
            .ToListAsync();

        foreach (var d in deliveries)
        {
            d.SequenceOrder = 0;
            d.IsDelivered = false;
            d.DeliveredAt = null;
        }

        await _db.SaveChangesAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "AssignmentsReset",
            date = targetDate.ToString("yyyy-MM-dd")
        });

        var items = await LoadAssignmentsForDateAsync(targetDate, driverOnlyFilterId: null);
        return Ok(items);
    }

    private async Task<List<DeliveryAssignmentDto>> LoadAssignmentsForDateAsync(
        DateOnly date,
        string? driverOnlyFilterId)
    {
        var dailyRouteMap = await _db.DailyRouteAssignments
            .Include(a => a.Driver)
            .Where(a => a.DeliveryDate == date)
            .ToDictionaryAsync(a => a.RouteId);

        IQueryable<DeliveryAssignment> query = _db.DeliveryAssignments
            .Include(d => d.Kindergarten)
                .ThenInclude(k => k.Route)
            .Where(d => d.DeliveryDate == date);

        if (!string.IsNullOrEmpty(driverOnlyFilterId))
        {
            var driverRouteAssignment = dailyRouteMap.Values
                .FirstOrDefault(a => a.DriverId == driverOnlyFilterId);

            if (driverRouteAssignment == null)
            {
                return new List<DeliveryAssignmentDto>();
            }

            var assignedRouteId = driverRouteAssignment.RouteId;
            query = query.Where(d => d.Kindergarten.RouteId == assignedRouteId);
        }

        var items = await query.ToListAsync();

        return items
            .Select(d =>
            {
                DailyRouteAssignment? routeAssignment = null;
                if (d.Kindergarten.RouteId.HasValue)
                {
                    dailyRouteMap.TryGetValue(d.Kindergarten.RouteId.Value, out routeAssignment);
                }
                return MapDto(d, routeAssignment);
            })
            .OrderBy(dto => dto.AssignmentStatus switch
            {
                "NoRoute" => 0,
                "RouteWithoutDriver" => 1,
                _ => 2
            })
            .ThenBy(dto => dto.DriverName ?? string.Empty)
            .ThenBy(dto => dto.RouteName ?? string.Empty)
            .ThenBy(dto => dto.SequenceOrder == 0 ? int.MaxValue : dto.SequenceOrder)
            .ThenBy(dto => dto.DeliveryTime)
            .ThenBy(dto => dto.Kindergarten.Name)
            .ToList();
    }

    private static DeliveryAssignmentDto MapDto(DeliveryAssignment d, DailyRouteAssignment? routeAssignment)
    {
        var kg = d.Kindergarten;
        var effectiveTime = !string.IsNullOrWhiteSpace(d.DeliveryTime) ? d.DeliveryTime! : kg.Time;
        var effectiveTotal = d.Total ?? kg.Total;

        var status = !kg.RouteId.HasValue
            ? "NoRoute"
            : routeAssignment == null
                ? "RouteWithoutDriver"
                : "Assigned";

        return new DeliveryAssignmentDto(
            Id: d.Id,
            KindergartenId: d.KindergartenId,
            Kindergarten: KindergartensController.ToDto(kg),
            RouteId: kg.RouteId,
            RouteName: kg.Route?.Name,
            DriverId: routeAssignment?.DriverId,
            DriverName: routeAssignment?.Driver?.Name,
            DriverCar: routeAssignment?.Driver?.Car,
            DriverColor: routeAssignment?.Driver != null ? (routeAssignment.Driver.Color ?? "#276EF1") : null,
            DeliveryDate: d.DeliveryDate.ToString("yyyy-MM-dd"),
            DeliveryTime: effectiveTime,
            Total: effectiveTotal,
            SequenceOrder: d.SequenceOrder,
            IsDelivered: d.IsDelivered,
            DeliveredAt: d.DeliveredAt,
            AssignmentStatus: status
        );
    }
}
