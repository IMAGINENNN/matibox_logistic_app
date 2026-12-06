namespace Backend.Services;

public static class OsloTime
{
    private static readonly TimeZoneInfo OsloZone = ResolveOsloTimeZone();

    private static TimeZoneInfo ResolveOsloTimeZone()
    {
        foreach (var id in new[] { "Europe/Oslo", "W. Europe Standard Time" })
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(id);
            }
            catch (TimeZoneNotFoundException)
            {
            }
            catch (InvalidTimeZoneException)
            {
            }
        }

        return TimeZoneInfo.Utc;
    }

    public static DateOnly Today()
    {
        var osloNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, OsloZone);
        return DateOnly.FromDateTime(osloNow);
    }

    public static DateOnly ParseOrToday(string? dateStr)
    {
        if (!string.IsNullOrWhiteSpace(dateStr) && DateOnly.TryParse(dateStr, out var parsed))
        {
            return parsed;
        }

        return Today();
    }
}
