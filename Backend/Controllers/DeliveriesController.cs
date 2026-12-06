using System.Security.Claims;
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
[Route("api/[controller]")]
[Authorize]
public class DeliveriesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly RouteOptimizerService _optimizer;
    private readonly IHubContext<LogisticsHub> _hub;

    public DeliveriesController(
        AppDbContext db,
        UserManager<ApplicationUser> userManager,
        RouteOptimizerService optimizer,
        IHubContext<LogisticsHub> hub)
    {
        _db = db;
        _userManager = userManager;
        _optimizer = optimizer;
        _hub = hub;
    }

    private bool IsAdminOrDispatcher =>
        User.IsInRole("Admin") || User.IsInRole("Dispatcher");

    /// <summary>
    /// Returns ONLY kindergartens scheduled for the selected date (never auto-creates deliveries).
    /// - Admin/Dispatcher: all scheduled deliveries for the date, resolved against OverrideDriverId or routes & daily route assignments.
    /// - Driver: ONLY stops whose effective driver for that date is this driver (guaranteeing no two drivers ever share a kindergarten).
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
    /// Returns the authenticated driver's daily schedule: assigned route metadata + effective stops for the date.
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

        // Includes stops from the driver's assigned route (minus any sent away today) PLUS any stops sent to this driver today!
        var stops = await LoadAssignmentsForDateAsync(targetDate, targetDriverId);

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
    /// Dispatcher action to send a scheduled kindergarten to another driver, either:
    /// - Mode = "DriverOnly": sends this kindergarten to TargetDriverId for THIS DATE ONLY while keeping its permanent RouteId
    ///   (original route driver immediately loses this stop so two drivers never share one kindergarten; next day refreshes back to its route).
    /// - Mode = "MoveToRoute": permanently moves the kindergarten to TargetRouteId (or TargetDriver's route for this date)
    ///   and clears any single-day driver override.
    /// </summary>
    [Authorize(Roles = "Admin,Dispatcher")]
    [HttpPost("{id:int}/transfer-driver")]
    public async Task<ActionResult<DeliveryAssignmentDto>> TransferDeliveryDriver(
        int id,
        [FromBody] TransferDeliveryDriverRequest request)
    {
        var mode = (request.Mode ?? string.Empty).Trim();
        if (!mode.Equals("DriverOnly", StringComparison.OrdinalIgnoreCase) &&
            !mode.Equals("MoveToRoute", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Mode must be 'DriverOnly' or 'MoveToRoute'." });
        }

        await using var tx = await _db.Database.BeginTransactionAsync();

        var delivery = await _db.DeliveryAssignments
            .Include(d => d.Kindergarten)
                .ThenInclude(k => k.Route)
            .Include(d => d.OverrideDriver)
            .FirstOrDefaultAsync(d => d.Id == id);

        if (delivery == null)
            return NotFound(new { message = "Scheduled delivery not found." });

        var targetDate = delivery.DeliveryDate;

        if (mode.Equals("DriverOnly", StringComparison.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(request.TargetDriverId))
            {
                // Revert override back to the route's driver for this date
                delivery.OverrideDriverId = null;
                delivery.OverrideDriver = null;
                delivery.SequenceOrder = 0;
            }
            else
            {
                var driverId = request.TargetDriverId.Trim();
                var driver = await _userManager.FindByIdAsync(driverId);
                if (driver == null)
                    return NotFound(new { message = "Target driver not found." });

                if (!await _userManager.IsInRoleAsync(driver, "Driver"))
                    return BadRequest(new { message = "Selected user is not a Driver." });

                // If sending back to the same driver who already owns the kindergarten's route today, clear override cleanly
                string? routeDriverId = null;
                if (delivery.Kindergarten.RouteId.HasValue)
                {
                    routeDriverId = await _db.DailyRouteAssignments
                        .Where(a => a.DeliveryDate == targetDate && a.RouteId == delivery.Kindergarten.RouteId.Value)
                        .Select(a => a.DriverId)
                        .FirstOrDefaultAsync();
                }

                if (routeDriverId == driverId)
                {
                    delivery.OverrideDriverId = null;
                    delivery.OverrideDriver = null;
                }
                else
                {
                    delivery.OverrideDriverId = driverId;
                    delivery.OverrideDriver = driver;
                }

                delivery.SequenceOrder = 0;
            }

            await _db.SaveChangesAsync();
            await tx.CommitAsync();
        }
        else // MoveToRoute
        {
            int? destRouteId = request.TargetRouteId;

            if (!destRouteId.HasValue && !string.IsNullOrWhiteSpace(request.TargetDriverId))
            {
                var driverId = request.TargetDriverId.Trim();
                destRouteId = await _db.DailyRouteAssignments
                    .Where(a => a.DeliveryDate == targetDate && a.DriverId == driverId)
                    .Select(a => (int?)a.RouteId)
                    .FirstOrDefaultAsync();
            }

            if (!destRouteId.HasValue)
            {
                await tx.RollbackAsync();
                return BadRequest(new
                {
                    message = "The selected driver has no route assigned for this date. Choose a destination route or send to the driver for today only."
                });
            }

            var targetRoute = await _db.DeliveryRoutes.FirstOrDefaultAsync(r => r.Id == destRouteId.Value);
            if (targetRoute == null)
            {
                await tx.RollbackAsync();
                return NotFound(new { message = "Destination route not found." });
            }

            // Permanently move kindergarten to target route and clear single-day override so it follows the new route cleanly
            delivery.Kindergarten.RouteId = targetRoute.Id;
            delivery.Kindergarten.Route = targetRoute;
            delivery.OverrideDriverId = null;
            delivery.OverrideDriver = null;
            delivery.SequenceOrder = 0;
            targetRoute.UpdatedAt = DateTime.UtcNow;

            await _db.SaveChangesAsync();
            await tx.CommitAsync();
        }

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "DeliveryTransferred",
            date = targetDate.ToString("yyyy-MM-dd"),
            assignmentId = delivery.Id,
            kindergartenId = delivery.KindergartenId,
            mode
        });

        DailyRouteAssignment? dailyRoute = null;
        if (delivery.Kindergarten.RouteId.HasValue)
        {
            dailyRoute = await _db.DailyRouteAssignments
                .Include(a => a.Driver)
                .FirstOrDefaultAsync(a =>
                    a.DeliveryDate == targetDate &&
                    a.RouteId == delivery.Kindergarten.RouteId.Value);
        }

        return Ok(MapDto(delivery, dailyRoute));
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
            message = "Individual stop driver assignment is disabled. Use route assignment or /api/deliveries/{id}/transfer-driver with explicit mode choice."
        });
    }

    /// <summary>
    /// Hybrid Priority (Time Deadline) + Haversine Distance optimization for a driver's effective stops on a date.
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

        var stops = await LoadDriverEffectiveStopEntitiesAsync(targetDate, targetDriverId);
        if (stops.Count == 0)
            return BadRequest(new { message = "No stops are assigned to this driver for the selected date." });

        _optimizer.OptimizeDriverStops(stops, request.StartLatitude, request.StartLongitude);
        await _db.SaveChangesAsync();

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "RouteOptimized",
            date = targetDate.ToString("yyyy-MM-dd"),
            driverId = targetDriverId
        });

        var items = await LoadAssignmentsForDateAsync(targetDate, IsAdminOrDispatcher ? null : currentUserId);
        return Ok(items);
    }

    /// <summary>
    /// Manual override of SequenceOrder for a driver's effective stops on a date.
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

        var driverStops = await LoadDriverEffectiveStopEntitiesAsync(targetDate, targetDriverId);
        if (driverStops.Count == 0)
            return BadRequest(new { message = "No stops are assigned to this driver for the selected date." });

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
            driverId = targetDriverId
        });

        var items = await LoadAssignmentsForDateAsync(targetDate, IsAdminOrDispatcher ? null : currentUserId);
        return Ok(items);
    }

    /// <summary>
    /// Toggle IsDelivered status and broadcast immediately to Admin, Dispatchers & Drivers via SignalR.
    /// Drivers can only update stops where they are the single effective driver on that delivery date.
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
            .Include(d => d.OverrideDriver)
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

        var authorizedDriverId = assignment.OverrideDriverId ?? dailyRoute?.DriverId;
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
    /// Resets daily driver route assignments, single-day driver overrides, stop ordering, and delivered checkmarks for the specified date.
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
            d.OverrideDriverId = null;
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

    private async Task<List<DeliveryAssignment>> LoadDriverEffectiveStopEntitiesAsync(DateOnly date, string driverId)
    {
        var assignedRouteId = await _db.DailyRouteAssignments
            .Where(a => a.DeliveryDate == date && a.DriverId == driverId)
            .Select(a => (int?)a.RouteId)
            .FirstOrDefaultAsync();

        return await _db.DeliveryAssignments
            .Include(d => d.Kindergarten)
            .Where(d =>
                d.DeliveryDate == date &&
                (d.OverrideDriverId == driverId ||
                 (d.OverrideDriverId == null && assignedRouteId != null && d.Kindergarten.RouteId == assignedRouteId.Value)))
            .ToListAsync();
    }

    private async Task<List<DeliveryAssignmentDto>> LoadAssignmentsForDateAsync(
        DateOnly date,
        string? driverOnlyFilterId)
    {
        var dailyRouteMap = await _db.DailyRouteAssignments
            .Include(a => a.Driver)
            .Where(a => a.DeliveryDate == date)
            .ToDictionaryAsync(a => a.RouteId);

        var items = await _db.DeliveryAssignments
            .Include(d => d.Kindergarten)
                .ThenInclude(k => k.Route)
            .Include(d => d.OverrideDriver)
            .Where(d => d.DeliveryDate == date)
            .ToListAsync();

        var mapped = items.Select(d =>
        {
            DailyRouteAssignment? routeAssignment = null;
            if (d.Kindergarten.RouteId.HasValue)
            {
                dailyRouteMap.TryGetValue(d.Kindergarten.RouteId.Value, out routeAssignment);
            }
            return MapDto(d, routeAssignment);
        });

        if (!string.IsNullOrEmpty(driverOnlyFilterId))
        {
            // Strict single-driver ownership: a driver ONLY sees stops where they are the effective driver
            mapped = mapped.Where(dto => dto.DriverId == driverOnlyFilterId);
        }

        return mapped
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

        var hasOverride = !string.IsNullOrWhiteSpace(d.OverrideDriverId) && d.OverrideDriver != null;
        var effectiveDriver = hasOverride ? d.OverrideDriver : routeAssignment?.Driver;
        var effectiveDriverId = hasOverride ? d.OverrideDriverId : routeAssignment?.DriverId;

        var status = effectiveDriverId != null
            ? "Assigned"
            : !kg.RouteId.HasValue
                ? "NoRoute"
                : "RouteWithoutDriver";

        return new DeliveryAssignmentDto(
            Id: d.Id,
            KindergartenId: d.KindergartenId,
            Kindergarten: KindergartensController.ToDto(kg),
            RouteId: kg.RouteId,
            RouteName: kg.Route?.Name,
            DriverId: effectiveDriverId,
            DriverName: effectiveDriver?.Name,
            DriverCar: effectiveDriver?.Car,
            DriverColor: effectiveDriver != null ? (effectiveDriver.Color ?? "#276EF1") : null,
            DeliveryDate: d.DeliveryDate.ToString("yyyy-MM-dd"),
            DeliveryTime: effectiveTime,
            Total: effectiveTotal,
            SequenceOrder: d.SequenceOrder,
            IsDelivered: d.IsDelivered,
            DeliveredAt: d.DeliveredAt,
            AssignmentStatus: status,
            IsDriverOverride: hasOverride,
            RouteDriverName: routeAssignment?.Driver?.Name
        );
    }
}
