namespace Backend.DTOs;

public record KindergartenDto(
    int Id,
    string Name,
    string Address,
    string Contact,
    string Time,
    int Total,
    double? Latitude,
    double? Longitude,
    string GoogleMapsUrl,
    int? RouteId = null,
    string? RouteName = null,
    bool HasCoordinates = false,
    bool IsIncomplete = false
);

public record SaveKindergartenRequest(
    string Name,
    string Address,
    string Contact,
    string Time,
    int Total,
    double? Latitude,
    double? Longitude,
    string? GoogleMapsUrl
);
