using MySqlConnector;
using System.Text.Json.Serialization;

internal sealed record LessonHistoryRow(string Id, DateTime StartedAt, DateTime? EndedAt, long? PairedSeconds);
internal sealed record LessonHistoryPage(IReadOnlyList<LessonHistoryRow> Rows, bool HasMore);
internal sealed record MonthlyLessonRow(string WorkspaceId, string? Label, string TeacherName, string StudentName,
    long LessonCount, [property: JsonIgnore] long PairedMicroseconds,
    [property: JsonIgnore] string? TeacherId, [property: JsonIgnore] string StudentId,
    [property: JsonIgnore] string? TeacherCode, [property: JsonIgnore] string? StudentCode)
{
    public long PairedSeconds => PairedMicroseconds / 1_000_000;
}

internal sealed class LessonStore(ClassroomStore database)
{
    public const int GraceSeconds = 180;

    internal static async Task<long> StartPairAsync(MySqlConnection connection, MySqlTransaction transaction,
        string workspace, CancellationToken cancellationToken)
    {
        await ClassroomStore.ExecuteAsync(connection, transaction, """
            UPDATE paired_intervals p JOIN lessons l ON l.lesson_id = p.active_lesson_id
            SET p.ended_at = l.last_paired_at, p.active_lesson_id = NULL WHERE l.active_workspace_id = @workspace;
            UPDATE lessons SET ended_at = last_paired_at, active_workspace_id = NULL WHERE active_workspace_id = @workspace
                AND last_paired_at < TIMESTAMPADD(SECOND, -@grace, UTC_TIMESTAMP(6));
            INSERT INTO lessons (workspace_id, active_workspace_id, started_at, last_paired_at)
            VALUES (@workspace, @workspace, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))
            ON DUPLICATE KEY UPDATE last_paired_at = VALUES(last_paired_at);
            INSERT INTO paired_intervals (lesson_id, active_lesson_id, started_at)
            SELECT lesson_id, lesson_id, last_paired_at FROM lessons WHERE active_workspace_id = @workspace;
            """, cancellationToken, ("@workspace", workspace), ("@grace", GraceSeconds));
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT lesson_id FROM lessons WHERE active_workspace_id = @workspace";
        command.Parameters.AddWithValue("@workspace", workspace);
        return (long)(await command.ExecuteScalarAsync(cancellationToken))!;
    }

    internal static Task EndPairAsync(MySqlConnection connection, MySqlTransaction transaction, long lesson,
        DateTime observedAt, CancellationToken cancellationToken) =>
        ClassroomStore.ExecuteAsync(connection, transaction, """
            UPDATE lessons l JOIN paired_intervals p ON p.active_lesson_id = l.lesson_id
            SET l.last_paired_at = GREATEST(l.last_paired_at, @observed),
                p.ended_at = GREATEST(l.last_paired_at, @observed), p.active_lesson_id = NULL
            WHERE l.lesson_id = @lesson AND l.ended_at IS NULL;
            """, cancellationToken, ("@lesson", lesson), ("@observed", observedAt));

    internal static Task FinishLessonAsync(MySqlConnection connection, MySqlTransaction transaction, long lesson,
        CancellationToken cancellationToken) =>
        ClassroomStore.ExecuteAsync(connection, transaction, """
            UPDATE paired_intervals p JOIN lessons l ON l.lesson_id = p.active_lesson_id
            SET p.ended_at = l.last_paired_at, p.active_lesson_id = NULL WHERE l.lesson_id = @lesson;
            UPDATE lessons SET ended_at = last_paired_at, active_workspace_id = NULL
            WHERE lesson_id = @lesson AND ended_at IS NULL;
            """, cancellationToken, ("@lesson", lesson));

