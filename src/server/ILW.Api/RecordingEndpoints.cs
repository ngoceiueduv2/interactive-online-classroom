using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using MySqlConnector;

internal static class RecordingEndpoints
{
    internal sealed record StartRecordingRequest(Guid Segment, Guid Seat, bool Renew);
    internal sealed record FinishRecordingRequest(long Bytes, int Seconds, long? LocalBytes = null, bool? Closed = null);
    internal sealed record CloseRecordingRequest(long Bytes, int Seconds, string? Token, long? LocalBytes = null, bool? Closed = null);
    internal sealed record AllowRecordingRequest(bool Enabled);

    public static void MapRecordings(this WebApplication app)
    {
        var recordings = app.MapGroup("/api/v1/recordings");
        recordings.AddEndpointFilter(async (invocation, next) =>
        {
            try { return await next(invocation); }
            catch (DriveAuthorizationRequiredException)
            {
                return Results.Json(new { status = "authorization_required" }, statusCode: 503);
            }
            catch (DriveStorageException error)
            {
                return Results.Json(new { status = error.Code }, statusCode: error.Code == "quota_exceeded" ? 507 : 503);
            }
            catch (Exception error) when (error is HttpRequestException or MySqlException or IOException or JsonException
                or CryptographicException or KeyNotFoundException)
            {
                var logger = invocation.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("Recording");
                logger.LogWarning("Recording operation failed ({ErrorType}, upstream status {Status}).",
                    error.GetType().Name, (error as HttpRequestException)?.StatusCode);
                return Results.StatusCode(503);
            }
            catch (OperationCanceledException) when (!invocation.HttpContext.RequestAborted.IsCancellationRequested)
            {
                return Results.StatusCode(503);
            }
        });
        recordings.MapGet("/policy", PolicyAsync);
        recordings.MapPost("/segments/start", StartAsync);
        recordings.MapPost("/segments/{segment:guid}/complete", CompleteAsync);
        recordings.MapPost("/segments/{segment:guid}/progress", ProgressAsync);
        recordings.MapPost("/segments/{segment:guid}/close", CloseAsync);
        recordings.MapGet("/segments/{segment:guid}/checkpoint", CheckpointAsync);
        recordings.MapPost("/segments/{segment:guid}/replace", StartReplacementAsync);
        recordings.MapGet("/segments/{segment:guid}/replace/checkpoint", ReplacementCheckpointAsync);
        recordings.MapPost("/segments/{segment:guid}/replace/complete", CompleteReplacementAsync);
        recordings.MapGet("/history", HistoryAsync);
        recordings.MapPost("/segments/{segment:guid}/play", AuthorizeStreamAsync);
        recordings.MapGet("/segments/{segment:guid}/stream", StreamAsync);
        var admin = recordings.MapGroup("/admin").RequireAuthorization(AdminSession.Policy);
        admin.MapGet("/live", async (Rooms rooms, RecordingLibrary library, RecordingPolicy policy, CancellationToken cancellation) =>
        {
            var classes = await rooms.ActiveAsync(cancellation);
            var uploading = policy.Enabled && classes.Count > 0 ? await library.UploadingAsync(cancellation) : null;
            var savedParts = policy.Enabled && classes.Count > 0 ? await library.SavedPartsAsync(cancellation) : null;
            return Results.Ok(new { classes, uploading, savedParts, configured = policy.Enabled });
        });
        admin.MapGet("/quota", QuotaAsync);
        admin.MapGet("/folder", FolderAsync);
        admin.MapGet("/workspaces/{workspace:guid}/settings", async (Guid workspace, RecordingPolicy policy,
            RecordingLibrary library, CancellationToken cancellation) =>
            Results.Ok(new { configured = policy.Enabled, enabled = await library.AllowedAsync(workspace, cancellation) }));
        admin.MapMethods("/workspaces/{workspace:guid}/settings", [HttpMethods.Post, HttpMethods.Put], async (Guid workspace, AllowRecordingRequest request,
            Rooms rooms, CancellationToken cancellation) =>
        {
            await rooms.SetCloudRecordingAsync(workspace, request.Enabled, cancellation);
            return Results.NoContent();
        });
        admin.MapGet("/workspaces/{workspace:guid}/history", (Guid workspace, RecordingLibrary library, CancellationToken cancellation) =>
            library.HistoryAsync(workspace, cancellation));
        admin.MapPost("/workspaces/{workspace:guid}/segments/{segment:guid}/salvage", async (Guid workspace, Guid segment,
            Rooms rooms, RecordingLibrary library, RecordingPolicy policy, CancellationToken cancellation) =>
        {
            if (!policy.Enabled) return Results.StatusCode(503);
            if (await rooms.IsRecordingActiveAsync(workspace, segment, cancellation)) return Results.Conflict();
            return await library.RequestSalvageAsync(workspace, segment, cancellation)
                ? Results.Accepted() : Results.NotFound();
        });
        admin.MapDelete("/workspaces/{workspace:guid}/history/{session:guid}", async (Guid workspace, Guid session,
            RecordingLibrary library, CancellationToken cancellation) =>
        {
            await library.RevokeAsync(workspace, session, cancellation);
            return Results.NoContent();
        });
    }

