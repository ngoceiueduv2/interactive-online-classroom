using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed record LearningOperation(
    [property: JsonRequired] int SchemaVersion,
    [property: JsonRequired] Guid WorkspaceId,
    [property: JsonRequired] Guid SessionId,
    [property: JsonRequired] Guid OperationId,
    [property: JsonRequired] long ExpectedObjectRevision,
    [property: JsonRequired] string Kind,
    [property: JsonRequired] JsonElement Payload,
    Guid? DocumentId = null);
internal sealed record LearningObject(string Kind, string Id, string? PageId, string AuthorRole, long Revision,
    bool Deleted, JsonElement Payload);
internal sealed record OperationResult(string Status, long WorkspaceRevision, Guid OperationId, LearningObject? Value);
internal sealed record LearningSnapshot(LessonReference? Lesson, long WorkspaceRevision, string? PageId,
    IReadOnlyList<LearningObject> Objects, long? NextAfter);

internal sealed partial class LearningStore(ClassroomStore database, LessonCatalog catalog, LessonRubrics rubrics)
{
    private static readonly string[] tables = ["responses", "reviews", "annotations", "notes"];
    private static readonly string snapshotQuery = string.Join(" UNION ALL ", tables.Select(table => $"""
        SELECT object_id, page_id, author_role, payload, revision, deleted, '{table}' AS kind FROM {table}
        WHERE workspace_id = @workspace AND revision > @after AND (page_id = @page OR page_id IS NULL) AND NOT deleted
        """)) + " ORDER BY revision LIMIT @limit";
    private static readonly JsonSerializerOptions json = new(JsonSerializerDefaults.Web);

    public async Task<string> PinLessonAsync(Guid workspace, string id, int version, CancellationToken cancellationToken, bool additional = false)
    {
        var package = await catalog.ReadAsync(id, version, cancellationToken);
        if (package is null) return "missing";
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        var key = workspace.ToString("D");
        using var lockRoom = connection.CreateCommand();
        lockRoom.Transaction = transaction;
        lockRoom.CommandText = "SELECT workspace_id FROM workspaces WHERE workspace_id = @workspace FOR UPDATE";
        lockRoom.Parameters.AddWithValue("@workspace", key);
        if (await lockRoom.ExecuteScalarAsync(cancellationToken) is null) return "missing";
        var first = await ReadDocumentAsync(connection, transaction, key, key, false, cancellationToken);
        if (first is not null && !additional)
            return first.Lesson.Id == id && first.Lesson.Version == version && first.Hash.SequenceEqual(package.Hash) ? "bound" : "conflict";

        await ClassroomStore.ExecuteAsync(connection, transaction, """
            INSERT INTO lesson_versions (lesson_id, version, title, metadata_hash)
            VALUES (@lesson, @version, @title, @hash)
            ON DUPLICATE KEY UPDATE lesson_id = VALUES(lesson_id);
            """, cancellationToken, ("@lesson", id), ("@version", version), ("@title", package.Reference.Title),
            ("@hash", package.Hash));
        using (var command = connection.CreateCommand())
        {
            command.Transaction = transaction;
            command.CommandText = "SELECT metadata_hash FROM lesson_versions WHERE lesson_id = @lesson AND version = @version";
            command.Parameters.AddWithValue("@lesson", id);
            command.Parameters.AddWithValue("@version", version);
            if (await command.ExecuteScalarAsync(cancellationToken) is not byte[] hash || !hash.SequenceEqual(package.Hash))
                return "conflict";
        }
        await ClassroomStore.ExecuteAsync(connection, transaction, """
            INSERT INTO workspace_documents (document_id, workspace_id, lesson_id, lesson_version)
            VALUES (@document, @workspace, @lesson, @version)
            ON DUPLICATE KEY UPDATE document_id = document_id;
            """, cancellationToken, ("@workspace", key), ("@lesson", id), ("@version", version),
            ("@document", first is null ? key : Guid.NewGuid().ToString("D")));
        if (first is null)
            await ClassroomStore.ExecuteAsync(connection, transaction, """
                UPDATE workspaces SET lesson_id = @lesson, lesson_version = @version, state_revision = 1
                WHERE workspace_id = @workspace
                """, cancellationToken, ("@workspace", key), ("@lesson", id), ("@version", version));
        await transaction.CommitAsync(cancellationToken);
        return "bound";
    }

