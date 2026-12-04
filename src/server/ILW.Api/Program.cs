using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.StaticFiles;
using MySqlConnector;

if (args is ["migrate-db"] or ["create-admin", _])
    return await Maintenance.RunAsync(args);

var builder = WebApplication.CreateBuilder(args);
if (builder.Configuration["DataProtection:KeysPath"] is { Length: > 0 } keysPath)
{
    var keys = builder.Services.AddDataProtection()
        .SetApplicationName("ILW.English.Mathbook")
        .PersistKeysToFileSystem(new DirectoryInfo(Path.GetFullPath(keysPath, AppContext.BaseDirectory)));
    if (OperatingSystem.IsWindows()) keys.ProtectKeysWithDpapi(protectToLocalMachine: true);
}
builder.Services.AddSingleton<ClassroomStore>();
builder.Services.AddSingleton<ChatStore>();
builder.Services.AddSingleton<LessonStore>();
builder.Services.AddSingleton<LessonContent>();
builder.Services.AddSingleton<LessonCatalog>();
builder.Services.AddSingleton<LessonRubrics>();
builder.Services.AddSingleton<LearningStore>();
builder.Services.AddSingleton<IPasswordHasher<string>, PasswordHasher<string>>();
builder.Services.AddSingleton<AccountStore>();
builder.Services.AddSingleton<Rooms>();
builder.Services.AddHostedService(services => services.GetRequiredService<Rooms>());
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
{
    options.Cookie.Name = "ilw.account";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = AdminEndpoints.AdminIdleTimeout;
    options.SlidingExpiration = true;
    options.Events.OnCheckSlidingExpiration = context =>
    {
        context.ShouldRenew = !AdminEndpoints.WasSignedOut(context.HttpContext, context.Principal) &&
            context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<IAuthorizeData>() is not null;
        return Task.CompletedTask;
    };
    options.Events.OnValidatePrincipal = context =>
    {
        if (AdminEndpoints.WasSignedOut(context.HttpContext, context.Principal))
            context.RejectPrincipal();
        return Task.CompletedTask;
    };
    options.Events.OnRedirectToLogin = context =>
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        return Task.CompletedTask;
    };
    options.Events.OnRedirectToAccessDenied = context =>
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return Task.CompletedTask;
    };
});
builder.Services.AddAuthorizationBuilder().AddPolicy("admin", policy => policy.RequireRole("admin"));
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
        context.User.Identity?.Name ?? "anonymous",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = Math.Clamp(builder.Configuration.GetValue("Provisioning:RequestsPerMinute", 20), 1, 100),
            Window = TimeSpan.FromMinutes(1)
        }));
    options.AddPolicy("login", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 12, Window = TimeSpan.FromMinutes(1) }));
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

    var accountApi = context.Request.Path.StartsWithSegments("/api/v1");
    if ((accountApi || context.Request.Path.StartsWithSegments("/hubs/classroom")) &&
        context.Request.Headers.TryGetValue("Origin", out var origin) &&
        !string.Equals(origin, $"{context.Request.Scheme}://{context.Request.Host}", StringComparison.OrdinalIgnoreCase))
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return;
    }

    context.Response.Headers["Referrer-Policy"] = "no-referrer";
    context.Response.Headers.XContentTypeOptions = "nosniff";
    context.Response.Headers.XFrameOptions = "DENY";
    if (accountApi) context.Response.Headers.CacheControl = "no-store";
    await next();
});
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapStaticAssets();
var staticTypes = new FileExtensionContentTypeProvider();
foreach (var extension in new[] { ".bcmap", ".pfb", ".icc" })
    staticTypes.Mappings[extension] = "application/octet-stream";
app.UseStaticFiles(new StaticFileOptions { ContentTypeProvider = staticTypes });

if (app.Environment.IsDevelopment())
{
    if (app.Configuration.GetValue<bool>("Database:Initialize"))
        await app.Services.GetRequiredService<ClassroomStore>().InitializeAsync(app.Lifetime.ApplicationStopping);
    if (app.Configuration.GetValue<bool>("Seed:Enabled"))
        await app.Services.GetRequiredService<AccountStore>().SeedAsync(app.Configuration.GetSection("Seed"), app.Lifetime.ApplicationStopping);
}

app.MapGet("/health/live", () => Results.Ok());
app.MapGet("/health/ready", async (ClassroomStore store, CancellationToken cancellationToken) =>
{
    try { return await store.IsReadyAsync(cancellationToken) ? Results.Ok() : Results.StatusCode(503); }
    catch (MySqlException) { return Results.StatusCode(503); }
});

app.MapAdmin();
app.MapLearning();
app.MapLessonContent();
app.MapGet("/", () => Results.Redirect("/admin"));
app.MapHub<ClassroomHub>("/hubs/classroom", options => options.Transports = Microsoft.AspNetCore.Http.Connections.HttpTransportType.WebSockets);
app.MapFallbackToFile("index.html");
await app.RunAsync();
return 0;
