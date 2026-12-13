using System.Security.Cryptography;
using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed record Membership(string WorkspaceId, string Role, string TeacherName, string StudentName, bool LinkEnabled, LessonReference? Document, string? Label);
internal sealed record WorkspaceLinks(string WorkspaceId, string TeacherToken, string StudentToken);
internal sealed record WorkspaceMapping(string WorkspaceId, string TeacherName, string? TeacherUsername,
    string StudentName, string? StudentUsername, DateTime CreatedAt, string? TeacherPath, string? StudentPath,
    string? Label, bool LinkEnabled, LessonReference? Document);
internal sealed record WorkspacePage(IReadOnlyList<WorkspaceMapping> Rows, bool HasMore);

internal sealed class ClassroomStore(IConfiguration configuration)
{
    private readonly string? connectionString = configuration.GetConnectionString("LearningDb");

    public async Task<bool> IsReadyAsync(CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(connectionString)) return false;
        await using var connection = await OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT w.link_enabled, w.tutor_mode, d.state_revision, m.anchor_document, e.response_version, s.exercise_id, c.due_at, t.tried_at,
                   w.cloud_recording_enabled, rc.expires_at, rs.status, rs.local_bytes, rs.replacement_ticket, slh.open_count
            FROM workspaces w
            LEFT JOIN accounts a ON a.account_id = w.teacher_account_id
            LEFT JOIN chat_messages m ON m.workspace_id = w.workspace_id
            LEFT JOIN lessons l ON l.workspace_id = w.workspace_id
            LEFT JOIN paired_intervals p ON p.lesson_id = l.lesson_id
            LEFT JOIN workspace_documents d ON d.document_id = w.workspace_id
            LEFT JOIN lesson_versions v ON v.lesson_id = w.lesson_id AND v.version = w.lesson_version
            LEFT JOIN exercise_check_events e ON e.document_id = d.document_id
            LEFT JOIN study_exercise_aids s ON s.document_id = d.document_id
            LEFT JOIN study_review_cards c ON c.document_id = d.document_id
            LEFT JOIN study_transfer_events t ON t.document_id = d.document_id
            LEFT JOIN class_recording_sessions rc ON rc.workspace_id = w.workspace_id
            LEFT JOIN class_recording_segments rs ON rs.session_id = rc.session_id
            LEFT JOIN study_lookup_history slh ON slh.document_id = d.document_id
            WHERE 1 = 0
            """;
        await command.ExecuteScalarAsync(cancellationToken);
        return true;
    }

    public async Task EnsureSchemaAsync(ILogger logger, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(connectionString)) return;
        try
        {
            if (await IsReadyAsync(cancellationToken)) return;
        }
        catch (MySqlException error) when (error.Number is 1146 or 1054)
        {
            // Missing table or column: run idempotent additive migrations below.
        }
        catch (MySqlException error)
        {
            logger.LogError(error, "Database readiness check failed during startup.");
            return;
        }

        try
        {
            await InitializeAsync(cancellationToken);
            logger.LogInformation("Applied embedded database migrations.");
        }
        catch (MySqlException error)
        {
            logger.LogError(error, "Automatic database migration failed during startup.");
        }
    }

    public async Task InitializeAsync(CancellationToken cancellationToken)
    {
        var assembly = typeof(ClassroomStore).Assembly;
        var migrations = assembly.GetManifestResourceNames()
            .Where(name => name.StartsWith("ILW.Migrations.", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal)
            .ToArray();
        if (migrations.Length == 0) throw new InvalidOperationException("No database migrations were published.");

        await using var connection = await OpenAsync(cancellationToken);
        foreach (var migration in migrations)
        {
            await using var stream = assembly.GetManifestResourceStream(migration)!;
            using var reader = new StreamReader(stream);
            await ExecuteAsync(connection, null, await reader.ReadToEndAsync(cancellationToken), cancellationToken);
        }
    }

    public async Task<WorkspaceLinks?> CreateAsync(Guid teacherId, Guid studentId, string? label, bool recordingEnabled,
        CancellationToken cancellationToken)
    {
        var workspace = Guid.NewGuid().ToString();
        var teacherToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var studentToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await using var connection = await OpenAsync(cancellationToken);
        var inserted = await ExecuteAsync(connection, null, """
            INSERT INTO workspaces
                (workspace_id, student_id, teacher_name, teacher_account_id, teacher_capability, student_capability,
                 teacher_invite_protected, student_invite_protected, created_at, label, cloud_recording_enabled)
            SELECT @workspace, s.student_id, t.display_name, t.account_id, @teacher, @studentToken,
                   @teacherInvite, @studentInvite, UTC_TIMESTAMP(6), @label, @recordingEnabled
            FROM accounts t JOIN accounts s ON s.account_id = @studentId AND s.role = 'student'
            WHERE t.account_id = @teacherId AND t.role = 'teacher'
            """, cancellationToken, ("@workspace", workspace), ("@studentId", studentId.ToString("D")), ("@teacherId", teacherId.ToString("D")),
            ("@teacher", Digest(teacherToken)), ("@studentToken", Digest(studentToken)), ("@label", (object?)label ?? DBNull.Value),
            ("@teacherInvite", teacherToken), ("@studentInvite", studentToken), ("@recordingEnabled", recordingEnabled));
        return inserted == 1 ? new(workspace, teacherToken, studentToken) : null;
    }

    public async Task<WorkspacePage> ListWorkspacesAsync(int page, string? search, string? status, CancellationToken cancellationToken)
    {
        const int pageSize = 25;
        await using var connection = await OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT w.workspace_id, w.teacher_name, t.username, s.display_name, a.username, w.created_at,
                   w.teacher_invite_protected, w.student_invite_protected, w.label, w.link_enabled, v.lesson_id, v.version, v.title
            FROM workspaces w
            JOIN students s ON s.student_id = w.student_id
            LEFT JOIN accounts t ON t.account_id = w.teacher_account_id
            LEFT JOIN accounts a ON a.student_id = w.student_id
            LEFT JOIN lesson_versions v ON v.lesson_id = w.lesson_id AND v.version = w.lesson_version
            WHERE (@status IS NULL OR w.link_enabled = @status)
              AND (@pattern IS NULL OR CONCAT_WS(' ', w.label, w.workspace_id, w.teacher_name, t.username, s.display_name, a.username)
                COLLATE utf8mb4_unicode_ci LIKE @pattern ESCAPE '=')
            ORDER BY w.created_at DESC, w.workspace_id DESC LIMIT @limit OFFSET @offset
            """;
        command.Parameters.AddWithValue("@limit", pageSize + 1);
        command.Parameters.AddWithValue("@offset", (long)(page - 1) * pageSize);
        command.Parameters.AddWithValue("@status", status is null ? DBNull.Value : status == "enabled");
        command.Parameters.AddWithValue("@pattern", string.IsNullOrWhiteSpace(search) ? DBNull.Value :
            $"%{search.Replace("=", "==").Replace("%", "=%").Replace("_", "=_")}%");
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var rows = new List<WorkspaceMapping>();
        while (rows.Count < pageSize && await reader.ReadAsync(cancellationToken))
        {
            var workspace = reader.GetGuid(0).ToString("D");
            rows.Add(new(workspace, reader.GetString(1), ReadOptional(reader, 2), reader.GetString(3),
                ReadOptional(reader, 4), DateTime.SpecifyKind(reader.GetDateTime(5), DateTimeKind.Utc),
                InvitePath(ReadOptional(reader, 6)), InvitePath(ReadOptional(reader, 7)),
                ReadOptional(reader, 8), reader.GetBoolean(9), ReadDocument(reader, 10)));
        }
        return new(rows, rows.Count == pageSize && await reader.ReadAsync(cancellationToken));
    }

    public async Task<bool> SetLinksEnabledAsync(Guid workspace, bool enabled, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        var id = workspace.ToString("D");
        if (await ExecuteAsync(connection, null, "UPDATE workspaces SET link_enabled = @enabled WHERE workspace_id = @id",
            cancellationToken, ("@id", id), ("@enabled", enabled)) != 0) return true;
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT 1 FROM workspaces WHERE workspace_id = @id";
        command.Parameters.AddWithValue("@id", id);
        return await command.ExecuteScalarAsync(cancellationToken) is not null;
    }

    public async Task<Membership?> FindAsync(string token, CancellationToken cancellationToken)
    {
        if (!IsInviteToken(token)) return null;
        await using var connection = await OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT w.workspace_id, IF(w.teacher_capability = @digest, 'teacher', 'student'), w.teacher_name, s.display_name, w.link_enabled,
                v.lesson_id, v.version, v.title, w.label
            FROM workspaces w JOIN students s ON s.student_id = w.student_id
            LEFT JOIN lesson_versions v ON v.lesson_id = w.lesson_id AND v.version = w.lesson_version
            WHERE w.teacher_capability = @digest OR w.student_capability = @digest
            """;
        command.Parameters.AddWithValue("@digest", Digest(token));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new(reader.GetGuid(0).ToString("D"), reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetBoolean(4), ReadDocument(reader, 5),
                reader.IsDBNull(8) ? null : reader.GetString(8))
            : null;
    }

    public async Task<string?> TutorModeAsync(Guid workspace, CancellationToken cancellation)
    {
        await using var connection = await OpenAsync(cancellation);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT tutor_mode FROM workspaces WHERE workspace_id = @workspace";
        command.Parameters.AddWithValue("@workspace", workspace.ToString("D"));
        return await command.ExecuteScalarAsync(cancellation) as string;
    }

    public async Task<bool> SetTutorModeAsync(Guid workspace, string mode, CancellationToken cancellation)
    {
        await using var connection = await OpenAsync(cancellation);
        return await ExecuteAsync(connection, null, "UPDATE workspaces SET tutor_mode = @mode WHERE workspace_id = @workspace",
            cancellation, ("@mode", mode), ("@workspace", workspace.ToString("D"))) != 0 ||
            await TutorModeAsync(workspace, cancellation) is not null;
    }

    private static LessonReference? ReadDocument(MySqlDataReader row, int index) =>
        row.IsDBNull(index) ? null : new(row.GetString(index), row.GetInt32(index + 1), row.GetString(index + 2));

    public async Task<IReadOnlyList<LessonReference>> DocumentsAsync(string workspace, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        using var query = connection.CreateCommand();
        query.CommandText = """
            SELECT d.document_id, v.lesson_id, v.version, v.title FROM workspace_documents d
            JOIN lesson_versions v ON v.lesson_id = d.lesson_id AND v.version = d.lesson_version
            WHERE d.workspace_id = @workspace ORDER BY v.title, v.version DESC, v.lesson_id
            """;
        query.Parameters.AddWithValue("@workspace", workspace);
        await using var reader = await query.ExecuteReaderAsync(cancellationToken);
        var result = new List<LessonReference>();
        while (await reader.ReadAsync(cancellationToken))
            result.Add(ReadDocument(reader, 1)! with { DocumentId = reader.GetGuid(0) });
        return result;
    }

    public async Task<long?> JoinAsync(string workspace, string session, string participant, string role,
        bool newSession, bool resumed, bool bothPresent, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        using (var command = connection.CreateCommand())
        {
            command.Transaction = transaction;
            command.CommandText = "SELECT link_enabled FROM workspaces WHERE workspace_id = @workspace FOR UPDATE";
            command.Parameters.AddWithValue("@workspace", workspace);
            if (!Convert.ToBoolean(await command.ExecuteScalarAsync(cancellationToken)))
                throw new HubException("This classroom link is disabled.");
        }
        if (newSession)
        {
            await ExecuteAsync(connection, transaction, """
                UPDATE participation p JOIN sessions s ON s.session_id = p.session_id
                SET p.left_at = UTC_TIMESTAMP(6)
                WHERE s.workspace_id = @workspace AND s.ended_at IS NULL AND p.left_at IS NULL;
                UPDATE sessions SET ended_at = UTC_TIMESTAMP(6) WHERE workspace_id = @workspace AND ended_at IS NULL;
                INSERT INTO sessions (session_id, workspace_id, created_at, tracks_paired_time)
                VALUES (@session, @workspace, UTC_TIMESTAMP(6), TRUE);
                """, cancellationToken, ("@workspace", workspace), ("@session", session));
        }

        if (resumed)
        {
            await ExecuteAsync(connection, transaction, """
                UPDATE participation SET last_joined_at = UTC_TIMESTAMP(6), left_at = NULL,
                    reconnect_count = reconnect_count + 1 WHERE participant_id = @participant
                """, cancellationToken, ("@participant", participant));
        }
        else
        {
            await ExecuteAsync(connection, transaction, """
                INSERT INTO participation (participant_id, session_id, role, joined_at, last_joined_at)
                VALUES (@participant, @session, @role, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))
                """, cancellationToken, ("@participant", participant), ("@session", session), ("@role", role));
        }

        long? lesson = null;
        if (bothPresent)
        {
            await ExecuteAsync(connection, transaction, "UPDATE sessions SET started_at = UTC_TIMESTAMP(6) WHERE session_id = @session AND started_at IS NULL",
                cancellationToken, ("@session", session));
            lesson = await LessonStore.StartPairAsync(connection, transaction, workspace, cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
        return lesson;
    }

    public async Task LeaveAsync(string participant, long? lesson, bool brokePair, bool bothLeft,
        DateTime observedAt, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        await ExecuteAsync(connection, transaction, "UPDATE participation SET left_at = @observed WHERE participant_id = @participant AND left_at IS NULL",
            cancellationToken, ("@participant", participant), ("@observed", observedAt));
        if (lesson is long lessonId)
        {
            if (brokePair) await LessonStore.EndPairAsync(connection, transaction, lessonId, observedAt, cancellationToken);
            if (bothLeft) await LessonStore.FinishLessonAsync(connection, transaction, lessonId, cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task EndAsync(string session, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        await ExecuteAsync(connection, transaction, """
            UPDATE participation SET left_at = UTC_TIMESTAMP(6) WHERE session_id = @session AND left_at IS NULL;
            UPDATE sessions SET ended_at = UTC_TIMESTAMP(6) WHERE session_id = @session AND ended_at IS NULL;
            """, cancellationToken, ("@session", session));
        await transaction.CommitAsync(cancellationToken);
    }

    internal async Task<MySqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(connectionString)) throw new InvalidOperationException("LearningDb is not configured.");
        var connection = new MySqlConnection(connectionString);
        try
        {
            await connection.OpenAsync(cancellationToken);
            return connection;
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }

    private static byte[] Digest(string token) => SHA256.HashData(Convert.FromHexString(token));

    private static bool IsInviteToken(string? token) => token is { Length: 64 } && token.All(char.IsAsciiHexDigit);

    private static string? InvitePath(string? savedToken) =>
        IsInviteToken(savedToken) ? $"/room#{savedToken}" : null;

    private static string? ReadOptional(MySqlDataReader reader, int index) =>
        reader.IsDBNull(index) ? null : reader.GetString(index);

    internal static async Task<int> ExecuteAsync(MySqlConnection connection, MySqlTransaction? transaction, string sql,
        CancellationToken cancellationToken, params (string Name, object Value)[] parameters)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = sql;
        foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
        return await command.ExecuteNonQueryAsync(cancellationToken);
    }
}
