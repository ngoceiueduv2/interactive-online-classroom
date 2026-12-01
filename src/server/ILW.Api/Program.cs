using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using MySqlConnector;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton<ClassroomStore>();
builder.Services.AddSingleton<Rooms>();
builder.Services.AddHostedService(services => services.GetRequiredService<Rooms>());
builder.Services.AddSignalR(options =>
{
    options.MaximumReceiveMessageSize = 72 * 1024;
    options.KeepAliveInterval = TimeSpan.FromSeconds(5);
    options.ClientTimeoutInterval = TimeSpan.FromSeconds(20);
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("provision", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 8, Window = TimeSpan.FromMinutes(1) }));
});

// Built assets are copied into wwwroot by publish or by the local build command.
var app = builder.Build();
app.UseForwardedHeaders(new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedProto });
if (!app.Environment.IsDevelopment()) app.UseHsts();
app.Use(async (context, next) =>
{
    if (!app.Environment.IsDevelopment() && !context.Request.IsHttps && !context.Request.Path.StartsWithSegments("/health"))
    {
        context.Response.StatusCode = StatusCodes.Status400BadRequest;
        return;
    }

    if (context.Request.Path.StartsWithSegments("/hubs/classroom") && context.Request.Headers.TryGetValue("Origin", out var origin) &&
        !string.Equals(origin, $"{context.Request.Scheme}://{context.Request.Host}", StringComparison.OrdinalIgnoreCase))
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return;
    }

    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    context.Response.Headers.XContentTypeOptions = "nosniff";
    context.Response.Headers.XFrameOptions = "DENY";
    await next();
});
app.UseRateLimiter();
app.MapStaticAssets();
app.UseStaticFiles();

if (app.Environment.IsDevelopment() && app.Configuration.GetValue<bool>("Database:Initialize"))
    await app.Services.GetRequiredService<ClassroomStore>().InitializeAsync(app.Lifetime.ApplicationStopping);

app.MapGet("/health/live", () => Results.Ok());
app.MapGet("/health/ready", async (ClassroomStore store, CancellationToken cancellationToken) =>
{
    try { return await store.IsReadyAsync(cancellationToken) ? Results.Ok() : Results.StatusCode(503); }
    catch (MySqlException) { return Results.StatusCode(503); }
});

app.MapPost("/api/v1/workspaces", async (CreateWorkspace? request, HttpContext context, ClassroomStore store,
    IConfiguration configuration, CancellationToken cancellationToken) =>
{
    context.Response.Headers.CacheControl = "no-store";
    var secret = configuration["Classroom:TeacherProvisionSecret"];
    if (string.IsNullOrWhiteSpace(secret) || secret.Length < 24) return Results.StatusCode(503);
    var supplied = context.Request.Headers["X-Classroom-Setup"].ToString();
    if (supplied.Length > 512 || !CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(secret)),
        SHA256.HashData(Encoding.UTF8.GetBytes(supplied)))) return Results.Unauthorized();

    var teacher = request?.TeacherName?.Trim();
    var student = request?.StudentName?.Trim();
    if (teacher is null || student is null || !ValidName(teacher) || !ValidName(student))
        return Results.BadRequest(new { error = "Provide both display names (1–100 characters)." });
    try
    {
        var links = await store.CreateAsync(teacher, student, cancellationToken);
        return Results.Ok(new { links.WorkspaceId, links.StudentId, TeacherPath = $"/room#{links.TeacherToken}", StudentPath = $"/room#{links.StudentToken}" });
    }
    catch (MySqlException) { return Results.StatusCode(503); }
}).RequireRateLimiting("provision");

app.MapHub<ClassroomHub>("/hubs/classroom", options => options.Transports = Microsoft.AspNetCore.Http.Connections.HttpTransportType.WebSockets);
app.MapFallbackToFile("index.html");
await app.RunAsync();

static bool ValidName(string name) => name.Length is >= 1 and <= 100 && !name.Any(char.IsControl);

internal sealed record CreateWorkspace(string? TeacherName, string? StudentName);
