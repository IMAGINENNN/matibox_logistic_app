using System.Globalization;
using Backend.Data;
using Backend.DTOs;
using Backend.Hubs;
using Backend.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace Backend.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Admin,Dispatcher")]
public class KindergartensController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IHubContext<LogisticsHub> _hub;

    public KindergartensController(AppDbContext db, IHubContext<LogisticsHub> hub)
    {
        _db = db;
        _hub = hub;
    }

    [HttpGet]
    public async Task<ActionResult<List<KindergartenDto>>> GetAll()
    {
        var list = await _db.Kindergartens
            .Include(k => k.Route)
            .OrderBy(k => k.Name)
            .ToListAsync();

        return Ok(list.Select(ToDto).ToList());
    }

    [Authorize(Roles = "Admin,Dispatcher")]
    [HttpPost]
    public async Task<ActionResult<KindergartenDto>> Create([FromBody] SaveKindergartenRequest request)
    {
        var name = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { message = "Kindergarten name is required." });
        }

        var mapsUrl = string.IsNullOrWhiteSpace(request.GoogleMapsUrl)
            ? BuildGoogleMapsUrl(request.Latitude, request.Longitude, request.Address)
            : request.GoogleMapsUrl.Trim();

        var kindergarten = new Kindergarten
        {
            Name = name,
            Address = (request.Address ?? string.Empty).Trim(),
            Contact = (request.Contact ?? string.Empty).Trim(),
            Time = (request.Time ?? string.Empty).Trim(),
            Total = request.Total,
            Latitude = request.Latitude,
            Longitude = request.Longitude,
            GoogleMapsUrl = mapsUrl,
            RouteId = null
        };

        _db.Kindergartens.Add(kindergarten);
        await _db.SaveChangesAsync();

        // Creating a kindergarten only adds it to the permanent directory.
        // Daily deliveries are scheduled explicitly via PDF import.
        await _hub.Clients.All.SendAsync("LogisticsChanged", new { type = "KindergartenCreated", id = kindergarten.Id });

        return CreatedAtAction(nameof(GetAll), new { id = kindergarten.Id }, ToDto(kindergarten));
    }

    [Authorize(Roles = "Admin,Dispatcher")]
    [HttpPut("{id:int}")]
    public async Task<ActionResult<KindergartenDto>> Update(int id, [FromBody] SaveKindergartenRequest request)
    {
        var kindergarten = await _db.Kindergartens
            .Include(k => k.Route)
            .FirstOrDefaultAsync(k => k.Id == id);
        if (kindergarten == null)
            return NotFound();

        var name = request.Name.Trim();
        if (string.IsNullOrWhiteSpace(name))
        {
            return BadRequest(new { message = "Kindergarten name is required." });
        }

        kindergarten.Name = name;
        kindergarten.Address = (request.Address ?? string.Empty).Trim();
        kindergarten.Contact = (request.Contact ?? string.Empty).Trim();
        kindergarten.Time = (request.Time ?? string.Empty).Trim();
        kindergarten.Total = request.Total;
        kindergarten.Latitude = request.Latitude;
        kindergarten.Longitude = request.Longitude;
        kindergarten.GoogleMapsUrl = string.IsNullOrWhiteSpace(request.GoogleMapsUrl)
            ? BuildGoogleMapsUrl(request.Latitude, request.Longitude, kindergarten.Address)
            : request.GoogleMapsUrl.Trim();

        await _db.SaveChangesAsync();
        await _hub.Clients.All.SendAsync("LogisticsChanged", new { type = "KindergartenUpdated", id = kindergarten.Id });

        return Ok(ToDto(kindergarten));
    }

    [Authorize(Roles = "Admin,Dispatcher")]
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var kindergarten = await _db.Kindergartens.FindAsync(id);
        if (kindergarten == null)
            return NotFound();

        _db.Kindergartens.Remove(kindergarten);
        await _db.SaveChangesAsync();
        await _hub.Clients.All.SendAsync("LogisticsChanged", new { type = "KindergartenDeleted", id });

        return NoContent();
    }

    private static string BuildGoogleMapsUrl(double? lat, double? lng, string? address)
    {
        if (lat.HasValue && lng.HasValue)
        {
            var latStr = lat.Value.ToString(CultureInfo.InvariantCulture);
            var lngStr = lng.Value.ToString(CultureInfo.InvariantCulture);
            return $"https://www.google.com/maps/dir/?api=1&destination={latStr},{lngStr}";
        }

        if (!string.IsNullOrWhiteSpace(address))
        {
            return $"https://www.google.com/maps/search/?api=1&query={Uri.EscapeDataString(address.Trim())}";
        }

        return string.Empty;
    }

    public static KindergartenDto ToDto(Kindergarten k)
    {
        var hasCoordinates = k.Latitude.HasValue && k.Longitude.HasValue;
        var isIncomplete = string.IsNullOrWhiteSpace(k.Address) || string.IsNullOrWhiteSpace(k.Time);
        return new KindergartenDto(
            k.Id,
            k.Name,
            k.Address,
            k.Contact,
            k.Time,
            k.Total,
            k.Latitude,
            k.Longitude,
            k.GoogleMapsUrl,
            k.RouteId,
            k.Route?.Name,
            hasCoordinates,
            isIncomplete
        );
    }
}
