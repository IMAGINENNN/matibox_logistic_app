using System.ComponentModel.DataAnnotations;

namespace Backend.Models;

public class DailyImportBatch
{
    public int Id { get; set; }

    public DateOnly DeliveryDate { get; set; }

    public DateOnly? DetectedPdfDate { get; set; }

    [MaxLength(255)]
    public string SourceFileName { get; set; } = string.Empty;

    public DateTime ImportedAt { get; set; } = DateTime.UtcNow;

    public string? ImportedByUserId { get; set; }
    public ApplicationUser? ImportedByUser { get; set; }

    public int TotalRows { get; set; }
    public int CreatedKindergartensCount { get; set; }
    public int MatchedKindergartensCount { get; set; }
}
