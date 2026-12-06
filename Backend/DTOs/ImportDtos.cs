namespace Backend.DTOs;

public record ParsedPdfRowDto(
    int RowIndex,
    string Name,
    string Address,
    string Contact,
    string RawTime,
    string? NormalizedTime,
    int? Total,
    int PageNumber
);

public record CandidateMatchDto(
    int KindergartenId,
    string Name,
    string Address,
    string? RouteName,
    string Reason
);

public record ImportPreviewRowDto(
    int RowIndex,
    string Status, // "Matched" | "New" | "Ambiguous" | "Invalid" | "Duplicate"
    string Name,
    string Address,
    string Contact,
    string RawTime,
    string? NormalizedTime,
    int? Total,
    int PageNumber,
    int? MatchedKindergartenId,
    string? MatchedKindergartenName,
    int? RouteId,
    string? RouteName,
    string? AssignedDriverName,
    List<string> Issues,
    List<CandidateMatchDto> Candidates
);

public record RevisionDiffItemDto(
    int DeliveryAssignmentId,
    int KindergartenId,
    string KindergartenName,
    string? RouteName,
    bool IsDelivered,
    string? DeliveryTime,
    int Total
);

public record RevisionDiffDto(
    bool HasExistingDeliveries,
    List<string> AddedNames,
    List<RevisionDiffItemDto> Retained,
    List<RevisionDiffItemDto> RemovedPending,
    List<RevisionDiffItemDto> ProtectedCompletedRemovals
);

public record RouteImportWarningDto(
    string WarningType, // "KindergartenNoRoute" | "RouteNoDriver"
    string Message,
    int? KindergartenId,
    string? KindergartenName,
    int? RouteId,
    string? RouteName
);

public record PdfImportPreviewResponse(
    bool Success,
    string? ErrorMessage,
    string SourceFileName,
    string? KitchenHeading,
    string? DetectedDate,
    string SelectedDate,
    bool HasDateMismatch,
    int TotalParsedRows,
    int? ReportedTotaltSum,
    int ParsedTotaltSum,
    List<string> Warnings,
    List<ImportPreviewRowDto> Matched,
    List<ImportPreviewRowDto> NewKindergartens,
    List<ImportPreviewRowDto> AmbiguousOrInvalid,
    List<ImportPreviewRowDto> Duplicates,
    List<RouteImportWarningDto> RouteWarnings,
    RevisionDiffDto RevisionDiff
);

public record RowResolutionRequest(
    int RowIndex,
    string Action, // "MatchExisting" | "CreateNew" | "Skip"
    int? TargetKindergartenId = null,
    string? CorrectedName = null,
    string? CorrectedAddress = null,
    string? CorrectedTime = null,
    int? CorrectedTotal = null
);

public record PdfImportCommitResponse(
    bool Success,
    string DeliveryDate,
    int ImportedCount,
    int MatchedCount,
    int CreatedKindergartensCount,
    int AddedDeliveriesCount,
    int RetainedDeliveriesCount,
    int RemovedPendingCount,
    int ProtectedCompletedCount,
    List<string> Warnings
);