    private static async Task<IResult> QuotaAsync(RecordingPolicy policy, IRecordingCloudStore cloud, CancellationToken cancellation)
    {
        if (!policy.Enabled) return Results.NoContent();
        return Results.Ok(await cloud.QuotaAsync(cancellation));
    }

    private static async Task<IResult> FolderAsync(RecordingPolicy policy, IRecordingCloudStore cloud, CancellationToken cancellation)
    {
        if (!policy.Enabled || policy.RootFolder is not { } folder) return Results.NoContent();
        var writable = await cloud.CanAddToRootAsync(folder, cancellation);
        return Results.Ok(new { folderId = folder, writable });
    }

    private static async Task<IResult> PolicyAsync(HttpContext context, ClassroomStore database, RecordingPolicy policy,
        RecordingLibrary recordings, CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        var enabled = policy.Enabled && await recordings.AllowedAsync(Guid.Parse(member.WorkspaceId), cancellation);
        var teacherCanEnable = policy.AllowTeacherActivation && member.Role == "teacher" && member.LinkEnabled;
        return Results.Ok(new
        {
            member.Role,
            member.WorkspaceId,
            legacyLocal = policy.LegacyLocal,
            configured = policy.Enabled,
            cloud = enabled,
            maxBytes = policy.MaxBytes,
            autoStartEnabled = policy.AutoStart,
            teacherCanEnable,
            autoStart = (enabled || teacherCanEnable) && policy.AutoStart && member.Role == "teacher"
        });
    }

    private static async Task<IResult> StartAsync(StartRecordingRequest request, HttpContext context, ClassroomStore database,
        RecordingPolicy policy, Rooms rooms, RecordingLibrary library, CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        if (member.Role != "teacher") return Results.StatusCode(403);
        if (!policy.Enabled) return Results.StatusCode(503);
        if (request.Segment == Guid.Empty || request.Seat == Guid.Empty ||
            policy.Origin != $"{context.Request.Scheme}://{context.Request.Host}")
            return Results.BadRequest();
        var workspace = Guid.Parse(member.WorkspaceId);
        if (!await rooms.RecorderPresentAsync(member.WorkspaceId, request.Seat.ToString("D"), cancellation) ||
            !await library.AllowedAsync(workspace, cancellation)) return Results.StatusCode(403);
        // The admitted teacher can leave while Drive initializes this file. Keep the
        // authorized request usable for the final block and check admission on new requests.
        var result = await library.StartAsync(workspace, request.Segment, request.Renew, cancellation);
        return result is null ? Results.Conflict() : Results.Ok(result);
    }

    private static async Task<IResult> CompleteAsync(Guid segment, FinishRecordingRequest request, HttpContext context, ClassroomStore database,
        RecordingPolicy policy, RecordingLibrary library, CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        if (member.Role != "teacher") return Results.StatusCode(403);
        if (!policy.Enabled) return Results.StatusCode(503);
        if (request.Bytes <= 0 || request.Seconds is < 0 or > 14400) return Results.BadRequest();
        return await library.CompleteAsync(Guid.Parse(member.WorkspaceId), segment, request.Bytes, request.Seconds, cancellation)
            ? Results.NoContent() : Results.Conflict();
    }

    private static async Task<IResult> ProgressAsync(Guid segment, FinishRecordingRequest request, HttpContext context, ClassroomStore database,
        RecordingPolicy policy, RecordingLibrary library, CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        if (member.Role != "teacher") return Results.StatusCode(403);
        if (!policy.Enabled) return Results.StatusCode(503);
        if (request.Bytes < 0 || request.Bytes > policy.MaxBytes || request.Seconds is < 0 or > 14400 ||
            request.LocalBytes is < 0 || request.LocalBytes > policy.MaxBytes)
            return Results.BadRequest();
        var update = await library.TouchAsync(Guid.Parse(member.WorkspaceId), segment, request.Bytes, request.Seconds,
            request.LocalBytes ?? request.Bytes, request.Closed == true, cancellation);
        return UploadResult(update);
    }

    // Tell the browser when its file is no longer accepting progress, so it can stop waiting.
    private static IResult UploadResult(UploadUpdate update) => update switch
    {
        UploadUpdate.Updated => Results.NoContent(),
        UploadUpdate.Published => Results.Json(new { status = "ready" }, statusCode: 409),
        UploadUpdate.Finalizing => Results.Json(new { status = "finalizing" }, statusCode: 409),
        _ => Results.NotFound()
    };

