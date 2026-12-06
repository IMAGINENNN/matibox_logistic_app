using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Backend.Data;

/// <summary>
/// Design-time factory for EF Core CLI tooling so generating migrations never runs
/// application startup seeding or connects to a shared/production database.
/// </summary>
public class AppDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
        optionsBuilder.UseNpgsql("Host=localhost;Port=5432;Database=matibox_design;Username=postgres;Password=postgres");
        return new AppDbContext(optionsBuilder.Options);
    }
}