    public async Task CheckpointAsync(IReadOnlyList<long> lessons, DateTime observedAt, CancellationToken cancellationToken)
    {
        if (lessons.Count == 0) return;
        await using var connection = await database.OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        var parameters = lessons.Select((_, index) => "@lesson" + index).ToArray();
        command.CommandText = $"""
            UPDATE lessons l JOIN paired_intervals p ON p.active_lesson_id = l.lesson_id
            SET l.last_paired_at = GREATEST(l.last_paired_at, @observed)
            WHERE l.lesson_id IN ({string.Join(", ", parameters)}) AND l.ended_at IS NULL
            """;
        command.Parameters.AddWithValue("@observed", observedAt);
        for (var index = 0; index < parameters.Length; index++)
            command.Parameters.AddWithValue(parameters[index], lessons[index]);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    public async Task<LessonHistoryPage> HistoryAsync(Guid workspace, int page, CancellationToken cancellationToken)
    {
        const int pageSize = 25;
        await using var connection = await database.OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT history.id, history.started_at, history.ended_at, history.paired_seconds FROM (
                SELECT CAST(l.lesson_id AS CHAR) AS id, l.started_at,
                    COALESCE(l.ended_at, IF(l.last_paired_at < TIMESTAMPADD(SECOND, -@grace, UTC_TIMESTAMP(6)), l.last_paired_at, NULL)) AS ended_at,
                    SUM(TIMESTAMPDIFF(MICROSECOND, p.started_at, COALESCE(p.ended_at, l.last_paired_at))) DIV 1000000 AS paired_seconds
                FROM lessons l JOIN paired_intervals p ON p.lesson_id = l.lesson_id
                WHERE l.workspace_id = @workspace
                GROUP BY l.lesson_id, l.started_at, l.ended_at, l.last_paired_at
                UNION ALL
                SELECT session_id, started_at, ended_at, NULL FROM sessions
                WHERE workspace_id = @workspace AND NOT tracks_paired_time AND started_at IS NOT NULL
            ) history
            ORDER BY history.started_at DESC, history.id DESC LIMIT @limit OFFSET @offset
            """;
        command.Parameters.AddWithValue("@workspace", workspace.ToString("D"));
        command.Parameters.AddWithValue("@grace", GraceSeconds);
        command.Parameters.AddWithValue("@limit", pageSize + 1);
        command.Parameters.AddWithValue("@offset", (long)(page - 1) * pageSize);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var rows = new List<LessonHistoryRow>(pageSize);
        while (rows.Count < pageSize && await reader.ReadAsync(cancellationToken))
        {
            rows.Add(new(reader.GetString(0), Utc(reader.GetDateTime(1)),
                reader.IsDBNull(2) ? null : Utc(reader.GetDateTime(2)),
                reader.IsDBNull(3) ? null : reader.GetInt64(3)));
        }
        return new(rows, rows.Count == pageSize && await reader.ReadAsync(cancellationToken));
    }

    public async Task<IReadOnlyList<MonthlyLessonRow>> MonthlyAsync(DateTime from, DateTime until, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT w.workspace_id, w.label, w.teacher_name, s.display_name, COUNT(DISTINCT l.lesson_id),
                SUM(TIMESTAMPDIFF(MICROSECOND, GREATEST(p.started_at, @from),
                    LEAST(COALESCE(p.ended_at, l.last_paired_at), @until))),
                w.teacher_account_id, w.student_id, t.username, a.username
            FROM paired_intervals p
            JOIN lessons l ON l.lesson_id = p.lesson_id
            JOIN workspaces w ON w.workspace_id = l.workspace_id
            JOIN students s ON s.student_id = w.student_id
            LEFT JOIN accounts t ON t.account_id = w.teacher_account_id
            LEFT JOIN accounts a ON a.account_id = w.student_id
            WHERE p.started_at < @until AND COALESCE(p.ended_at, l.last_paired_at) > @from
              AND COALESCE(p.ended_at, l.last_paired_at) > p.started_at
            GROUP BY w.workspace_id, w.label, w.teacher_name, s.display_name, w.teacher_account_id, w.student_id, t.username, a.username
            ORDER BY w.teacher_name, s.display_name, w.label, w.workspace_id
            """;
        command.Parameters.AddWithValue("@from", from);
        command.Parameters.AddWithValue("@until", until);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var rows = new List<MonthlyLessonRow>();
        while (await reader.ReadAsync(cancellationToken))
        {
            rows.Add(new(reader.GetGuid(0).ToString("D"), reader.IsDBNull(1) ? null : reader.GetString(1),
                reader.GetString(2), reader.GetString(3), reader.GetInt64(4), reader.GetInt64(5),
                reader.IsDBNull(6) ? null : reader.GetGuid(6).ToString("D"), reader.GetGuid(7).ToString("D"),
                reader.IsDBNull(8) ? null : reader.GetString(8), reader.IsDBNull(9) ? null : reader.GetString(9)));
        }
        return rows;
    }

    private static DateTime Utc(DateTime date) => DateTime.SpecifyKind(date, DateTimeKind.Utc);
}
