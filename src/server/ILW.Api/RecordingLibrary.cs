using Microsoft.AspNetCore.DataProtection;
using MySqlConnector;

internal sealed record RecordingTicket(Guid SessionId, Guid SegmentId, string? UploadUri, bool Ready, long MaxBytes);
internal sealed record RecordingPart(Guid Id, int Number, long Bytes, int Seconds, string Status);
internal sealed record DriveCheckpoint(long Offset, bool Finished, bool Expired, long? PublishedBytes = null);
internal sealed record RecordingSession(Guid Id, DateTime StartedAt, DateTime ExpiresAt, IReadOnlyList<RecordingPart> Parts);
internal sealed record StoredRecording(Guid Id, Guid Session, Guid Workspace, DateTime Started, DateTime Expires,
    string Status, string? File, string? Ticket, bool Revoked, long Bytes = 0);

internal sealed class RecordingLibrary(ClassroomStore database, IRecordingCloudStore cloud, RecordingPolicy policy,
    IDataProtectionProvider dataProtection)
{
    private readonly IDataProtector tickets = dataProtection.CreateProtector("ILW.DriveUpload.v1");
    private readonly SemaphoreSlim starts = new(1);

    public async Task<bool> AllowedAsync(Guid workspace, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = Query(connection, null,
            "SELECT cloud_recording_enabled FROM workspaces WHERE workspace_id = @workspace AND link_enabled = TRUE",
            ("@workspace", workspace.ToString("D")));
        return Convert.ToBoolean(await command.ExecuteScalarAsync(cancellation));
    }

    public async Task<bool> SetAllowedAsync(Guid workspace, bool enabled, CancellationToken cancellation, bool requireLink = false)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = Query(connection, null, """
            UPDATE workspaces SET cloud_recording_enabled = @enabled
            WHERE workspace_id = @workspace AND (@requireLink = FALSE OR link_enabled)
            """, ("@enabled", enabled), ("@workspace", workspace.ToString("D")), ("@requireLink", requireLink));
        if (await command.ExecuteNonQueryAsync(cancellation) > 0) return true;
        if (!requireLink) return false;
        using var current = Query(connection, null,
            "SELECT cloud_recording_enabled FROM workspaces WHERE workspace_id = @workspace AND link_enabled",
            ("@workspace", workspace.ToString("D")));
        return Convert.ToBoolean(await current.ExecuteScalarAsync(cancellation));
    }

    public async Task<RecordingTicket?> StartAsync(Guid workspace, Guid segment, bool renew, CancellationToken cancellation)
    {
        await starts.WaitAsync(cancellation);
        try
        {
            await using var connection = await database.OpenAsync(cancellation);
            var stored = await ReadAsync(connection, segment, cancellation);
            if (stored is not null && (stored.Workspace != workspace || stored.Revoked || stored.Expires <= DateTime.UtcNow))
                return null;
            if (stored?.Status == "ready") return new(stored.Session, segment, null, true, policy.MaxBytes);
            if (stored is not null && stored.Status is not ("uploading" or "closing")) return null;
            if (stored is null)
            {
                if (renew) return null;
                var file = await cloud.AllocateAsync(cancellation);
                stored = await ReserveAsync(connection, workspace, segment, file, cancellation);
                if (stored is null) return null;
            }
            if (stored.Ticket is not null && !renew)
            {
                if (stored.Status == "closing")
                {
                    using var reopen = Query(connection, null, """
                        UPDATE class_recording_segments SET status = 'uploading', touched_at = UTC_TIMESTAMP(6)
                        WHERE segment_id = @id AND status = 'closing'
                        """, ("@id", segment.ToString("D")));
                    if (await reopen.ExecuteNonQueryAsync(cancellation) != 1) return null;
                }
                return new(stored.Session, segment, cloud.UploadLocation(tickets.Unprotect(stored.Ticket)).AbsoluteUri, false, policy.MaxBytes);
            }

            var uri = await cloud.OpenUploadAsync(stored.File!, stored.Started, cancellation);
            using var update = Query(connection, null, """
                UPDATE class_recording_segments s
                JOIN class_recording_sessions r ON r.session_id = s.session_id
                JOIN workspaces w ON w.workspace_id = r.workspace_id
                SET s.upload_ticket = @ticket, s.status = 'uploading', s.touched_at = UTC_TIMESTAMP(6)
                WHERE s.segment_id = @id AND s.status IN ('uploading', 'closing') AND r.revoked_at IS NULL
                  AND r.expires_at > UTC_TIMESTAMP(6) AND w.cloud_recording_enabled AND w.link_enabled
                """, ("@ticket", tickets.Protect(uri.AbsoluteUri)), ("@id", segment.ToString("D")));
            return await update.ExecuteNonQueryAsync(cancellation) == 1
                ? new(stored.Session, segment, uri.AbsoluteUri, false, policy.MaxBytes) : null;
        }
        finally { starts.Release(); }
    }

    private async Task<StoredRecording?> ReserveAsync(MySqlConnection connection, Guid workspace, Guid segment, string file,
        CancellationToken cancellation)
    {
        await using var transaction = await connection.BeginTransactionAsync(cancellation);
        var ws = workspace.ToString("D");
        using (var locked = Query(connection, transaction, """
            SELECT cloud_recording_enabled FROM workspaces WHERE workspace_id = @workspace AND link_enabled FOR UPDATE
            """, ("@workspace", ws)))
        {
            if (!Convert.ToBoolean(await locked.ExecuteScalarAsync(cancellation))) return null;
        }

        using (var check = Query(connection, transaction, """
            SELECT COUNT(*) FROM class_recording_segments s JOIN class_recording_sessions r ON r.session_id = s.session_id
            WHERE r.workspace_id = @workspace AND s.created_at >= UTC_TIMESTAMP(6) - INTERVAL 1 DAY
            """, ("@workspace", ws)))
        {
            if (Convert.ToInt32(await check.ExecuteScalarAsync(cancellation)) >= policy.MaxDailyParts) return null;
        }

        var now = DateTime.UtcNow;
        var session = Guid.NewGuid();
        var started = now;
        var expiry = now.AddDays(policy.RetentionDays);
        var parts = 0;
        using (var existing = Query(connection, transaction, """
            SELECT r.session_id, r.started_at, r.expires_at,
                   (SELECT COUNT(*) FROM class_recording_segments s WHERE s.session_id = r.session_id),
                   (SELECT COALESCE(SUM(s.byte_count), 0) FROM class_recording_segments s WHERE s.session_id = r.session_id AND s.status = 'ready')
            FROM class_recording_sessions r
            WHERE r.workspace_id = @workspace AND r.revoked_at IS NULL AND r.expires_at > @now
              AND r.last_activity_at >= @since
            ORDER BY r.last_activity_at DESC LIMIT 1
            """, ("@workspace", ws), ("@now", now), ("@since", now.AddMinutes(-policy.MergeMinutes))))
        await using (var reader = await existing.ExecuteReaderAsync(cancellation))
        {
            if (await reader.ReadAsync(cancellation))
            {
                session = reader.GetGuid(0);
                started = reader.GetDateTime(1);
                expiry = reader.GetDateTime(2);
                parts = reader.GetInt32(3);
                if (reader.GetInt64(4) >= policy.MaxSessionBytes) return null;
            }
        }
        if (parts >= policy.MaxParts)
        {
            session = Guid.NewGuid();
            started = now;
            expiry = now.AddDays(policy.RetentionDays);
            parts = 0;
        }
        if (parts == 0)
        {
            using var insert = Query(connection, transaction, """
                INSERT INTO class_recording_sessions (session_id, workspace_id, started_at, last_activity_at, expires_at)
                VALUES (@session, @workspace, @now, @now, @expiry)
                """, ("@session", session.ToString("D")), ("@workspace", ws), ("@now", now), ("@expiry", expiry));
            await insert.ExecuteNonQueryAsync(cancellation);
        }
        using (var insert = Query(connection, transaction, """
            INSERT INTO class_recording_segments
                (segment_id, session_id, part_number, drive_file_id, created_at, touched_at, status)
            VALUES (@id, @session, @part, @file, @now, @now, 'uploading')
            """, ("@id", segment.ToString("D")), ("@session", session.ToString("D")),
            ("@part", parts + 1), ("@file", file), ("@now", now)))
            await insert.ExecuteNonQueryAsync(cancellation);
        await TouchSessionAsync(connection, transaction, session, now, cancellation);
        await transaction.CommitAsync(cancellation);
        return new(segment, session, workspace, started, expiry, "uploading", file, null, false);
    }

    public async Task<bool> CompleteAsync(Guid workspace, Guid segment, long bytes, int seconds, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        var stored = await ReadAsync(connection, segment, cancellation);
        if (stored is null || stored.Workspace != workspace || stored.Revoked || stored.Expires <= DateTime.UtcNow) return false;
        if (stored.Status == "ready") return stored.Bytes == bytes;
        if (stored.Status is not ("uploading" or "closing" or "finalizing") || stored.File is not { } file) return false;
        var actual = await cloud.InspectAsync(file, cancellation);
        if (actual is null || actual.Trashed) return false;
        if (actual.Bytes > policy.MaxBytes || actual.Mime != RecordingPolicy.Mime)
        {
            if (!await SetPurgePendingAsync(connection, segment, true, cancellation)) return false;
            await cloud.DeleteAsync(file, cancellation);
            await SetPurgedAsync(connection, segment, cancellation);
            return false;
        }
        if (actual.Bytes <= 0 || actual.Bytes != bytes) return false;
        await using var transaction = await connection.BeginTransactionAsync(cancellation);
        using (var locked = Query(connection, transaction, """
            SELECT session_id FROM class_recording_sessions
            WHERE session_id = @id AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(6) FOR UPDATE
            """, ("@id", stored.Session.ToString("D"))))
            if (await locked.ExecuteScalarAsync(cancellation) is null) return false;
        using (var total = Query(connection, transaction, """
            SELECT COALESCE(SUM(byte_count), 0) FROM class_recording_segments
            WHERE session_id = @id AND status = 'ready' AND segment_id <> @segment
            """, ("@id", stored.Session.ToString("D")), ("@segment", segment.ToString("D"))))
        {
            if (Convert.ToInt64(await total.ExecuteScalarAsync(cancellation)) + bytes > policy.MaxSessionBytes)
            {
                await transaction.RollbackAsync(cancellation);
                if (!await SetPurgePendingAsync(connection, segment, true, cancellation)) return false;
                await cloud.DeleteAsync(file, cancellation);
                await SetPurgedAsync(connection, segment, cancellation);
                return false;
            }
        }
        using var update = Query(connection, transaction, """
            UPDATE class_recording_segments s JOIN class_recording_sessions r ON r.session_id = s.session_id
            SET s.status = 'ready', s.byte_count = @bytes, s.duration_seconds = @seconds,
                s.touched_at = UTC_TIMESTAMP(6), s.upload_ticket = NULL
            WHERE s.segment_id = @id AND s.status IN ('uploading', 'closing', 'finalizing') AND r.revoked_at IS NULL AND r.expires_at > UTC_TIMESTAMP(6)
            """, ("@id", segment.ToString("D")), ("@bytes", bytes), ("@seconds", seconds));
        var updated = await update.ExecuteNonQueryAsync(cancellation) == 1;
        await transaction.CommitAsync(cancellation);
        return updated || (await ReadAsync(connection, segment, cancellation)) is { Status: "ready", Bytes: var published } && published == bytes;
    }

    public async Task<DriveCheckpoint?> CheckpointAsync(Guid workspace, Guid segment, long? bytes, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        var stored = await ReadAsync(connection, segment, cancellation);
        if (stored is null || stored.Workspace != workspace || stored.Revoked || stored.Expires <= DateTime.UtcNow) return null;
        if (stored.Status == "ready") return new(stored.Bytes, true, false, stored.Bytes);
        return stored is { Status: "uploading" or "closing", Ticket: { } ticket }
            ? await cloud.CheckpointAsync(cloud.UploadLocation(tickets.Unprotect(ticket)), bytes, cancellation)
            : null;
    }

    public Task TouchAsync(Guid workspace, Guid segment, long bytes, int seconds, CancellationToken cancellation) =>
        UpdateUploadAsync(workspace, segment, bytes, seconds, closing: false, cancellation);

    public Task RequestCloseAsync(Guid workspace, Guid segment, long bytes, int seconds, CancellationToken cancellation) =>
        UpdateUploadAsync(workspace, segment, bytes, seconds, closing: true, cancellation);

    public async Task<bool> RequestSalvageAsync(Guid workspace, Guid segment, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var request = Query(connection, null, """
            UPDATE class_recording_segments s JOIN class_recording_sessions r ON r.session_id = s.session_id
            SET s.status = 'closing', s.touched_at = LEAST(s.touched_at, @cutoff)
            WHERE s.segment_id = @id AND r.workspace_id = @workspace AND s.status IN ('uploading', 'closing')
              AND (s.status = 'closing' OR s.touched_at <= @quiet)
              AND s.upload_ticket IS NOT NULL AND r.revoked_at IS NULL AND r.expires_at > UTC_TIMESTAMP(6)
            """, ("@id", segment.ToString("D")), ("@workspace", workspace.ToString("D")),
            ("@cutoff", DateTime.UtcNow.AddSeconds(-RecordingPolicy.CloseGraceSeconds)),
            ("@quiet", DateTime.UtcNow.AddSeconds(-20)));
        return await request.ExecuteNonQueryAsync(cancellation) > 0;
    }

    private async Task UpdateUploadAsync(Guid workspace, Guid segment, long bytes, int seconds, bool closing,
        CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = Query(connection, null, """
            UPDATE class_recording_segments s JOIN class_recording_sessions r ON r.session_id = s.session_id
            SET s.touched_at = UTC_TIMESTAMP(6), s.status = IF(@closing, 'closing', 'uploading'),
                s.duration_seconds = IF(@bytes >= s.byte_count AND @bytes > 0, GREATEST(s.duration_seconds, @seconds), s.duration_seconds),
                s.byte_count = GREATEST(s.byte_count, @bytes),
                r.last_activity_at = UTC_TIMESTAMP(6)
            WHERE s.segment_id = @id AND r.workspace_id = @workspace AND s.status = 'uploading'
              AND r.revoked_at IS NULL AND r.expires_at > UTC_TIMESTAMP(6)
            """, ("@id", segment.ToString("D")), ("@workspace", workspace.ToString("D")), ("@bytes", bytes),
            ("@seconds", seconds), ("@closing", closing));
        await command.ExecuteNonQueryAsync(cancellation);
    }

    public async Task FinalizeAbandonedAsync(Func<Guid, Guid, CancellationToken, Task<bool>> isActive,
        CancellationToken cancellation)
    {
        var now = DateTime.UtcNow;
        var cutoff = now.AddSeconds(-policy.FinalizeIdleSeconds);
        var closeCutoff = now.AddSeconds(-RecordingPolicy.CloseGraceSeconds);
        var candidates = new List<(Guid Segment, Guid Workspace, int Seconds, string Ticket)>();
        await using var connection = await database.OpenAsync(cancellation);
        using (var query = Query(connection, null, """
            SELECT s.segment_id, r.workspace_id, s.duration_seconds, s.upload_ticket
            FROM class_recording_segments s JOIN class_recording_sessions r ON r.session_id = s.session_id
            WHERE ((s.status IN ('uploading', 'finalizing') AND s.touched_at <= @cutoff)
              OR (s.status = 'closing' AND s.touched_at <= @close_cutoff)) AND s.upload_ticket IS NOT NULL
              AND r.revoked_at IS NULL AND r.expires_at > UTC_TIMESTAMP(6)
            ORDER BY s.touched_at LIMIT 12
            """, ("@cutoff", cutoff), ("@close_cutoff", closeCutoff)))
        await using (var reader = await query.ExecuteReaderAsync(cancellation))
            while (await reader.ReadAsync(cancellation))
                candidates.Add((reader.GetGuid(0), reader.GetGuid(1), reader.GetInt32(2), reader.GetString(3)));

        foreach (var (segment, workspace, seconds, ticket) in candidates)
        {
            if (await isActive(workspace, segment, cancellation)) continue;
            using var claim = Query(connection, null, """
                UPDATE class_recording_segments s JOIN class_recording_sessions r ON r.session_id = s.session_id
                SET s.status = 'finalizing', s.touched_at = UTC_TIMESTAMP(6)
                WHERE s.segment_id = @id AND ((s.status IN ('uploading', 'finalizing') AND s.touched_at <= @cutoff)
                  OR (s.status = 'closing' AND s.touched_at <= @close_cutoff))
                  AND s.upload_ticket = @ticket AND r.revoked_at IS NULL AND r.expires_at > UTC_TIMESTAMP(6)
                """, ("@id", segment.ToString("D")), ("@cutoff", cutoff), ("@close_cutoff", closeCutoff), ("@ticket", ticket));
            if (await claim.ExecuteNonQueryAsync(cancellation) != 1) continue;
            try
            {
                var uri = cloud.UploadLocation(tickets.Unprotect(ticket));
                var checkpoint = await cloud.CheckpointAsync(uri, null, cancellation);
                if (!checkpoint.Finished && !checkpoint.Expired && checkpoint.Offset > 0)
                    checkpoint = await cloud.CheckpointAsync(uri, checkpoint.Offset, cancellation);
                if (checkpoint.Finished || checkpoint.Expired)
                {
                    var stored = await ReadAsync(connection, segment, cancellation);
                    if (stored?.File is { } file)
                    {
                        var actual = await cloud.InspectAsync(file, cancellation);
                        if (actual is { Bytes: > 0, Trashed: false })
                            await CompleteAsync(workspace, segment, actual.Bytes, seconds, cancellation);
                    }
                }
            }
            finally
            {
                // A successful commit or purge has already changed the status. Keep
                // unfinished tickets resumable in the browser and apply the idle backoff.
                using var release = Query(connection, null, """
                    UPDATE class_recording_segments SET status = 'uploading', touched_at = UTC_TIMESTAMP(6)
                    WHERE segment_id = @id AND status = 'finalizing'
                    """, ("@id", segment.ToString("D")));
                await release.ExecuteNonQueryAsync(cancellation);
            }
        }
    }

    public async Task<IReadOnlyList<RecordingSession>> HistoryAsync(Guid workspace, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = Query(connection, null, """
            SELECT r.session_id, r.started_at, r.expires_at, s.segment_id, s.part_number, s.byte_count, s.duration_seconds, s.status
            FROM (SELECT session_id, started_at, expires_at FROM class_recording_sessions
                  WHERE workspace_id = @workspace AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(6)
                  ORDER BY started_at DESC LIMIT 500) r
            JOIN class_recording_segments s ON s.session_id = r.session_id AND s.status IN ('uploading', 'closing', 'finalizing', 'ready')
            ORDER BY r.started_at DESC, r.session_id, s.part_number
            """, ("@workspace", workspace.ToString("D")));
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        var sessions = new Dictionary<Guid, RecordingSession>();
        while (await reader.ReadAsync(cancellation))
        {
            var id = reader.GetGuid(0);
            var part = new RecordingPart(reader.GetGuid(3), reader.GetInt32(4),
                reader.GetInt64(5), reader.GetInt32(6), reader.GetString(7));
            if (!sessions.TryGetValue(id, out var session))
                sessions[id] = session = new(id, Utc(reader.GetDateTime(1)), Utc(reader.GetDateTime(2)), new List<RecordingPart>());
            ((List<RecordingPart>)session.Parts).Add(part);
        }
        return sessions.Values.ToArray();
    }

    public async Task<IReadOnlyDictionary<string, long>> UploadingAsync(CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = Query(connection, null, """
            SELECT r.workspace_id, SUM(s.byte_count)
            FROM class_recording_sessions r JOIN class_recording_segments s ON s.session_id = r.session_id
            WHERE r.revoked_at IS NULL AND r.expires_at > UTC_TIMESTAMP(6)
              AND s.status IN ('uploading', 'closing', 'finalizing') AND s.touched_at > UTC_TIMESTAMP(6) - INTERVAL 2 MINUTE
            GROUP BY r.workspace_id
            """);
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        var uploads = new Dictionary<string, long>();
        while (await reader.ReadAsync(cancellation)) uploads[reader.GetGuid(0).ToString("D")] = reader.GetInt64(1);
        return uploads;
    }

    public async Task<IReadOnlyDictionary<string, int>> SavedPartsAsync(CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = Query(connection, null, """
            SELECT r.workspace_id, COUNT(*)
            FROM class_recording_sessions r JOIN class_recording_segments s ON s.session_id = r.session_id
            WHERE r.revoked_at IS NULL AND r.expires_at > UTC_TIMESTAMP(6)
              AND r.last_activity_at > UTC_TIMESTAMP(6) - INTERVAL 2 MINUTE AND s.status = 'ready'
            GROUP BY r.workspace_id
            """);
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        var saved = new Dictionary<string, int>();
        while (await reader.ReadAsync(cancellation)) saved[reader.GetGuid(0).ToString("D")] = reader.GetInt32(1);
        return saved;
    }

    public async Task<StoredRecording?> PlayAsync(Guid segment, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        var stored = await ReadAsync(connection, segment, cancellation);
        return stored is { Status: "ready", Revoked: false, File: not null } && stored.Expires > DateTime.UtcNow ? stored : null;
    }

    public async Task RevokeAsync(Guid workspace, Guid session, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = Query(connection, null, """
            UPDATE class_recording_sessions SET revoked_at = COALESCE(revoked_at, UTC_TIMESTAMP(6))
            WHERE session_id = @id AND workspace_id = @workspace
            """, ("@id", session.ToString("D")), ("@workspace", workspace.ToString("D")));
        await command.ExecuteNonQueryAsync(cancellation);
    }

    public async Task PurgeAsync(CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var query = Query(connection, null, """
            SELECT s.segment_id, s.drive_file_id FROM class_recording_segments s
              JOIN class_recording_sessions r ON r.session_id = s.session_id
            WHERE s.status <> 'purged' AND (r.revoked_at IS NOT NULL OR r.expires_at <= UTC_TIMESTAMP(6)
              OR s.status = 'purge_pending' OR (s.status IN ('uploading', 'closing', 'finalizing') AND s.created_at < UTC_TIMESTAMP(6) - INTERVAL 4 HOUR))
            ORDER BY s.touched_at LIMIT 30
            """);
        var expired = new List<(Guid Id, string? File)>();
        await using (var reader = await query.ExecuteReaderAsync(cancellation))
            while (await reader.ReadAsync(cancellation))
                expired.Add((reader.GetGuid(0), NullableString(reader, 1)));
        foreach (var (id, file) in expired)
        {
            if (!await SetPurgePendingAsync(connection, id, false, cancellation)) continue;
            try
            {
                if (file is not null) await cloud.DeleteAsync(file, cancellation);
                await SetPurgedAsync(connection, id, cancellation);
            }
            catch (HttpRequestException) { /* Keep the tombstone for the next cleanup pass. */ }
        }
    }

    private static async Task<bool> SetPurgePendingAsync(MySqlConnection connection, Guid id, bool invalid, CancellationToken cancellation)
    {
        using var command = Query(connection, null, """
            UPDATE class_recording_segments s JOIN class_recording_sessions r ON r.session_id = s.session_id
            SET s.status = 'purge_pending', s.upload_ticket = NULL
            WHERE s.segment_id = @id AND s.status <> 'purged' AND (
                s.status = 'purge_pending' OR r.revoked_at IS NOT NULL OR r.expires_at <= UTC_TIMESTAMP(6)
                OR (s.status IN ('uploading', 'closing', 'finalizing') AND (@invalid OR s.created_at < UTC_TIMESTAMP(6) - INTERVAL 4 HOUR)))
            """, ("@id", id.ToString("D")), ("@invalid", invalid));
        return await command.ExecuteNonQueryAsync(cancellation) > 0;
    }

    private static async Task SetPurgedAsync(MySqlConnection connection, Guid id, CancellationToken cancellation)
    {
        using var command = Query(connection, null, """
            UPDATE class_recording_segments SET status = 'purged', drive_file_id = NULL, byte_count = 0, duration_seconds = 0
            WHERE segment_id = @id AND status = 'purge_pending'
            """, ("@id", id.ToString("D")));
        await command.ExecuteNonQueryAsync(cancellation);
    }

    private static async Task<StoredRecording?> ReadAsync(MySqlConnection connection, Guid id, CancellationToken cancellation)
    {
        using var command = Query(connection, null, """
            SELECT r.session_id, r.workspace_id, r.started_at, r.expires_at, s.status, s.drive_file_id, s.upload_ticket, r.revoked_at, s.byte_count
            FROM class_recording_segments s JOIN class_recording_sessions r ON r.session_id = s.session_id
            WHERE s.segment_id = @id
            """, ("@id", id.ToString("D")));
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        return await reader.ReadAsync(cancellation)
            ? new(id, reader.GetGuid(0), reader.GetGuid(1), reader.GetDateTime(2),
                reader.GetDateTime(3), reader.GetString(4), NullableString(reader, 5), NullableString(reader, 6), !reader.IsDBNull(7), reader.GetInt64(8))
            : null;
    }

    private static async Task TouchSessionAsync(MySqlConnection connection, MySqlTransaction transaction, Guid session,
        DateTime now, CancellationToken cancellation)
    {
        using var touch = Query(connection, transaction,
            "UPDATE class_recording_sessions SET last_activity_at = @now WHERE session_id = @id",
            ("@now", now), ("@id", session.ToString("D")));
        await touch.ExecuteNonQueryAsync(cancellation);
    }

    private static string? NullableString(MySqlDataReader reader, int index) => reader.IsDBNull(index) ? null : reader.GetString(index);
    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);
    private static MySqlCommand Query(MySqlConnection connection, MySqlTransaction? transaction, string sql,
        params (string Name, object Value)[] values)
    {
        var command = new MySqlCommand(sql, connection, transaction);
        foreach (var (name, value) in values) command.Parameters.AddWithValue(name, value);
        return command;
    }
}
