using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed class ClassroomHub(Rooms rooms, ChatStore chat, LearningStore learning, LessonCatalog catalog, IConfiguration configuration) : Hub
{
    public async Task<JoinResult> Join(string token, string resumeKey, long? retainedEpoch)
    {
        if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(resumeKey)) throw new HubException("Invalid room link.");
        try { return await rooms.JoinAsync(Context.ConnectionId, token, resumeKey, retainedEpoch, Context.ConnectionAborted); }
        catch (MySqlException) { throw new HubException("The classroom database is unavailable."); }
    }

    public Task Leave() => rooms.LeaveAsync(Context.ConnectionId, keepSeat: false);

    public override Task OnDisconnectedAsync(Exception? exception) => rooms.LeaveAsync(Context.ConnectionId, keepSeat: true);

    public Task<Guid?> AcquireShare(long epoch) => rooms.AcquireAsync(Context.ConnectionId, epoch, Context.ConnectionAborted);

    public Task ReleaseShare(Guid shareId) => rooms.ReleaseAsync(Context.ConnectionId, shareId, Context.ConnectionAborted);

    public Task RestartMedia(long epoch) => rooms.RestartMediaAsync(Context.ConnectionId, epoch, Context.ConnectionAborted);

    public Task<Guid> RequestRecording() => rooms.RequestRecordingAsync(Context.ConnectionId, Context.ConnectionAborted);

    public Task RespondRecording(Guid id, bool approved) => rooms.RespondRecordingAsync(Context.ConnectionId, id, approved, Context.ConnectionAborted);

    public Task StartRecording(Guid id) => rooms.StartRecordingAsync(Context.ConnectionId, id, Context.ConnectionAborted);

    public Task EndRecording(Guid id) => rooms.EndRecordingAsync(Context.ConnectionId, id, Context.ConnectionAborted);

    public async Task<ChatPage> ChatHistory(long? before)
    {
        if (before is <= 0) throw new HubException("Invalid chat history cursor.");
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        try { return await chat.HistoryAsync(member.WorkspaceId, before, Context.ConnectionAborted); }
        catch (MySqlException) { throw new HubException("Chat is unavailable."); }
    }

    public Task<ChatMessage> SendChat(Guid id, string? text) => SendChatCore(id, text, null);

    public Task<ChatMessage> SendAnchoredChat(Guid id, string? text, ChatAnchor anchor) =>
        SendChatCore(id, text, anchor ?? throw new HubException("Invalid chat location."));

    private async Task<ChatMessage> SendChatCore(Guid id, string? text, ChatAnchor? anchor)
    {
        var body = text?.Trim();
        if (id == Guid.Empty || body is not { Length: >= 1 and <= 500 } ||
            Encoding.UTF8.GetByteCount(body) > 2048 ||
            body.Any(c => char.IsControl(c) && c is not ('\n' or '\t')))
            throw new HubException("Invalid chat message.");
        var member = await rooms.GetMemberAsync(Context.ConnectionId, true, Context.ConnectionAborted);
        if (anchor is not null)
        {
            var document = await StudyPageAsync(member, anchor.PageId);
            if (anchor.QuestionId is not null && !HasQuestion(document, anchor.PageId, anchor.QuestionId))
                throw new HubException("Invalid chat location.");
        }
        try
        {
            var message = await chat.SendAsync(member, id, body, anchor, Context.ConnectionAborted);
            await rooms.BroadcastAsync(member.WorkspaceId, "ChatMessage", message);
            return message;
        }
        catch (MySqlException) { throw new HubException("Chat is unavailable."); }
    }

    public async Task<OperationResult> ApplyLearningOperation(LearningOperation operation)
    {
        if (operation is null) throw new HubException("Invalid learning operation.");
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        try
        {
            var result = await learning.ApplyAsync(member, operation, Context.ConnectionAborted);
            if (result.Status == "committed") await rooms.BroadcastAsync(member.WorkspaceId, "LearningChanged", result);
            return result;
        }
        catch (Exception error) when (error is MySqlException or IOException) { throw new HubException("Learning state is unavailable."); }
    }

    public async Task<LearningSnapshot> ReadLearningPage(string? page, long? after)
    {
        if (after is < 0 || page is not null && !LessonContent.ValidId(page)) throw new HubException("Invalid snapshot location.");
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        try { return await learning.SnapshotAsync(member.WorkspaceId, page, after ?? 0, Context.ConnectionAborted); }
        catch (Exception error) when (error is MySqlException or IOException) { throw new HubException("Learning state is unavailable."); }
    }

    public async Task SetStudyPlace(string page, string? question)
    {
        var (member, document) = await StudyPageAsync(page);
        if (question is not null && (member.Role != "teacher" || !HasQuestion(document, page, question)))
            throw new HubException("Invalid question focus.");
        await rooms.SetStudyPlaceAsync(Context.ConnectionId, page, question, Context.ConnectionAborted);
    }

    public async Task PreviewStudy(string page, string kind, JsonElement payload)
    {
        if (payload.ValueKind != JsonValueKind.Object || Encoding.UTF8.GetByteCount(payload.GetRawText()) > 6144)
            throw new HubException("Invalid study preview.");
        var (member, index) = await StudyPageAsync(page);
        var valid = kind switch
        {
            "cursor" => ValidPoint(payload),
            "stroke" => payload.TryGetProperty("tool", out var tool) && tool.ValueKind == JsonValueKind.String &&
                tool.GetString() is ("pen" or "highlight") && payload.TryGetProperty("points", out var points) &&
                points.ValueKind == JsonValueKind.Array && points.GetArrayLength() is >= 0 and <= 80 &&
                points.EnumerateArray().All(ValidPoint),
            "draft" when member.Role == "student" => payload.TryGetProperty("fieldId", out var fieldId) &&
                fieldId.ValueKind == JsonValueKind.String && index.Fields.TryGetValue(fieldId.GetString()!, out var field) &&
                field.PageId == page && field.Type is ("text" or "number") &&
                payload.TryGetProperty("text", out var value) && value.ValueKind == JsonValueKind.String &&
                value.GetString()!.Length <= Math.Min(field.MaxLength ?? 0, 384),
            _ => false
        };
        if (!valid) throw new HubException("Invalid study preview.");
        await rooms.SendStudyAsync(Context.ConnectionId, new(page, kind, payload), Context.ConnectionAborted);
    }

    private async Task<(RoomMember Member, LessonIndex Document)> StudyPageAsync(string page)
    {
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        return (member, await StudyPageAsync(member, page));
    }

    private async Task<LessonIndex> StudyPageAsync(RoomMember member, string page)
    {
        if (!LessonContent.ValidId(page)) throw new HubException("Invalid lesson page.");
        if (member.Document is null) throw new HubException("No lesson is assigned to this class.");
        try
        {
            var document = await catalog.ReadAsync(member.Document.Id, member.Document.Version, Context.ConnectionAborted);
            if (document is null || !document.Pages.Contains(page, StringComparer.Ordinal))
                throw new HubException("Invalid lesson page.");
            return document;
        }
        catch (IOException) { throw new HubException("Lesson content is unavailable."); }
    }

    private static bool HasQuestion(LessonIndex document, string page, string question) =>
        LessonContent.ValidId(question) && document.Fields.Values.Any(field => field.PageId == page && field.QuestionId == question);

    private static bool ValidPoint(JsonElement point) => point.ValueKind == JsonValueKind.Object &&
        Unit(point, "x") && Unit(point, "y");

    private static bool Unit(JsonElement point, string axis) => point.TryGetProperty(axis, out var value) &&
        value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number) && double.IsFinite(number) && number is >= 0 and <= 1;

    public Task SendSignal(long epoch, string kind, JsonElement payload)
    {
        if (payload.ValueKind != JsonValueKind.Object) throw new HubException("Invalid signal.");
        var valid = kind switch
        {
            "offer" or "answer" =>
                Encoding.UTF8.GetByteCount(payload.GetRawText()) <= 64 * 1024 &&
                payload.TryGetProperty("type", out var type) && type.ValueKind == JsonValueKind.String && type.GetString() == kind &&
                payload.TryGetProperty("sdp", out var sdp) && sdp.ValueKind == JsonValueKind.String,
            "ice" =>
                Encoding.UTF8.GetByteCount(payload.GetRawText()) <= 4 * 1024 &&
                payload.TryGetProperty("candidate", out var candidate) && candidate.ValueKind == JsonValueKind.String,
            _ => false,
        };
        if (!valid) throw new HubException("Invalid signal.");
        return rooms.RelayAsync(Context.ConnectionId, new(epoch, kind, payload), Context.ConnectionAborted);
    }

    public async Task<IceServer[]> IceServers()
    {
        await rooms.CheckJoinedAsync(Context.ConnectionId, Context.ConnectionAborted);
        var servers = new List<IceServer>();
        var stun = configuration.GetSection("Turn:StunUrls").Get<string[]>() ?? [];
        if (stun.Length > 0) servers.Add(new(stun));
        var turn = configuration.GetSection("Turn:Urls").Get<string[]>() ?? [];
        var secret = configuration["Turn:SharedSecret"];
        if (turn.Length > 0 && !string.IsNullOrWhiteSpace(secret))
        {
            var ttl = Math.Clamp(configuration.GetValue("Turn:CredentialTtlSeconds", 7200), 300, 14400);
            var username = $"{DateTimeOffset.UtcNow.AddSeconds(ttl).ToUnixTimeSeconds()}:{Guid.NewGuid():N}";
            var credential = Convert.ToBase64String(HMACSHA1.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(username)));
            servers.Add(new(turn, username, credential));
        }
        return servers.ToArray();
    }
}

internal sealed record IceServer(string[] Urls, string? Username = null, string? Credential = null);
