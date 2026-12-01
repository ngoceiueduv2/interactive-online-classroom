using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed class ClassroomHub(Rooms rooms, ChatStore chat, LearningStore learning, IConfiguration configuration) : Hub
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

    public async Task<ChatMessage> SendChat(Guid id, string? text)
    {
        var body = text?.Trim();
        if (id == Guid.Empty || body is not { Length: >= 1 and <= 500 } ||
            Encoding.UTF8.GetByteCount(body) > 2048 ||
            body.Any(c => char.IsControl(c) && c is not ('\n' or '\t')))
            throw new HubException("Invalid chat message.");
        var member = await rooms.GetMemberAsync(Context.ConnectionId, true, Context.ConnectionAborted);
        try
        {
            var message = await chat.SendAsync(member, id, body, Context.ConnectionAborted);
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
