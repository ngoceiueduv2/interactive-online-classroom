using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed record ChatAnchor(string PageId, string? QuestionId, Guid? DocumentId = null);
internal sealed record ChatMessage(Guid Id, long Ordinal, string Role, string Body, DateTime CreatedAt, ChatAnchor? Anchor);
internal sealed record ChatPage(IReadOnlyList<ChatMessage> Messages, bool HasOlder);

internal sealed class ChatStore(ClassroomStore database)
{
    public async Task<ChatPage> HistoryAsync(string workspace, long? before, CancellationToken cancellationToken)
    {
        const int pageSize = 50;
        await using var connection = await database.OpenAsync(cancellationToken);
        using var query = connection.CreateCommand();
        query.CommandText = """
            SELECT message_id, ordinal, author_role, body, created_at, anchor_page, anchor_question, anchor_document
            FROM chat_messages
            WHERE workspace_id = @workspace AND ordinal < @before
            ORDER BY ordinal DESC LIMIT @limit
            """;
        query.Parameters.AddWithValue("@workspace", workspace);
        query.Parameters.AddWithValue("@before", before ?? long.MaxValue);
        query.Parameters.AddWithValue("@limit", pageSize + 1);
        await using var rows = await query.ExecuteReaderAsync(cancellationToken);
        var messages = new List<ChatMessage>(pageSize);
        while (messages.Count < pageSize && await rows.ReadAsync(cancellationToken)) messages.Add(ReadMessage(rows));
        var hasOlder = messages.Count == pageSize && await rows.ReadAsync(cancellationToken);
        messages.Reverse();
        return new(messages, hasOlder);
    }

    public async Task<ChatMessage> SendAsync(RoomMember member, Guid id, string body, ChatAnchor? anchor, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        try
        {
            await ClassroomStore.ExecuteAsync(connection, null, """
                INSERT INTO chat_messages (workspace_id, message_id, session_id, author_role, body, anchor_page, anchor_question, anchor_document)
                VALUES (@workspace, @id, @session, @role, @body, @page, @question, @document)
                """, cancellationToken, ("@workspace", member.WorkspaceId), ("@id", id.ToString("D")),
                ("@session", member.SessionId), ("@role", member.Role), ("@body", body),
                ("@page", (object?)anchor?.PageId ?? DBNull.Value),
                ("@question", (object?)anchor?.QuestionId ?? DBNull.Value),
                ("@document", (object?)anchor?.DocumentId?.ToString("D") ?? DBNull.Value));
        }
        catch (MySqlException error) when (error.ErrorCode == MySqlErrorCode.DuplicateKeyEntry)
        {
            // Read the committed message below so a retry keeps its original order and timestamp.
        }

        using var query = connection.CreateCommand();
        query.CommandText = """
            SELECT message_id, ordinal, author_role, body, created_at, anchor_page, anchor_question, anchor_document FROM chat_messages
            WHERE workspace_id = @workspace AND message_id = @id
            """;
        query.Parameters.AddWithValue("@workspace", member.WorkspaceId);
        query.Parameters.AddWithValue("@id", id.ToString("D"));
        await using var row = await query.ExecuteReaderAsync(cancellationToken);
        if (!await row.ReadAsync(cancellationToken)) throw new HubException("Chat is unavailable.");
        var message = ReadMessage(row);
        if (message.Role != member.Role || message.Body != body || message.Anchor != anchor)
            throw new HubException("Invalid chat message ID.");
        return message;
    }

    private static ChatMessage ReadMessage(MySqlDataReader row) =>
        new(row.GetGuid(0), row.GetInt64(1), row.GetString(2), row.GetString(3),
            DateTime.SpecifyKind(row.GetDateTime(4), DateTimeKind.Utc),
            row.IsDBNull(5) ? null : new(row.GetString(5), row.IsDBNull(6) ? null : row.GetString(6), row.IsDBNull(7) ? null : row.GetGuid(7)));
}
