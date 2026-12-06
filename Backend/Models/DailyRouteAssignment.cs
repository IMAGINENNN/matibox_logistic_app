using System.ComponentModel.DataAnnotations;

namespace Backend.Models;

/// <summary>
/// Dated assignment of a reusable route to a driver.
/// Enforces at most one driver per route per date AND at most one route per driver per date.
/// </summary>
public class DailyRouteAssignment
{
    public int Id { get; set; }

    public DateOnly DeliveryDate { get; set; }

    public int RouteId { get; set; }
    public DeliveryRoute Route { get; set; } = null!;

    [Required]
    public string DriverId { get; set; } = string.Empty;
    public ApplicationUser Driver { get; set; } = null!;

    public DateTime AssignedAt { get; set; } = DateTime.UtcNow;
}