    private static async Task<IResult> StartReplacementAsync(Guid segment, FinishRecordingRequest request, HttpContext context,
        ClassroomStore database, RecordingPolicy policy, RecordingLibrary library, CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        if (member.Role != "teacher") return Results.StatusCode(403);
        if (!policy.Enabled) return Results.StatusCode(503);
        if (request.Bytes <= 0 || request.Bytes > policy.MaxBytes || request.Seconds is < 0 or > 14400) return Results.BadRequest();
        var ticket = await library.StartReplacementAsync(Guid.Parse(member.WorkspaceId), segment, request.Bytes, cancellation);
        return ticket is null ? Results.Conflict() : Results.Ok(new { ticket.UploadUri, ready = false, ticket.MaxBytes });
    }

    private static async Task<IResult> ReplacementCheckpointAsync(Guid segment, long? bytes, HttpContext context, ClassroomStore database,
        RecordingPolicy policy, RecordingLibrary library, CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        if (member.Role != "teacher") return Results.StatusCode(403);
        if (!policy.Enabled) return Results.StatusCode(503);
        if (bytes is <= 0 || bytes > policy.MaxBytes) return Results.BadRequest();
        var checkpoint = await library.ReplacementCheckpointAsync(Guid.Parse(member.WorkspaceId), segment, bytes, cancellation);
        return checkpoint is null ? Results.NotFound() : Results.Ok(checkpoint);
    }

    private static async Task<IResult> CompleteReplacementAsync(Guid segment, FinishRecordingRequest request, HttpContext context,
        ClassroomStore database, RecordingPolicy policy, RecordingLibrary library, CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        if (member.Role != "teacher") return Results.StatusCode(403);
        if (!policy.Enabled) return Results.StatusCode(503);
        if (request.Bytes <= 0 || request.Seconds is < 0 or > 14400) return Results.BadRequest();
        return await library.CompleteReplacementAsync(Guid.Parse(member.WorkspaceId), segment, request.Bytes, request.Seconds, cancellation)
            ? Results.NoContent() : Results.Conflict();
    }

    private static async Task<IResult> CloseAsync(CloseRecordingRequest request, Guid segment, HttpContext context,
        ClassroomStore database, RecordingPolicy policy, RecordingLibrary library, CancellationToken cancellation)
    {
        var token = Bearer(context) ?? request.Token;
        var member = token is { Length: > 0 and <= 128 } ? await database.FindAsync(token, cancellation) : null;
        if (member?.LinkEnabled != true) return Results.Unauthorized();
        if (member.Role != "teacher") return Results.StatusCode(403);
        if (!policy.Enabled) return Results.StatusCode(503);
        if (request.Bytes < 0 || request.Bytes > policy.MaxBytes || request.Seconds is < 0 or > 14400 ||
            request.LocalBytes is < 0 || request.LocalBytes > policy.MaxBytes)
            return Results.BadRequest();
        var update = await library.RequestCloseAsync(Guid.Parse(member.WorkspaceId), segment, request.Bytes, request.Seconds,
            request.LocalBytes ?? request.Bytes, request.Closed == true, cancellation);
        return UploadResult(update);
    }

    private static async Task<IResult> CheckpointAsync(Guid segment, long? bytes, HttpContext context, ClassroomStore database,
        RecordingPolicy policy, RecordingLibrary library, CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        if (member.Role != "teacher") return Results.StatusCode(403);
        if (!policy.Enabled) return Results.StatusCode(503);
        if (bytes is <= 0 || bytes > policy.MaxBytes) return Results.BadRequest();
        var checkpoint = await library.CheckpointAsync(Guid.Parse(member.WorkspaceId), segment, bytes, cancellation);
        return checkpoint is null ? Results.NotFound() : Results.Ok(checkpoint);
    }

    private static async Task<IResult> HistoryAsync(HttpContext context, ClassroomStore database, RecordingLibrary library,
        CancellationToken cancellation)
    {
        var member = await MemberAsync(context, database, cancellation);
        if (member is null) return Results.Unauthorized();
        return Results.Ok(await library.HistoryAsync(Guid.Parse(member.WorkspaceId), cancellation));
    }

