using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using MySqlConnector;

internal static class AdminEndpoints
{
    private const string SignedOutCookie = "ilw.account.signed-out";
    internal static readonly TimeSpan AdminIdleTimeout = TimeSpan.FromDays(365);

    internal static bool WasSignedOut(HttpContext context, ClaimsPrincipal? principal) =>
        context.Request.Cookies[SignedOutCookie] == (principal?.FindFirstValue(ClaimTypes.Sid) ?? "legacy");

    public static void MapAdmin(this WebApplication app)
    {
        var api = app.MapGroup("/api/v1");
        api.MapPost("/login", LoginAsync).RequireRateLimiting("login");
        api.MapGet("/session", (HttpContext context) =>
            Results.Ok(new { Username = context.User.Identity?.Name, Role = context.User.FindFirstValue(ClaimTypes.Role) }))
            .RequireAuthorization("admin");
        api.MapPost("/logout", async (HttpContext context) =>
        {
            if (context.User.Identity?.IsAuthenticated == true)
            {
                // A response already in flight may still renew the authentication cookie.
                context.Response.Cookies.Append(SignedOutCookie,
                    context.User.FindFirstValue(ClaimTypes.Sid) ?? "legacy",
                    new CookieOptions
                    {
                        HttpOnly = true,
                        Secure = context.Request.IsHttps,
                        SameSite = SameSiteMode.Strict,
                        Expires = DateTimeOffset.UtcNow.Add(AdminIdleTimeout),
                        Path = "/"
                    });
            }
            await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.NoContent();
        });

        var admin = api.MapGroup("").RequireAuthorization("admin");
        admin.MapGet("/accounts", async (AccountStore store, CancellationToken cancellationToken) =>
        {
            try { return Results.Ok(await store.ListParticipantsAsync(cancellationToken)); }
            catch (MySqlException) { return Results.StatusCode(503); }
        });
        admin.MapPost("/accounts", CreateAccountAsync).RequireRateLimiting("provision");
        admin.MapGet("/workspaces", async (int? page, string? search, string? status, ClassroomStore store, CancellationToken cancellationToken) =>
        {
            if (page is < 1 || search?.Length > 100 || status is not (null or "enabled" or "disabled")) return Results.BadRequest();
            try { return Results.Ok(await store.ListWorkspacesAsync(page ?? 1, search?.Trim(), status, cancellationToken)); }
            catch (MySqlException) { return Results.StatusCode(503); }
        });
        admin.MapPost("/workspaces", CreateWorkspaceAsync).RequireRateLimiting("provision");
        admin.MapPatch("/workspaces/{workspace:guid}/links", async (Guid workspace, SetLinks request,
            ClassroomStore store, CancellationToken cancellationToken) =>
        {
            if (request.Enabled is not bool enabled) return Results.BadRequest();
            try
            {
                return await store.SetLinksEnabledAsync(workspace, enabled, cancellationToken)
                    ? Results.NoContent() : Results.NotFound();
            }
            catch (MySqlException) { return Results.StatusCode(503); }
        }).RequireRateLimiting("provision");
        admin.MapGet("/workspaces/{workspace:guid}/history", async (Guid workspace, int? page,
            LessonStore store, CancellationToken cancellationToken) =>
        {
            if (page is < 1) return Results.BadRequest();
            try { return Results.Ok(await store.HistoryAsync(workspace, page ?? 1, cancellationToken)); }
            catch (MySqlException) { return Results.StatusCode(503); }
        });
        admin.MapGet("/workspaces/{workspace:guid}/chat", async (Guid workspace, long? before,
            ChatStore store, CancellationToken cancellationToken) =>
        {
            if (before is < 1) return Results.BadRequest();
            try { return Results.Ok(await store.HistoryAsync(workspace.ToString("D"), before, cancellationToken)); }
            catch (MySqlException) { return Results.StatusCode(503); }
        });
        admin.MapMonthlyReport();
        admin.MapGet("/documents", async (LessonCatalog catalog, CancellationToken cancellationToken) =>
        {
            try { return Results.Ok(await catalog.ListAsync(cancellationToken)); }
            catch (IOException) { return Results.StatusCode(503); }
        });
        admin.MapGet("/workspaces/{workspace:guid}/documents", async (Guid workspace, ClassroomStore store, CancellationToken cancellationToken) =>
        {
            try { return Results.Ok(await store.DocumentsAsync(workspace.ToString("D"), cancellationToken)); }
            catch (MySqlException) { return Results.StatusCode(503); }
        });
        admin.MapPost("/workspaces/{workspace:guid}/documents", (Guid workspace, BindLesson request,
            LearningStore store, CancellationToken cancellationToken) => BindDocument(workspace, request, store, true, cancellationToken))
            .RequireRateLimiting("provision");
        admin.MapPut("/workspaces/{workspace:guid}/lesson", async (Guid workspace, BindLesson request,
            LearningStore store, CancellationToken cancellationToken) => await BindDocument(workspace, request, store, false, cancellationToken))
            .RequireRateLimiting("provision");
    }

