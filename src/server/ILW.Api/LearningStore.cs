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
    [property: JsonRequired] JsonElement Payload);
internal sealed record LearningObject(string Kind, string Id, string? PageId, string AuthorRole, long Revision,
    bool Deleted, JsonElement Payload);
internal sealed record OperationResult(string Status, long WorkspaceRevision, Guid OperationId, LearningObject? Value);
internal sealed record LearningSnapshot(LessonReference? Lesson, long WorkspaceRevision, string? PageId,
    IReadOnlyList<LearningObject> Objects, long? NextAfter);

internal sealed class LearningStore(ClassroomStore database, LessonCatalog catalog)
{
    private static readonly string[] tables = ["responses", "reviews", "annotations", "notes"];
    private static readonly string snapshotQuery = string.Join(" UNION ALL ", tables.Select(table => $"""
        SELECT object_id, page_id, author_role, payload, revision, deleted, '{table}' AS kind FROM {table}
        WHERE workspace_id = @workspace AND revision > @after AND (page_id = @page OR page_id IS NULL) AND NOT deleted
        """)) + " ORDER BY revision LIMIT @limit";
    private static readonly JsonSerializerOptions json = new(JsonSerializerDefaults.Web);

    public async Task<string> PinLessonAsync(Guid workspace, string id, int version, CancellationToken cancellationToken)
    {
        var package = await catalog.ReadAsync(id, version, cancellationToken);
        if (package is null) return "missing";
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        var key = workspace.ToString("D");
        var current = await ReadWorkspaceAsync(connection, transaction, key, lockWorkspace: true, cancellationToken);
        if (current is null) return "missing";
        if (current.Lesson is not null)
            return current.Lesson == package.Reference && current.Hash!.SequenceEqual(package.Hash) ? "bound" : "conflict";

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
            UPDATE workspaces SET lesson_id = @lesson, lesson_version = @version, state_revision = state_revision + 1
            WHERE workspace_id = @workspace
            """, cancellationToken, ("@workspace", key), ("@lesson", id), ("@version", version));
        await transaction.CommitAsync(cancellationToken);
        return "bound";
    }

    public async Task<LearningSnapshot> SnapshotAsync(string workspaceId, string? pageId, long after, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        var workspace = await ReadWorkspaceAsync(connection, transaction, workspaceId, false, cancellationToken)
            ?? throw new HubException("Workspace is unavailable.");
        if (workspace.Lesson is null) return new(null, workspace.Revision, null, [], null);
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
            command.Parameters.AddWithValue("@workspace", workspaceId);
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
        var workspace = await ReadWorkspaceAsync(connection, transaction, member.WorkspaceId, true, cancellationToken);
        if (workspace?.Lesson is null) throw new HubException("No lesson is assigned to this class.");

        var previous = await FindOperationAsync(connection, transaction, member, operationId, fingerprint, cancellationToken);
        if (previous is not null) return previous;

        var package = await RequirePackageAsync(workspace, cancellationToken);
        var change = LearningValidation.Validate(operation, member.Role, package);
        LearningObject? existing;
        using (var command = ObjectQuery(connection, transaction, change.Table, member.WorkspaceId, "AND object_id = @id"))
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
            await VerifyInkAsync(connection, transaction, member.WorkspaceId, change, cancellationToken);

        var next = workspace.Revision + 1;
        var value = new LearningObject(change.Table, change.Id, change.Delete ? existing!.PageId : change.PageId, member.Role,
            next, change.Delete, change.Delete ? existing!.Payload : change.Payload);
        await ClassroomStore.ExecuteAsync(connection, transaction, $"""
            INSERT INTO {change.Table} (workspace_id, object_id, page_id, author_role, payload, revision, deleted)
            VALUES (@workspace, @id, @page, @role, @payload, @revision, @deleted)
            ON DUPLICATE KEY UPDATE page_id = VALUES(page_id), payload = VALUES(payload),
                revision = VALUES(revision), deleted = VALUES(deleted);
            UPDATE workspaces SET state_revision = @revision WHERE workspace_id = @workspace;
            INSERT INTO applied_operations (workspace_id, operation_id, actor_role, fingerprint, workspace_revision, committed_object)
            VALUES (@workspace, @operation, @role, @fingerprint, @revision, @committed);
            """, cancellationToken, ("@workspace", member.WorkspaceId), ("@id", value.Id),
            ("@page", (object?)value.PageId ?? DBNull.Value), ("@role", value.AuthorRole), ("@payload", value.Payload.GetRawText()),
            ("@revision", next), ("@deleted", value.Deleted), ("@operation", operationId), ("@fingerprint", fingerprint),
            ("@committed", JsonSerializer.Serialize(value, json)));
        if (next % 256 == 0)
            await ClassroomStore.ExecuteAsync(connection, transaction, """
                DELETE FROM applied_operations WHERE workspace_id = @workspace AND workspace_revision < @floor
                    AND applied_at < UTC_TIMESTAMP(6) - INTERVAL 7 DAY
                """, cancellationToken, ("@workspace", member.WorkspaceId), ("@floor", next - 4096));
        await transaction.CommitAsync(cancellationToken);
        return new("committed", next, operation.OperationId, value);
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
        var lesson = workspace.Lesson!;
        var index = await catalog.ReadAsync(lesson.Id, lesson.Version, cancellationToken);
        if (index is null || !index.Hash.SequenceEqual(workspace.Hash!)) throw new HubException("Assigned lesson content is unavailable.");
        return index;
    }

    private static async Task<OperationResult?> FindOperationAsync(MySqlConnection connection, MySqlTransaction transaction,
        RoomMember member, string operationId, byte[] fingerprint, CancellationToken cancellationToken)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            SELECT actor_role, fingerprint, workspace_revision, committed_object FROM applied_operations
            WHERE workspace_id = @workspace AND operation_id = @operation
            """;
        command.Parameters.AddWithValue("@workspace", member.WorkspaceId);
        command.Parameters.AddWithValue("@operation", operationId);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        if (reader.GetString(0) != member.Role || !reader.GetFieldValue<byte[]>(1).SequenceEqual(fingerprint))
            throw new HubException("This operation ID was already used.");
        return new("duplicate", reader.GetInt64(2), Guid.Parse(operationId),
            JsonSerializer.Deserialize<LearningObject>(reader.GetString(3), json));
    }

    private static async Task<Workspace?> ReadWorkspaceAsync(MySqlConnection connection, MySqlTransaction transaction,
        string workspace, bool lockWorkspace, CancellationToken cancellationToken)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.Parameters.AddWithValue("@workspace", workspace);
        if (lockWorkspace)
        {
            command.CommandText = "SELECT workspace_id FROM workspaces WHERE workspace_id = @workspace FOR UPDATE";
            if (await command.ExecuteScalarAsync(cancellationToken) is null) return null;
        }
        command.CommandText = """
            SELECT w.state_revision, v.lesson_id, v.version, v.title, v.metadata_hash
            FROM workspaces w LEFT JOIN lesson_versions v ON v.lesson_id = w.lesson_id AND v.version = w.lesson_version
            WHERE w.workspace_id = @workspace
            """;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        return reader.IsDBNull(1)
            ? new(reader.GetInt64(0), null, null)
            : new(reader.GetInt64(0), new(reader.GetString(1), reader.GetInt32(2), reader.GetString(3)), reader.GetFieldValue<byte[]>(4));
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

    private sealed record Workspace(long Revision, LessonReference? Lesson, byte[]? Hash);
}
