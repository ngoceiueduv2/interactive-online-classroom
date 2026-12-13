using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed record StudyReview(long Revision, IReadOnlyList<StudyAnswer> Answers);
internal sealed record StudyHistoryRow(string PageId, string ExerciseId, int Checks, int Complete,
    int IndependentCorrect, int IndependentTotal, int AssistedCorrect, int AssistedTotal, int TransferCorrect, int TransferTotal)
{
    public string? Skill { get; init; }
    public string? QuestionId { get; init; }
}
internal sealed record StudyHistory(string Period, IReadOnlyList<StudyHistoryRow> Exercises);
internal sealed record StudyCard(string Id, string PageId, string Note, string Example, int Step, DateTime DueAt);
internal sealed record ReadingLookupHistoryRow(
    string PageId,
    string ControlId,
    string Kind,
    string TargetRef,
    string Label,
    int OpenCount,
    int AudioReplayCount,
    int ViRevealCount,
    int LastDwellMs,
    DateTime LastOpenedAt);

internal sealed partial class LearningStore
{
    private sealed record StudyExercise(IReadOnlySet<string> Fields, Dictionary<string, JsonElement> Responses,
        byte[] Fingerprint, bool Complete);

    private static async Task<StudyExercise> ReadExerciseAsync(MySqlConnection connection, MySqlTransaction transaction,
        string scope, LessonIndex package, string pageId, string exerciseId, CancellationToken cancellation)
    {
        if (!package.Exercises.TryGetValue((pageId, exerciseId), out var fields))
            throw new HubException("Invalid exercise in this document.");
        var values = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        var revisions = new Dictionary<string, long>(StringComparer.Ordinal);
        using var command = ObjectQuery(connection, transaction, "responses", scope, "AND author_role = 'student' AND page_id = @page");
        command.Parameters.AddWithValue("@page", pageId);
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        while (await reader.ReadAsync(cancellation))
        {
            var item = ReadObject("responses", reader);
            if (!fields.Contains(item.Id)) continue;
            revisions.Add(item.Id, item.Revision);
            if (!item.Deleted) values.Add(item.Id, item.Payload.GetProperty("value"));
        }
        var version = string.Join('\n', fields.Order(StringComparer.Ordinal)
            .Select(id => FormattableString.Invariant($"{id}:{revisions.GetValueOrDefault(id)}")));
        var complete = fields.All(id => values.GetValueOrDefault(id) switch
        {
            { ValueKind: JsonValueKind.String } value => !string.IsNullOrWhiteSpace(value.GetString()),
            { ValueKind: JsonValueKind.Array } value => value.GetArrayLength() > 0,
            _ => false
        });
        return new(fields, values, SHA256.HashData(Encoding.UTF8.GetBytes(version)), complete);
    }

    private static async Task RecordCheckAsync(MySqlConnection connection, MySqlTransaction transaction, string scope,
        string pageId, string exerciseId, StudyExercise exercise, LessonAssessment work, CancellationToken cancellation)
    {
        var complete = exercise.Complete && work.Answers.Count == exercise.Fields.Count;
        await ClassroomStore.ExecuteAsync(connection, transaction, """
            INSERT INTO exercise_check_events
              (document_id, page_id, exercise_id, response_version, completed, assisted, correct_count, gradable_count)
            VALUES (@document, @page, @exercise, @version, @complete, EXISTS (
              SELECT 1 FROM study_exercise_aids WHERE document_id = @document AND page_id = @page AND exercise_id = @exercise
            ), @correct, @gradable)
            ON DUPLICATE KEY UPDATE completed = completed
            """, cancellation, ("@document", scope), ("@page", pageId), ("@exercise", exerciseId),
            ("@version", exercise.Fingerprint), ("@complete", complete),
            ("@correct", work.Answers.Count(answer => answer.Status == "correct")),
            ("@gradable", work.Answers.Count(answer => answer.Status is "correct" or "incorrect")));
    }

