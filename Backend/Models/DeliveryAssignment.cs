using System.ComponentModel.DataAnnotations;

namespace Backend.Models;

public class DeliveryAssignment
{
    public int Id { get; set; }

    public int KindergartenId { get; set; }
    public Kindergarten Kindergarten { get; set; } = null!;

    /// <summary>
    /// Legacy nullable FK to ApplicationUser preserved for historical records.
    /// Active daily driver assignment is resolved through Kindergarten.RouteId + DailyRouteAssignment.
    /// </summary>
    public string? DriverId { get; set; }
    public ApplicationUser? Driver { get; set; }

    public DateOnly DeliveryDate { get; set; }

    /// <summary>
    /// Date-specific delivery deadline time in normalized "HH:mm" format (imported from PDF).
    /// Falls back to Kindergarten.Time for legacy records where DeliveryTime is null.
    /// </summary>
    [MaxLength(10)]
    public string? DeliveryTime { get; set; }

    /// <summary>
    /// Date-specific total quantity ("Tot" column from PDF).
    /// Falls back to Kindergarten.Total for legacy records where Total is null.
    /// </summary>
    public int? Total { get; set; }

    /// <summary>
    /// Sorted by best Time / route order, and adjustable by the driver or admin.
    /// </summary>
    public int SequenceOrder { get; set; }

    public bool IsDelivered { get; set; }

    public DateTime? DeliveredAt { get; set; }
}
