using System.ComponentModel.DataAnnotations;

namespace Backend.Models;

public class DeliveryRoute
{
    public int Id { get; set; }

    [Required]
    [MaxLength(150)]
    public string Name { get; set; } = string.Empty;

    [Required]
    [MaxLength(150)]
    public string NormalizedName { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<Kindergarten> Kindergartens { get; set; } = new List<Kindergarten>();
    public ICollection<DailyRouteAssignment> DailyAssignments { get; set; } = new List<DailyRouteAssignment>();
}