    public async Task<LearningSnapshot> SnapshotAsync(string workspaceId, string? pageId, long after, CancellationToken cancellationToken,
        Guid? documentId = null)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        var scope = documentId?.ToString("D") ?? workspaceId;
        var workspace = await ReadDocumentAsync(connection, transaction, workspaceId, scope, false, cancellationToken);
        if (workspace is null)
            return documentId is null ? new(null, 0, null, [], null) : throw new HubException("Invalid classroom document.");
        var package = await RequirePackageAsync(workspace, cancellationToken);
        pageId ??= package.Pages[0];
        if (!package.Pages.Contains(pageId, StringComparer.Ordinal)) throw new HubException("Invalid lesson page.");

        const int size = 100;
        var objects = new List<LearningObject>(size);
        long? next = null;
        using (var command = connection.CreateCommand())
        {
            command.Transaction = transaction;
            command.CommandText = snapshotQuery;
            command.Parameters.AddWithValue("@workspace", scope);
            command.Parameters.AddWithValue("@page", pageId);
            command.Parameters.AddWithValue("@limit", size + 1);
            command.Parameters.AddWithValue("@after", after);
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (objects.Count < size && await reader.ReadAsync(cancellationToken))
                objects.Add(ReadObject(reader.GetString(6), reader));
            if (objects.Count == size && await reader.ReadAsync(cancellationToken)) next = objects[^1].Revision;
        }
        await transaction.CommitAsync(cancellationToken);
        return new(workspace.Lesson, workspace.Revision, pageId, objects, next);
    }

    public async Task<OperationResult> ApplyAsync(RoomMember member, LearningOperation operation, CancellationToken cancellationToken)
    {
        if (operation.SchemaVersion != 1 || operation.OperationId == Guid.Empty ||
            operation.WorkspaceId.ToString("D") != member.WorkspaceId || operation.SessionId.ToString("D") != member.SessionId ||
            operation.ExpectedObjectRevision < 0 || operation.Payload.ValueKind != JsonValueKind.Object ||
            Encoding.UTF8.GetByteCount(operation.Payload.GetRawText()) > 16 * 1024)
            throw new HubException("Invalid learning operation.");

        var fingerprint = SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new
        {
            operation.Kind, operation.ExpectedObjectRevision, operation.Payload
        }, json));
        var operationId = operation.OperationId.ToString("D");
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        var scope = operation.DocumentId?.ToString("D") ?? member.WorkspaceId;
        var workspace = await ReadDocumentAsync(connection, transaction, member.WorkspaceId, scope, true, cancellationToken)
            ?? throw new HubException("Invalid classroom document.");

        var previous = await FindOperationAsync(connection, transaction, scope, member.Role, operationId, fingerprint, cancellationToken);
        if (previous is not null) return previous;

        var package = await RequirePackageAsync(workspace, cancellationToken);
        var change = LearningValidation.Validate(operation, member.Role, package);
        LearningObject? existing;
        using (var command = ObjectQuery(connection, transaction, change.Table, scope, "AND object_id = @id"))
        {
            command.Parameters.AddWithValue("@id", change.Id);
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            existing = await reader.ReadAsync(cancellationToken) ? ReadObject(change.Table, reader) : null;
        }
        if (existing is not null && existing.AuthorRole != member.Role) throw new HubException("This object belongs to the other role.");
        if ((existing?.Revision ?? 0) != operation.ExpectedObjectRevision || existing?.Deleted == true ||
            (change.Delete && existing is null))
            return new("conflict", workspace.Revision, operation.OperationId, existing);
        if (change.Table == "annotations" && existing is not null && !change.Delete &&
            (change.PageId != existing.PageId || change.Payload.GetProperty("kind").GetString() != "text" ||
                existing.Payload.GetProperty("kind").GetString() != "text"))
            throw new HubException("Such annotations must be erased and redrawn.");
        if (change.Table == "responses" && package.Fields[change.Id].Type == "ink" &&
            change.Payload.GetProperty("value").ValueKind == JsonValueKind.Array)
            await VerifyInkAsync(connection, transaction, scope, change, cancellationToken);

        var next = workspace.Revision + 1;
        var value = new LearningObject(change.Table, change.Id, change.Delete ? existing!.PageId : change.PageId, member.Role,
            next, change.Delete, change.Delete ? existing!.Payload : change.Payload);
        await ClassroomStore.ExecuteAsync(connection, transaction, $"""
            INSERT INTO {change.Table} (workspace_id, object_id, page_id, author_role, payload, revision, deleted)
            VALUES (@workspace, @id, @page, @role, @payload, @revision, @deleted)
            ON DUPLICATE KEY UPDATE page_id = VALUES(page_id), payload = VALUES(payload),
                revision = VALUES(revision), deleted = VALUES(deleted);
            UPDATE workspace_documents SET state_revision = @revision WHERE document_id = @workspace;
            INSERT INTO applied_operations (workspace_id, operation_id, actor_role, fingerprint, workspace_revision, committed_object)
            VALUES (@workspace, @operation, @role, @fingerprint, @revision, @committed);
            """, cancellationToken, ("@workspace", scope), ("@id", value.Id),
            ("@page", (object?)value.PageId ?? DBNull.Value), ("@role", value.AuthorRole), ("@payload", value.Payload.GetRawText()),
            ("@revision", next), ("@deleted", value.Deleted), ("@operation", operationId), ("@fingerprint", fingerprint),
            ("@committed", JsonSerializer.Serialize(value, json)));
        if (next % 256 == 0)
            await ClassroomStore.ExecuteAsync(connection, transaction, """
                DELETE FROM applied_operations WHERE workspace_id = @workspace AND workspace_revision < @floor
                    AND applied_at < UTC_TIMESTAMP(6) - INTERVAL 7 DAY
                """, cancellationToken, ("@workspace", scope), ("@floor", next - 4096));
        await transaction.CommitAsync(cancellationToken);
        return new("committed", next, operation.OperationId, value);
    }

    public async Task<LessonAssessment?> GradeAsync(RoomMember member, Guid documentId, CancellationToken cancellationToken,
        string? pageId = null, string? exerciseId = null)
    {
        if (exerciseId is null && member.Role != "teacher") throw new HubException("Only the teacher checks saved work.");
        var scope = documentId.ToString("D");
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        var workspace = await ReadDocumentAsync(connection, transaction, member.WorkspaceId, scope, false, cancellationToken)
            ?? throw new HubException("Invalid classroom document.");
        var package = await RequirePackageAsync(workspace, cancellationToken);
        if (exerciseId is not null)
        {
            var exercise = await ReadExerciseAsync(connection, transaction, scope, package, pageId!, exerciseId, cancellationToken);
            var checkedWork = await rubrics.AssessAsync(package, workspace.Revision, exercise.Responses, cancellationToken, exercise.Fields);
            if (checkedWork is not null && member.SoloStudy)
                await RecordCheckAsync(connection, transaction, scope, pageId!, exerciseId, exercise, checkedWork, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return checkedWork;
        }
        var responses = new Dictionary<string, JsonElement>(StringComparer.Ordinal);
        using (var command = ObjectQuery(connection, transaction, "responses", scope, "AND NOT deleted AND author_role = 'student'"))
        {
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            while (await reader.ReadAsync(cancellationToken))
            {
                var response = ReadObject("responses", reader);
                responses.Add(response.Id, response.Payload.GetProperty("value"));
            }
        }
        await transaction.CommitAsync(cancellationToken);
        return await rubrics.AssessAsync(package, workspace.Revision, responses, cancellationToken);
    }

    private static async Task VerifyInkAsync(MySqlConnection connection, MySqlTransaction transaction, string workspace,
        ValidatedChange response, CancellationToken cancellationToken)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        var strokes = response.Payload.GetProperty("value").EnumerateArray().Select(item => item.GetGuid().ToString("D")).ToArray();
        if (strokes.Length == 0) return;
        var parameters = strokes.Select((id, index) => "@stroke" + index).ToArray();
        command.CommandText = $"""
            SELECT COUNT(*) FROM annotations WHERE workspace_id = @workspace AND page_id = @page
                AND author_role = 'student' AND NOT deleted AND JSON_VALUE(payload, '$.fieldId') = @field
                AND object_id IN ({string.Join(", ", parameters)})
            """;
        command.Parameters.AddWithValue("@workspace", workspace);
        command.Parameters.AddWithValue("@page", response.PageId);
        command.Parameters.AddWithValue("@field", response.Id);
        for (var index = 0; index < strokes.Length; index++) command.Parameters.AddWithValue(parameters[index], strokes[index]);
        if (Convert.ToInt64(await command.ExecuteScalarAsync(cancellationToken)) != strokes.Length)
            throw new HubException("Ink references must belong to this field.");
    }

    private async Task<LessonIndex> RequirePackageAsync(Workspace workspace, CancellationToken cancellationToken)
    {
        var lesson = workspace.Lesson;
        var index = await catalog.ReadAsync(lesson.Id, lesson.Version, cancellationToken);
        if (index is null || !index.Hash.SequenceEqual(workspace.Hash)) throw new HubException("Assigned lesson content is unavailable.");
        return index;
    }

    private static async Task<OperationResult?> FindOperationAsync(MySqlConnection connection, MySqlTransaction transaction,
        string scope, string role, string operationId, byte[] fingerprint, CancellationToken cancellationToken)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            SELECT actor_role, fingerprint, workspace_revision, committed_object FROM applied_operations
            WHERE workspace_id = @workspace AND operation_id = @operation
            """;
        command.Parameters.AddWithValue("@workspace", scope);
        command.Parameters.AddWithValue("@operation", operationId);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        if (reader.GetString(0) != role || !reader.GetFieldValue<byte[]>(1).SequenceEqual(fingerprint))
            throw new HubException("This operation ID was already used.");
        return new("duplicate", reader.GetInt64(2), Guid.Parse(operationId),
            JsonSerializer.Deserialize<LearningObject>(reader.GetString(3), json));
    }

    private static async Task<Workspace?> ReadDocumentAsync(MySqlConnection connection, MySqlTransaction transaction,
        string workspace, string documentId, bool forUpdate, CancellationToken cancellationToken)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.Parameters.AddWithValue("@workspace", workspace);
        command.Parameters.AddWithValue("@document", documentId);
        command.CommandText = """
            SELECT d.state_revision, v.lesson_id, v.version, v.title, v.metadata_hash, d.document_id
            FROM workspace_documents d JOIN lesson_versions v ON v.lesson_id = d.lesson_id AND v.version = d.lesson_version
            WHERE d.workspace_id = @workspace AND d.document_id = @document
            """ + (forUpdate ? " FOR UPDATE" : "");
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        return new(reader.GetInt64(0), new(reader.GetString(1), reader.GetInt32(2), reader.GetString(3))
            { DocumentId = reader.GetGuid(5) }, reader.GetFieldValue<byte[]>(4));
    }

    private static MySqlCommand ObjectQuery(MySqlConnection connection, MySqlTransaction transaction, string table,
        string workspace, string filter)
    {
        var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = $"SELECT object_id, page_id, author_role, payload, revision, deleted FROM {table} WHERE workspace_id = @workspace {filter}";
        command.Parameters.AddWithValue("@workspace", workspace);
        return command;
    }

    private static LearningObject ReadObject(string table, MySqlDataReader reader) =>
        new(table, reader.GetString(0), reader.IsDBNull(1) ? null : reader.GetString(1), reader.GetString(2), reader.GetInt64(4),
            reader.GetBoolean(5), JsonSerializer.Deserialize<JsonElement>(reader.GetString(3)));

    private sealed record Workspace(long Revision, LessonReference Lesson, byte[] Hash);
}
