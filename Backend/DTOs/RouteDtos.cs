namespace Backend.DTOs;

public record RouteKindergartenDto(
    int Id,
    string Name,
    string Address,
    string Contact,
    string Time,
    int Total,
    double? Latitude,
    double? Longitude,
    bool HasCoordinates,
    bool IsIncomplete,
    bool IsScheduledForDate,
    string? ScheduledTime,
    int? ScheduledTotal,
    bool IsDelivered,
    string? OverrideDriverId = null,
    string? OverrideDriverName = null
);

public record DeliveryRouteDto(
    int Id,
    string Name,
    int KindergartenCount,
    int ScheduledCount,
    int DeliveredCount,
    string? AssignedDriverId,
    string? AssignedDriverName,
    string? AssignedDriverCar,
    string? AssignedDriverColor,
    List<RouteKindergartenDto> Kindergartens
);

public record CreateRouteRequest(string Name);

public record RenameRouteRequest(string Name);

public record AddKindergartenToRouteRequest(
    int KindergartenId,
    bool ConfirmMove = false,
    int? ExpectedCurrentRouteId = null
);

public record RouteMoveConflictResponse(
    bool RequiresMoveConfirmation,
    int KindergartenId,
    string KindergartenName,
    int? CurrentRouteId,
    string? CurrentRouteName,
    int TargetRouteId,
    string TargetRouteName,
    string Message,
    bool ConcurrentChange = false
);

public record DailyRouteAssignmentDto(
    int Id,
    string DeliveryDate,
    int RouteId,
    string RouteName,
    string DriverId,
    string DriverName,
    string? DriverCar,
    string DriverColor,
    int RouteKindergartenCount,
    int ScheduledStopCount,
    int DeliveredCount
);

public record AssignRouteDriverRequest(
    string DeliveryDate,
    int RouteId,
    string? DriverId
);

public record RouteAssignmentConflictResponse(
    string ConflictType,
    string Message,
    int? DriverExistingRouteId,
    string? DriverExistingRouteName,
    string? RouteExistingDriverId,
    string? RouteExistingDriverName
);