    private static async Task<IResult> AuthorizeStreamAsync(Guid segment, HttpContext context, ClassroomStore database,
        RecordingLibrary library, RecordingPolicy policy, IDataProtectionProvider protection, CancellationToken cancellation)
    {
        if (!policy.Enabled) return Results.StatusCode(503);
        var admin = context.User.Identity?.IsAuthenticated == true && context.User.IsInRole("admin");
        var member = admin ? null : await MemberAsync(context, database, cancellation);
        if (!admin && member is null) return Results.Unauthorized();
        var part = await library.PlayAsync(segment, cancellation);
        if (part is null || (!admin && part.Workspace.ToString("D") != member!.WorkspaceId)) return Results.NotFound();
        var lifetime = TimeSpan.FromMinutes(15);
        var cookie = protection.CreateProtector("ILW.RecordingStream.v1", segment.ToString("D")).ToTimeLimitedDataProtector();
        var subject = admin ? "admin" : Bearer(context)!;
        context.Response.Cookies.Append("ilw.recording", cookie.Protect(subject, lifetime), new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Strict,
            Secure = context.Request.IsHttps,
            Path = StreamPath(segment),
            MaxAge = lifetime
        });
        return Results.NoContent();
    }

    private static async Task<IResult> StreamAsync(Guid segment, HttpContext context, ClassroomStore database,
        RecordingLibrary library, RecordingPolicy policy, IRecordingCloudStore cloud, IDataProtectionProvider protection,
        CancellationToken cancellation)
    {
        if (!policy.Enabled) return Results.StatusCode(503);
        if (!context.Request.Cookies.TryGetValue("ilw.recording", out var protectedTicket)) return Results.Unauthorized();
        var protector = protection.CreateProtector("ILW.RecordingStream.v1", segment.ToString("D")).ToTimeLimitedDataProtector();
        string subject;
        try { subject = protector.Unprotect(protectedTicket); }
        catch (CryptographicException) { return Results.Unauthorized(); }
        var part = await library.PlayAsync(segment, cancellation);
        if (part is null) return Results.NotFound();
        if (subject == "admin")
        {
            if (!context.User.IsInRole("admin")) return Results.Unauthorized();
        }
        else
        {
            var member = await database.FindAsync(subject, cancellation);
            if (member is null || !member.LinkEnabled || part.Workspace.ToString("D") != member.WorkspaceId)
                return Results.NotFound();
        }
        RangeHeaderValue? range = null;
        if (context.Request.Headers.TryGetValue("Range", out var raw) &&
            (!RangeHeaderValue.TryParse(raw, out range) || range.Unit != "bytes" || range.Ranges.Count != 1))
            return Results.StatusCode(416);
        var upstream = await cloud.StreamAsync(part.File!, range, cancellation);
        if (upstream.StatusCode is not (HttpStatusCode.OK or HttpStatusCode.PartialContent or HttpStatusCode.RequestedRangeNotSatisfiable))
        {
            upstream.Dispose();
            return Results.StatusCode(502);
        }
        context.Response.RegisterForDispose(upstream);
        context.Response.StatusCode = (int)upstream.StatusCode;
        context.Response.Headers.AcceptRanges = "bytes";
        if (upstream.Content.Headers.ContentRange is { } contentRange)
            context.Response.Headers.ContentRange = contentRange.ToString();
        context.Response.ContentLength = upstream.Content.Headers.ContentLength;
        return Results.Stream(async output =>
        {
            await using var video = await upstream.Content.ReadAsStreamAsync(cancellation);
            await video.CopyToAsync(output, 64 * 1024, cancellation);
        }, RecordingPolicy.Mime);
    }

    private static string StreamPath(Guid segment) => $"/api/v1/recordings/segments/{segment:D}/stream";
    private static string? Bearer(HttpContext context) =>
        AuthenticationHeaderValue.TryParse(context.Request.Headers.Authorization, out var auth) &&
        string.Equals(auth.Scheme, "Bearer", StringComparison.OrdinalIgnoreCase) && auth.Parameter is { Length: 64 } token
            ? token : null;

    private static async Task<Membership?> MemberAsync(HttpContext context, ClassroomStore database, CancellationToken cancellation)
    {
        var member = Bearer(context) is { } token ? await database.FindAsync(token, cancellation) : null;
        return member?.LinkEnabled == true ? member : null;
    }
}

internal sealed class RecordingMaintenance(RecordingPolicy policy, RecordingLibrary library, Rooms rooms,
    ILogger<RecordingMaintenance> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!policy.Enabled) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        var nextPurge = DateTime.UtcNow;
        do
        {
            await RunAsync(() => library.FinalizeAbandonedAsync(rooms.IsRecordingActiveAsync, stoppingToken), stoppingToken);
            if (DateTime.UtcNow >= nextPurge)
            {
                nextPurge = DateTime.UtcNow.AddMinutes(5);
                await RunAsync(() => library.PurgeAsync(stoppingToken), stoppingToken);
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RunAsync(Func<Task> work, CancellationToken stoppingToken)
    {
        try { await work(); }
        catch (Exception error) when (!stoppingToken.IsCancellationRequested)
        {
            // Background recording work must never stop the host and end live classes.
            logger.LogWarning("Recording cleanup did not finish ({ErrorType}). The next pass will retry.", error.GetType().Name);
        }
    }
}