    public async Task<StudyReview?> RevealAsync(RoomMember member, Guid documentId, string pageId, string exerciseId,
        CancellationToken cancellation, bool includeAnswers = true)
    {
        var scope = documentId.ToString("D");
        await using var connection = await database.OpenAsync(cancellation);
        await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellation);
        var workspace = await ReadDocumentAsync(connection, transaction, member.WorkspaceId, scope, false, cancellation)
            ?? throw new HubException("Invalid classroom document.");
        var package = await RequirePackageAsync(workspace, cancellation);
        var exercise = await ReadExerciseAsync(connection, transaction, scope, package, pageId, exerciseId, cancellation);
        if (!exercise.Complete) return null;
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            SELECT 1 FROM exercise_check_events WHERE document_id = @document AND page_id = @page
              AND exercise_id = @exercise AND response_version = @version AND completed
            """;
        command.Parameters.AddWithValue("@document", scope);
        command.Parameters.AddWithValue("@page", pageId);
        command.Parameters.AddWithValue("@exercise", exerciseId);
        command.Parameters.AddWithValue("@version", exercise.Fingerprint);
        if (await command.ExecuteScalarAsync(cancellation) is null) return null;
        if (!includeAnswers) return new(workspace.Revision, []);
        var answers = await rubrics.ReadStudyAnswersAsync(package, exercise.Fields, cancellation);
        await transaction.CommitAsync(cancellation);
        return answers.Count > 0 ? new(workspace.Revision, answers) : null;
    }

    public async Task RecordStudyAidAsync(LessonReference lesson, string pageId, string exerciseId, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        await ClassroomStore.ExecuteAsync(connection, null, """
            INSERT INTO study_exercise_aids (document_id, page_id, exercise_id)
            VALUES (@document, @page, @exercise) ON DUPLICATE KEY UPDATE exercise_id = exercise_id
            """, cancellation, ("@document", lesson.DocumentId!.Value.ToString("D")), ("@page", pageId), ("@exercise", exerciseId));
    }

    public async Task<StudyHistory> StudyHistoryAsync(LessonReference lesson, string? month, CancellationToken cancellation)
    {
        var from = DateTime.MinValue;
        var before = DateTime.MaxValue;
        if (month is not null)
        {
            if (!DateTime.TryParseExact(month, "yyyy-MM", CultureInfo.InvariantCulture, DateTimeStyles.None, out var local) ||
                local.Year is < 2000 or > 2100) throw new HubException("Invalid study month.");
            from = local.AddHours(-7);
            before = local.AddMonths(1).AddHours(-7);
        }
        await using var connection = await database.OpenAsync(cancellation);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT page_id, exercise_id, SUM(checks), SUM(complete),
              SUM(independent_correct), SUM(independent_total), SUM(assisted_correct), SUM(assisted_total),
              SUM(transfer_correct), SUM(transfer_total)
            FROM (
              SELECT page_id, exercise_id, 1 AS checks, completed AS complete,
                IF(assisted, 0, correct_count) AS independent_correct, IF(assisted, 0, gradable_count) AS independent_total,
                IF(assisted, correct_count, 0) AS assisted_correct, IF(assisted, gradable_count, 0) AS assisted_total,
                0 AS transfer_correct, 0 AS transfer_total, checked_at AS observed
              FROM exercise_check_events
              WHERE document_id = @document AND (@all OR (checked_at >= @from AND checked_at < @before))
              UNION ALL
              SELECT page_id, exercise_id, 0, 0, 0, 0, 0, 0, correct, 1, tried_at
              FROM study_transfer_events
              WHERE document_id = @document AND (@all OR (tried_at >= @from AND tried_at < @before))
            ) results
            GROUP BY page_id, exercise_id ORDER BY MAX(observed) DESC, page_id, exercise_id LIMIT 500
            """;
        command.Parameters.AddWithValue("@document", lesson.DocumentId!.Value.ToString("D"));
        command.Parameters.AddWithValue("@all", month is null);
        command.Parameters.AddWithValue("@from", month is null ? DBNull.Value : from);
        command.Parameters.AddWithValue("@before", month is null ? DBNull.Value : before);
        var rows = new List<StudyHistoryRow>();
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        while (await reader.ReadAsync(cancellation))
            rows.Add(new(reader.GetString(0), reader.GetString(1), reader.GetInt32(2), reader.GetInt32(3),
                reader.GetInt32(4), reader.GetInt32(5), reader.GetInt32(6), reader.GetInt32(7),
                reader.GetInt32(8), reader.GetInt32(9)));
        return new(month ?? "all", rows);
    }

    public async Task SaveTransferAsync(LessonReference lesson, string pageId, string exerciseId, bool correct,
        CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        await ClassroomStore.ExecuteAsync(connection, null, """
            INSERT INTO study_transfer_events (document_id, page_id, exercise_id, correct)
            VALUES (@document, @page, @exercise, @correct) ON DUPLICATE KEY UPDATE correct = correct
            """, cancellation, ("@document", lesson.DocumentId!.Value.ToString("D")), ("@page", pageId),
            ("@exercise", exerciseId), ("@correct", correct));
    }

    public async Task<IReadOnlyList<StudyCard>> StudyCardsAsync(LessonReference lesson, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT LOWER(HEX(card_id)), page_id, rule_note, example_en, review_step, due_at
            FROM study_review_cards WHERE document_id = @document ORDER BY due_at, card_id LIMIT 100
            """;
        command.Parameters.AddWithValue("@document", lesson.DocumentId!.Value.ToString("D"));
        var cards = new List<StudyCard>();
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        while (await reader.ReadAsync(cancellation))
            cards.Add(new(reader.GetString(0), reader.GetString(1), reader.GetString(2), reader.GetString(3),
                reader.GetInt32(4), DateTime.SpecifyKind(reader.GetDateTime(5), DateTimeKind.Utc)));
        return cards;
    }

    public async Task SaveStudyCardAsync(LessonReference lesson, string pageId, string note, string example, CancellationToken cancellation)
    {
        var key = SHA256.HashData(Encoding.UTF8.GetBytes(pageId + "\n" + note + "\n" + example));
        await using var connection = await database.OpenAsync(cancellation);
        await ClassroomStore.ExecuteAsync(connection, null, """
            INSERT INTO study_review_cards (document_id, card_id, page_id, rule_note, example_en, due_at)
            VALUES (@document, @key, @page, @note, @example, UTC_TIMESTAMP(6) + INTERVAL 1 DAY)
            ON DUPLICATE KEY UPDATE card_id = card_id
            """, cancellation, ("@document", lesson.DocumentId!.Value.ToString("D")), ("@key", key),
            ("@page", pageId), ("@note", note), ("@example", example));
    }

    public async Task RateStudyCardAsync(LessonReference lesson, byte[] key, bool remembered, CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        await ClassroomStore.ExecuteAsync(connection, null, """
            UPDATE study_review_cards
            SET due_at = TIMESTAMPADD(DAY, IF(@remembered, ELT(LEAST(review_step + 2, 5), 1, 3, 7, 21, 45), 1), UTC_TIMESTAMP(6)),
                review_step = IF(@remembered, LEAST(review_step + 1, 4), 0)
            WHERE document_id = @document AND card_id = @key AND due_at <= UTC_TIMESTAMP(6)
            """, cancellation, ("@document", lesson.DocumentId!.Value.ToString("D")), ("@key", key), ("@remembered", remembered));
    }

    public async Task RecordReadingLookupAsync(
        LessonReference lesson,
        SpatialControlRef control,
        bool audioReplay,
        CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        await ClassroomStore.ExecuteAsync(connection, null, """
            INSERT INTO study_lookup_history
              (document_id, page_id, control_id, control_kind, target_ref, open_count, audio_replay_count, vi_reveal_count, last_dwell_ms, first_opened_at, last_opened_at)
            VALUES
              (@document, @page, @control, @kind, @target, IF(@replay, 0, 1), IF(@replay, 1, 0), 0, 0, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))
            ON DUPLICATE KEY UPDATE
              open_count = LEAST(65535, open_count + IF(@replay, 0, 1)),
              audio_replay_count = LEAST(65535, audio_replay_count + IF(@replay, 1, 0)),
              last_opened_at = UTC_TIMESTAMP(6)
            """, cancellation,
            ("@document", lesson.DocumentId!.Value.ToString("D")),
            ("@page", control.PageId),
            ("@control", control.ControlId),
            ("@kind", control.Kind),
            ("@target", control.TargetRefId),
            ("@replay", audioReplay));
    }

    public async Task RecordVietnameseRevealAsync(
        LessonReference lesson,
        SpatialControlRef control,
        int dwellMs,
        CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        await ClassroomStore.ExecuteAsync(connection, null, """
            INSERT INTO study_lookup_history
              (document_id, page_id, control_id, control_kind, target_ref, open_count, audio_replay_count, vi_reveal_count, last_dwell_ms, first_opened_at, last_opened_at)
            VALUES
              (@document, @page, @control, @kind, @target, 1, 0, 1, @dwell, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))
            ON DUPLICATE KEY UPDATE
              vi_reveal_count = LEAST(65535, vi_reveal_count + 1),
              last_dwell_ms = @dwell,
              last_opened_at = UTC_TIMESTAMP(6)
            """, cancellation,
            ("@document", lesson.DocumentId!.Value.ToString("D")),
            ("@page", control.PageId),
            ("@control", control.ControlId),
            ("@kind", control.Kind),
            ("@target", control.TargetRefId),
            ("@dwell", Math.Clamp(dwellMs, 0, 3_600_000)));
    }

    public async Task<IReadOnlyList<ReadingLookupHistoryRow>> ReadLookupHistoryAsync(
        LessonReference lesson,
        LessonIndex? index,
        CancellationToken cancellation)
    {
        await using var connection = await database.OpenAsync(cancellation);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT page_id, control_id, control_kind, target_ref, open_count, audio_replay_count, vi_reveal_count, last_dwell_ms, last_opened_at
            FROM study_lookup_history
            WHERE document_id = @document
            ORDER BY last_opened_at DESC, page_id, control_id
            LIMIT 200
            """;
        command.Parameters.AddWithValue("@document", lesson.DocumentId!.Value.ToString("D"));
        var rows = new List<ReadingLookupHistoryRow>();
        await using var reader = await command.ExecuteReaderAsync(cancellation);
        while (await reader.ReadAsync(cancellation))
        {
            var pageId = reader.GetString(0);
            var controlId = reader.GetString(1);
            var kind = reader.GetString(2);
            var targetRef = reader.GetString(3);
            var label = index?.SpatialControls.GetValueOrDefault((pageId, controlId))?.Label ?? targetRef;
            rows.Add(new ReadingLookupHistoryRow(
                pageId,
                controlId,
                kind,
                targetRef,
                label,
                reader.GetInt32(4),
                reader.GetInt32(5),
                reader.GetInt32(6),
                reader.GetInt32(7),
                DateTime.SpecifyKind(reader.GetDateTime(8), DateTimeKind.Utc)));
        }
        return rows;
    }
}
