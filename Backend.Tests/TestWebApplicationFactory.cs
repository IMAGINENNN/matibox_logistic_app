using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Backend.Data;
using Backend.DTOs;
using Backend.Models;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Backend.Tests;

public class TestWebApplicationFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private SqliteConnection _connection = null!;

    public string AdminId { get; private set; } = string.Empty;
    public string DispatcherId { get; private set; } = string.Empty;
    public string Driver1Id { get; private set; } = string.Empty;
    public string Driver2Id { get; private set; } = string.Empty;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Database:AutoMigrateAndSeed", "false");
        builder.UseSetting("Jwt:Key", "TestJwtKey_MatiboxLogistics_SuperSecret_2026!");
        builder.UseSetting("Jwt:Issuer", "MatiboxLogisticsApi");
        builder.UseSetting("Jwt:Audience", "MatiboxLogisticsClient");

        builder.ConfigureServices(services =>
        {
            // Remove existing Npgsql AppDbContext registrations
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<AppDbContext>();

            // Also remove any EF internal options configurations registered for Npgsql
            var efDescriptors = services
                .Where(d => d.ServiceType.FullName?.Contains("DbContextOptionsConfiguration") == true)
                .ToList();
            foreach (var d in efDescriptors)
            {
                services.Remove(d);
            }

            services.AddDbContext<AppDbContext>(options =>
                options.UseSqlite(_connection));
        });
    }

    public async Task InitializeAsync()
    {
        _connection = new SqliteConnection("DataSource=:memory:");
        await _connection.OpenAsync();

        // Trigger host creation
        _ = Services;

        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.EnsureCreatedAsync();

        var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();

        foreach (var role in new[] { "Admin", "Dispatcher", "Driver" })
        {
            if (!await roleManager.RoleExistsAsync(role))
                await roleManager.CreateAsync(new IdentityRole(role));
        }

        AdminId = await SeedUserAsync(userManager, "admin@test.no", "admin", "Test Admin", "Admin", "#276EF1");
        DispatcherId = await SeedUserAsync(userManager, "dispatcher@test.no", "disp123", "Test Dispatcher", "Dispatcher", "#06B6D4");
        Driver1Id = await SeedUserAsync(userManager, "driver1@test.no", "drv123", "Ola Sjåfør", "Driver", "#276EF1");
        Driver2Id = await SeedUserAsync(userManager, "driver2@test.no", "drv123", "Kari Sjåfør", "Driver", "#A855F7");
    }

    public new async Task DisposeAsync()
    {
        await base.DisposeAsync();
        if (_connection != null)
        {
            await _connection.DisposeAsync();
        }
    }

    public async Task<HttpClient> CreateAuthenticatedClientAsync(string email, string password)
    {
        var client = CreateClient();
        var resp = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, password));
        resp.EnsureSuccessStatusCode();
        var auth = await resp.Content.ReadFromJsonAsync<AuthResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth!.Token);
        return client;
    }

    public async Task<string> GetTokenAsync(string email, string password)
    {
        var client = CreateClient();
        var resp = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, password));
        resp.EnsureSuccessStatusCode();
        var auth = await resp.Content.ReadFromJsonAsync<AuthResponse>();
        return auth!.Token;
    }

    private static async Task<string> SeedUserAsync(
        UserManager<ApplicationUser> userManager,
        string email,
        string password,
        string name,
        string role,
        string color)
    {
        var user = new ApplicationUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            Name = name,
            Contact = "+47 900 00 000",
            Color = color
        };
        var res = await userManager.CreateAsync(user, password);
        if (!res.Succeeded)
            throw new InvalidOperationException($"Failed to seed {email}: {string.Join(", ", res.Errors.Select(e => e.Description))}");

        await userManager.AddToRoleAsync(user, role);
        return user.Id;
    }

    /// <summary>
    /// Builds a minimal valid single-page PDF with positioned Helvetica text commands for deterministic tests.
    /// Each entry is (x, y, text).
    /// </summary>
    public static byte[] BuildSyntheticPdf(IEnumerable<(double X, double Y, string Text)> items)
    {
        var contentBuilder = new StringBuilder();
        contentBuilder.AppendLine("BT");
        contentBuilder.AppendLine("/F1 10 Tf");
        foreach (var (x, y, text) in items)
        {
            var escaped = text
                .Replace("\\", "\\\\")
                .Replace("(", "\\(")
                .Replace(")", "\\)");
            contentBuilder.AppendLine(
                $"1 0 0 1 {x.ToString("F1", System.Globalization.CultureInfo.InvariantCulture)} {y.ToString("F1", System.Globalization.CultureInfo.InvariantCulture)} Tm ({escaped}) Tj");
        }
        contentBuilder.AppendLine("ET");

        // WinAnsi / ISO-8859-1 encoding supports Norwegian characters æøåÆØÅ cleanly in Type1 Helvetica!
        var latin1 = Encoding.GetEncoding("ISO-8859-1");
        var contentBytes = latin1.GetBytes(contentBuilder.ToString());

        using var ms = new MemoryStream();
        void WriteAscii(string s)
        {
            var b = Encoding.ASCII.GetBytes(s);
            ms.Write(b, 0, b.Length);
        }

        var offsets = new List<long> { 0 };
        WriteAscii("%PDF-1.4\n");

        offsets.Add(ms.Position);
        WriteAscii("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

        offsets.Add(ms.Position);
        WriteAscii("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

        offsets.Add(ms.Position);
        WriteAscii("3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n");

        offsets.Add(ms.Position);
        WriteAscii("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");

        offsets.Add(ms.Position);
        WriteAscii($"5 0 obj\n<< /Length {contentBytes.Length} >>\nstream\n");
        ms.Write(contentBytes, 0, contentBytes.Length);
        WriteAscii("\nendstream\nendobj\n");

        long xrefPos = ms.Position;
        WriteAscii($"xref\n0 {offsets.Count}\n");
        WriteAscii("0000000000 65535 f \n");
        for (int i = 1; i < offsets.Count; i++)
        {
            WriteAscii($"{offsets[i]:D10} 00000 n \n");
        }

        WriteAscii($"trailer\n<< /Size {offsets.Count} /Root 1 0 R >>\nstartxref\n{xrefPos}\n%%EOF");
        return ms.ToArray();
    }
}