    private static async Task<IResult> BindDocument(Guid workspace, BindLesson request, LearningStore store, bool additional,
        CancellationToken cancellationToken)
    {
        if (!LessonContent.ValidId(request.LessonId) || request.Version <= 0) return Results.BadRequest();
        try
        {
            return await store.PinLessonAsync(workspace, request.LessonId!, request.Version, cancellationToken, additional) switch
            {
                "bound" => Results.NoContent(),
                "conflict" => Results.Conflict(),
                _ => Results.NotFound()
            };
        }
        catch (InvalidDataException) { return Results.UnprocessableEntity(); }
        catch (Exception error) when (error is MySqlException or IOException) { return Results.StatusCode(503); }
    }

    private static async Task<IResult> LoginAsync(LoginRequest request, HttpContext context,
        AccountStore store, CancellationToken cancellationToken)
    {
        var username = AccountStore.NormalizeUsername(request.Username);
        if (username is null || !AccountStore.IsValidPassword(request.Password))
            return Results.Unauthorized();
        Account? account;
        try { account = await store.AuthenticateAsync(username, request.Password!, cancellationToken); }
        catch (MySqlException) { return Results.StatusCode(503); }
        if (account is null) return Results.Unauthorized();

        var identity = new ClaimsIdentity(
            [
                new(ClaimTypes.NameIdentifier, account.Id.ToString("D")),
                new(ClaimTypes.Name, account.Username),
                new(ClaimTypes.Role, account.Role),
                new(ClaimTypes.Sid, Guid.NewGuid().ToString("N"))
            ],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await context.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity),
            new AuthenticationProperties { IsPersistent = true });
        return Results.Ok(new { account.Username, account.Role });
    }

    private static async Task<IResult> CreateAccountAsync(CreateAccount request, AccountStore store,
        CancellationToken cancellationToken)
    {
        var username = AccountStore.NormalizeUsername(request.Username);
        var displayName = request.DisplayName?.Trim();
        if (request.Username is not null && username is null || displayName is not { Length: >= 1 and <= 100 } ||
            displayName.Any(char.IsControl) ||
            request.Role is not ("teacher" or "student"))
            return Results.BadRequest();

        var stem = string.Concat(displayName.Normalize(NormalizationForm.FormD).ToLowerInvariant()
            .Replace('đ', 'd').Where(char.IsAsciiLetterOrDigit).Take(16));
        if (stem.Length == 0) stem = request.Role;
        for (var attempt = 0; attempt < 3; attempt++)
        {
            try
            {
                var code = username ?? stem + "-" + Guid.NewGuid().ToString("N")[..12];
                var account = await store.CreateAsync(code, displayName, request.Role, null, cancellationToken);
                return Results.Json(account, statusCode: StatusCodes.Status201Created);
            }
            catch (MySqlException error) when (error.ErrorCode == MySqlErrorCode.DuplicateKeyEntry)
            {
                if (username is not null) return Results.Conflict();
            }
            catch (MySqlException) { return Results.StatusCode(503); }
        }
        return Results.StatusCode(503);
    }

    private static async Task<IResult> CreateWorkspaceAsync(CreateWorkspace request, ClassroomStore store,
        CancellationToken cancellationToken)
    {
        var label = request.Label?.Trim();
        if (request.TeacherId == Guid.Empty || request.StudentId == Guid.Empty ||
            label is { Length: > 100 } || label?.Any(char.IsControl) == true) return Results.BadRequest();
        try
        {
            var links = await store.CreateAsync(request.TeacherId, request.StudentId, label is "" ? null : label, cancellationToken);
            return links is null
                ? Results.BadRequest()
                : Results.Ok(new { links.WorkspaceId, TeacherPath = $"/room#{links.TeacherToken}", StudentPath = $"/room#{links.StudentToken}" });
        }
        catch (MySqlException) { return Results.StatusCode(503); }
    }

    private sealed record LoginRequest(string? Username, string? Password);
    private sealed record CreateAccount(string? Username, string? DisplayName, string? Role);
    private sealed record CreateWorkspace(Guid TeacherId, Guid StudentId, string? Label);
    private sealed record SetLinks(bool? Enabled);
    private sealed record BindLesson(string? LessonId, int Version);
}
