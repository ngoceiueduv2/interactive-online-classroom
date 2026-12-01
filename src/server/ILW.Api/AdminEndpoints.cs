using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using MySqlConnector;

internal static class AdminEndpoints
{
    public static void MapAdmin(this WebApplication app)
    {
        var api = app.MapGroup("/api/v1");
        api.MapPost("/login", LoginAsync).RequireRateLimiting("login");
        api.MapGet("/session", (HttpContext context) => context.User.Identity?.IsAuthenticated == true
            ? Results.Ok(new { Username = context.User.Identity.Name, Role = context.User.FindFirstValue(ClaimTypes.Role) })
            : Results.Unauthorized());
        api.MapPost("/logout", async (HttpContext context) =>
        {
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
        admin.MapPut("/workspaces/{workspace:guid}/lesson", async (Guid workspace, BindLesson request,
            LearningStore store, CancellationToken cancellationToken) =>
        {
            if (!LessonContent.ValidId(request.LessonId) || request.Version <= 0) return Results.BadRequest();
            try
            {
                return await store.PinLessonAsync(workspace, request.LessonId!, request.Version, cancellationToken) switch
                {
                    "bound" => Results.NoContent(),
                    "conflict" => Results.Conflict(),
                    _ => Results.NotFound()
                };
            }
            catch (InvalidDataException) { return Results.UnprocessableEntity(); }
            catch (Exception error) when (error is MySqlException or IOException) { return Results.StatusCode(503); }
        }).RequireRateLimiting("provision");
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
                new(ClaimTypes.Role, account.Role)
            ],
            CookieAuthenticationDefaults.AuthenticationScheme);
        await context.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity));
        return Results.Ok(new { account.Username, account.Role });
    }

    private static async Task<IResult> CreateAccountAsync(CreateAccount request, AccountStore store,
        CancellationToken cancellationToken)
    {
        var username = AccountStore.NormalizeUsername(request.Username);
        var displayName = request.DisplayName?.Trim();
        if (username is null || displayName is not { Length: >= 1 and <= 100 } ||
            displayName.Any(char.IsControl) ||
            request.Role is not ("teacher" or "student"))
            return Results.BadRequest();

        try
        {
            var account = await store.CreateAsync(username, displayName, request.Role, null, cancellationToken);
            return Results.Json(account, statusCode: StatusCodes.Status201Created);
        }
        catch (MySqlException error) when (error.ErrorCode == MySqlErrorCode.DuplicateKeyEntry) { return Results.Conflict(); }
        catch (MySqlException) { return Results.StatusCode(503); }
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
