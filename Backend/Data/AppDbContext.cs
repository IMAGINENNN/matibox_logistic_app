using Backend.Models;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Backend.Data;

public class AppDbContext : IdentityDbContext<ApplicationUser>
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public DbSet<Kindergarten> Kindergartens => Set<Kindergarten>();
    public DbSet<DeliveryRoute> DeliveryRoutes => Set<DeliveryRoute>();
    public DbSet<DailyRouteAssignment> DailyRouteAssignments => Set<DailyRouteAssignment>();
    public DbSet<DailyImportBatch> DailyImportBatches => Set<DailyImportBatch>();
    public DbSet<DeliveryAssignment> DeliveryAssignments => Set<DeliveryAssignment>();
    public DbSet<Car> Cars => Set<Car>();
    public DbSet<CarAssignment> CarAssignments => Set<CarAssignment>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<DeliveryRoute>(entity =>
        {
            entity.ToTable("DeliveryRoutes");
            entity.HasIndex(r => r.NormalizedName).IsUnique();
        });

        builder.Entity<Kindergarten>(entity =>
        {
            entity.HasOne(k => k.Route)
                .WithMany(r => r.Kindergartens)
                .HasForeignKey(k => k.RouteId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasIndex(k => k.RouteId);
        });

        builder.Entity<DailyRouteAssignment>(entity =>
        {
            entity.ToTable("DailyRouteAssignments");

            // At most one driver per route on any given date
            entity.HasIndex(a => new { a.DeliveryDate, a.RouteId }).IsUnique();

            // At most one route per driver on any given date
            entity.HasIndex(a => new { a.DeliveryDate, a.DriverId }).IsUnique();

            entity.HasOne(a => a.Route)
                .WithMany(r => r.DailyAssignments)
                .HasForeignKey(a => a.RouteId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(a => a.Driver)
                .WithMany(u => u.DailyRouteAssignments)
                .HasForeignKey(a => a.DriverId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<DailyImportBatch>(entity =>
        {
            entity.ToTable("DailyImportBatches");
            entity.HasIndex(b => b.DeliveryDate);

            entity.HasOne(b => b.ImportedByUser)
                .WithMany()
                .HasForeignKey(b => b.ImportedByUserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        builder.Entity<DeliveryAssignment>(entity =>
        {
            entity.HasIndex(d => new { d.KindergartenId, d.DeliveryDate }).IsUnique();
            entity.HasIndex(d => d.DeliveryDate);

            entity.HasOne(d => d.Kindergarten)
                .WithMany(k => k.DeliveryAssignments)
                .HasForeignKey(d => d.KindergartenId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(d => d.Driver)
                .WithMany(u => u.DeliveryAssignments)
                .HasForeignKey(d => d.DriverId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasOne(d => d.OverrideDriver)
                .WithMany()
                .HasForeignKey(d => d.OverrideDriverId)
                .OnDelete(DeleteBehavior.SetNull);

            entity.HasIndex(d => d.OverrideDriverId);
        });

        builder.Entity<Car>(entity =>
        {
            entity.HasOne(c => c.Driver)
                .WithMany(u => u.Cars)
                .HasForeignKey(c => c.DriverId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        builder.Entity<CarAssignment>(entity =>
        {
            entity.ToTable("CarAssignments");

            entity.HasIndex(ca => new { ca.CarId, ca.DriverId }).IsUnique();

            entity.HasOne(ca => ca.Car)
                .WithMany(c => c.CarAssignments)
                .HasForeignKey(ca => ca.CarId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(ca => ca.Driver)
                .WithMany(u => u.CarAssignments)
                .HasForeignKey(ca => ca.DriverId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
