namespace Backend.DTOs;

public record DeliveryAssignmentDto(
    int Id,
    int KindergartenId,
    KindergartenDto Kindergarten,
    int? RouteId,
    string? RouteName,
    string? DriverId,
    string? DriverName,
    string? DriverCar,
    string? DriverColor,
    string DeliveryDate,
    string DeliveryTime,
    int Total,
    int SequenceOrder,
    bool IsDelivered,
    DateTime? DeliveredAt,
    string AssignmentStatus, // "NoRoute" | "RouteWithoutDriver" | "Assigned"
    bool IsDriverOverride = false,
    string? RouteDriverName = null
);

public record TransferDeliveryDriverRequest(
    string? TargetDriverId,
    string Mode, // "DriverOnly" | "MoveToRoute"
    int? TargetRouteId = null
);

public record DriverDailyScheduleDto(
    string DeliveryDate,
    bool HasImportedDeliveries,
    int? AssignedRouteId,
    string? AssignedRouteName,
    int RouteKindergartenCount,
    List<DeliveryAssignmentDto> Stops
);

public record DailyImportBatchDto(
    int Id,
    string DeliveryDate,
    string? DetectedPdfDate,
    string SourceFileName,
    DateTime ImportedAt,
    int TotalRows,
    int CreatedKindergartensCount,
    int MatchedKindergartensCount
);

public record DayStatusDto(
    string DeliveryDate,
    bool HasImportedDeliveries,
    int TotalScheduled,
    int NoRouteCount,
    int RouteWithoutDriverCount,
    int AssignedCount,
    int DeliveredCount,
    DailyImportBatchDto? LastImport
);

public record AssignDriverRequest(string? DriverId);

public record OptimizeRouteRequest(
    string? DriverId,
    string? Date,
    double? StartLatitude,
    double? StartLongitude
);

public record ReorderRouteRequest(
    string? DriverId,
    string? Date,
    List<int> OrderedAssignmentIds
);

public record ToggleDeliveredRequest(bool IsDelivered);
