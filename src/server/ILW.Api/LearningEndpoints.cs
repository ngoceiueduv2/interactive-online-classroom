using System.Net.Http.Headers;
using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal static class LearningEndpoints
{
    public static void MapLearning(this WebApplication app)
    {
        app.MapGet("/api/v1/workspaces/{workspace:guid}/snapshot", ReadSnapshotAsync);
    }

    private static async Task<IResult> ReadSnapshotAsync(Guid workspace, string? page, long? after, Guid? document,
        HttpContext context, ClassroomStore rooms, LearningStore store, CancellationToken cancellationToken)
    {
        if (!AuthenticationHeaderValue.TryParse(context.Request.Headers.Authorization, out var auth) ||
            !string.Equals(auth.Scheme, "Bearer", StringComparison.OrdinalIgnoreCase) || auth.Parameter is not { Length: 64 } token)
            return Results.Unauthorized();
        if (after is < 0 || page is not null && !LessonContent.ValidId(page)) return Results.BadRequest();
        try
        {
            var member = await rooms.FindAsync(token, cancellationToken);
            if (member is null || member.WorkspaceId != workspace.ToString("D") || !member.LinkEnabled)
                return Results.Unauthorized();
            return Results.Ok(await store.SnapshotAsync(member.WorkspaceId, page, after ?? 0, cancellationToken, document));
        }
        catch (HubException error) when (error.Message is "Invalid lesson page." or "Invalid classroom document.") { return Results.NotFound(); }
        catch (Exception error) when (error is MySqlException or IOException or HubException) { return Results.StatusCode(503); }
    }
}
