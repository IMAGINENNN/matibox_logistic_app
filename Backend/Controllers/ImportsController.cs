using System.Security.Claims;
using System.Text.Json;
using Backend.DTOs;
using Backend.Hubs;
using Backend.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;

namespace Backend.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Admin,Dispatcher")]
public class ImportsController : ControllerBase
{
    private const long MaxPdfBytes = 25 * 1024 * 1024; // 25 MB

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly DeliveryImportService _importService;
    private readonly IHubContext<LogisticsHub> _hub;

    public ImportsController(DeliveryImportService importService, IHubContext<LogisticsHub> hub)
    {
        _importService = importService;
        _hub = hub;
    }

    [HttpPost("pdf/preview")]
    [RequestSizeLimit(MaxPdfBytes)]
    public async Task<ActionResult<PdfImportPreviewResponse>> PreviewPdf(
        [FromForm] IFormFile? file,
        [FromForm] string? selectedDate,
        [FromForm] string? targetDate)
    {
        var validationError = ValidateUploadedFile(file);
        if (validationError != null)
        {
            return BadRequest(new { message = validationError });
        }

        var planningDate = OsloTime.ParseOrToday(selectedDate);
        DateOnly? overrideDate = null;
        if (!string.IsNullOrWhiteSpace(targetDate) && DateOnly.TryParse(targetDate, out var parsedOverride))
        {
            overrideDate = parsedOverride;
        }

        await using var stream = file!.OpenReadStream();
        var preview = await _importService.PreviewAsync(stream, file.FileName, planningDate, overrideDate);

        if (!preview.Success)
        {
            return BadRequest(preview);
        }

        return Ok(preview);
    }

    [HttpPost("pdf/commit")]
    [RequestSizeLimit(MaxPdfBytes)]
    public async Task<ActionResult<PdfImportCommitResponse>> CommitPdf(
        [FromForm] IFormFile? file,
        [FromForm] string? targetDate,
        [FromForm] bool confirmDateMismatch = false,
        [FromForm] bool applyRemovals = false,
        [FromForm] bool allowRemoveCompleted = false,
        [FromForm] string? resolutionsJson = null)
    {
        var validationError = ValidateUploadedFile(file);
        if (validationError != null)
        {
            return BadRequest(new { message = validationError });
        }

        if (string.IsNullOrWhiteSpace(targetDate) || !DateOnly.TryParse(targetDate, out var parsedTargetDate))
        {
            return BadRequest(new { message = "A valid targetDate (YYYY-MM-DD) is required." });
        }

        List<RowResolutionRequest>? resolutions = null;
        if (!string.IsNullOrWhiteSpace(resolutionsJson))
        {
            try
            {
                resolutions = JsonSerializer.Deserialize<List<RowResolutionRequest>>(resolutionsJson, JsonOptions);
            }
            catch (JsonException)
            {
                return BadRequest(new { message = "Invalid resolutionsJson payload." });
            }
        }

        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        await using var stream = file!.OpenReadStream();

        var (success, statusCode, errorMessage, result) = await _importService.CommitAsync(
            stream,
            file.FileName,
            parsedTargetDate,
            confirmDateMismatch,
            applyRemovals,
            allowRemoveCompleted,
            resolutions,
            userId
        );

        if (!success || result == null)
        {
            return StatusCode(statusCode, new { message = errorMessage ?? "Failed to import delivery PDF." });
        }

        await _hub.Clients.All.SendAsync("LogisticsChanged", new
        {
            type = "DeliveryListImported",
            date = result.DeliveryDate,
            importedCount = result.ImportedCount,
            createdKindergartensCount = result.CreatedKindergartensCount
        });

        return Ok(result);
    }

    private static string? ValidateUploadedFile(IFormFile? file)
    {
        if (file == null || file.Length == 0)
            return "Please upload a non-empty PDF file.";

        if (file.Length > MaxPdfBytes)
            return "PDF file exceeds the 25 MB upload limit.";

        var isPdfName = file.FileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase);
        var isPdfMime = string.Equals(file.ContentType, "application/pdf", StringComparison.OrdinalIgnoreCase)
                        || string.Equals(file.ContentType, "application/octet-stream", StringComparison.OrdinalIgnoreCase);

        if (!isPdfName && !isPdfMime)
            return "Uploaded file must be a PDF document.";

        return null;
    }
}
