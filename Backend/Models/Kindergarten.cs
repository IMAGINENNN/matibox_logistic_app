using System.ComponentModel.DataAnnotations;

namespace Backend.Models;

public class Kindergarten
{
    public int Id { get; set; }

    [Required]
    [MaxLength(200)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(350)]
    public string Address { get; set; } = string.Empty;

    [MaxLength(100)]
    public string Contact { get; set; } = string.Empty;

    /// <summary>
    /// Default delivery deadline time in "HH:mm" format (e.g., "08:30"), empty if unknown.
    /// </summary>
    [MaxLength(10)]
    public string Time { get; set; } = string.Empty;

    /// <summary>
    /// Default/reference number of meals/crates.
    /// </summary>
    public int Total { get; set; }

    /// <summary>
    /// Optional geographic coordinates; null when not yet geocoded (never invented on import).
    /// </summary>
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }

    [MaxLength(500)]
    public string GoogleMapsUrl { get; set; } = string.Empty;

    /// <summary>
    /// Optional reusable route membership (0 or 1 route per kindergarten globally).
    /// </summary>
    public int? RouteId { get; set; }
    public DeliveryRoute? Route { get; set; }

    public ICollection<DeliveryAssignment> DeliveryAssignments { get; set; } = new List<DeliveryAssignment>();
}
