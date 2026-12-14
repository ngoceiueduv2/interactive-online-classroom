using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed partial class ClassroomHub(Rooms rooms, ChatStore chat, LearningStore learning, LessonCatalog catalog,
    LessonRubrics rubrics, TutorContent tutor, ReadingSupportContent readingSupport, TutorProvider provider,
    IConfiguration configuration, RecordingPolicy recordingPolicy, RecordingLibrary recordings) : Hub
{
    public async Task<JoinResult> Join(string token, string resumeKey, long? retainedEpoch)
    {
        if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(resumeKey)) throw new HubException("Invalid room link.");
        try { return await rooms.JoinAsync(Context.ConnectionId, token, resumeKey, retainedEpoch, Context.ConnectionAborted); }
        catch (MySqlException) { throw new HubException("The classroom database is unavailable."); }
    }

    public Task Leave() => rooms.LeaveAsync(Context.ConnectionId, keepSeat: false);

    public Task<LessonAccessGrant> RefreshLessonAccess() =>
        rooms.RefreshLessonAccessAsync(Context.ConnectionId, Context.ConnectionAborted);

    public override Task OnDisconnectedAsync(Exception? exception) => rooms.LeaveAsync(Context.ConnectionId, keepSeat: true);

    public Task<Guid?> AcquireShare(long epoch) => rooms.AcquireAsync(Context.ConnectionId, epoch, Context.ConnectionAborted);

    public Task ReleaseShare(Guid shareId) => rooms.ReleaseAsync(Context.ConnectionId, shareId, Context.ConnectionAborted);

    public Task RestartMedia(long epoch) => rooms.RestartMediaAsync(Context.ConnectionId, epoch, Context.ConnectionAborted);

    public async Task EnableTeacherRecording()
    {
        if (!recordingPolicy.AllowTeacherActivation)
            throw new HubException("Teacher recording activation is unavailable.");
        await rooms.EnableTeacherRecordingAsync(Context.ConnectionId, Context.ConnectionAborted);
    }

    public async Task StartRecording(Guid id)
    {
        var cancellation = Context.ConnectionAborted;
        if (!recordingPolicy.LegacyLocal)
        {
            var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation);
            if (!recordingPolicy.Enabled || member.Role != "teacher" ||
                !await recordings.AllowedAsync(Guid.Parse(member.WorkspaceId), cancellation))
                throw new HubException("Recording is disabled for this seat.");
        }
        await rooms.StartRecordingAsync(Context.ConnectionId, id, cancellation);
    }

    public Task EndRecording(Guid id) => rooms.EndRecordingAsync(Context.ConnectionId, id, Context.ConnectionAborted);

    public Task ReportRecordingStorage(Guid id, string? code) =>
        rooms.SetRecordingStorageIssueAsync(Context.ConnectionId, id, code, Context.ConnectionAborted);

    public Task SetListening(Guid documentId, string page, string clip, bool playing, double position) =>
        SetListeningRange(documentId, page, clip, playing, position, 1.0, null, null);

    public async Task SetListeningRange(Guid documentId, string page, string clip, bool playing, double position,
        double rate, double? endPosition, string? controlId)
    {
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        if (member.Role != "teacher" || !double.IsFinite(position) || position is < 0 or > 21600 ||
            !double.IsFinite(rate) || rate is < 0.5 or > 2.0 ||
            endPosition is { } end && (!double.IsFinite(end) || (playing ? end <= position : end < position) || end > 21600) ||
            controlId is not null && !LessonContent.ValidId(controlId))
            throw new HubException("Invalid classroom audio command.");
        var document = await StudyPageAsync(member.RequireDocument(documentId), page);
        if (!document.Audio.TryGetValue(page, out var tracks) || !tracks.Contains(clip))
            throw new HubException("Invalid classroom audio track.");
        await rooms.SetListeningAsync(Context.ConnectionId, new(documentId, page, clip, playing, position, 0, rate, endPosition, controlId), Context.ConnectionAborted);
    }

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
            var selected = member.RequireDocument(anchor.DocumentId);
            var document = await StudyPageAsync(selected, anchor.PageId);
            if (anchor.QuestionId is not null && !HasQuestion(document, anchor.PageId, anchor.QuestionId))
                throw new HubException("Invalid chat location.");
            anchor = anchor with { DocumentId = selected.DocumentId };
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
            if (result.Status == "committed") await rooms.BroadcastAsync(member.WorkspaceId, "LearningChanged", result, operation.DocumentId);
            return result;
        }
        catch (Exception error) when (error is MySqlException or IOException) { throw new HubException("Learning state is unavailable."); }
    }

    public Task<LearningSnapshot> ReadLearningPage(string? page, long? after) => ReadPage(null, page, after);

    public Task<LearningSnapshot> ReadDocumentPage(Guid documentId, string? page, long? after) => ReadPage(documentId, page, after);

    public Task<LessonAssessment?> GradeDocument(Guid documentId) => Grade(documentId, null, null);

    public Task<LessonAssessment?> CheckExercise(Guid documentId, string pageId, string exerciseId)
    {
        if (!LessonContent.ValidId(pageId) || !LessonContent.ValidId(exerciseId)) throw new HubException("Invalid exercise location.");
        return Grade(documentId, pageId, exerciseId);
    }

    public async Task<StudyHint?> ReadStudyHint(Guid documentId, string pageId, string exerciseId)
    {
        if (!LessonContent.ValidId(pageId) || !LessonContent.ValidId(exerciseId))
            throw new HubException("Invalid exercise location.");
        var cancellation = Context.ConnectionAborted;
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
        var document = member.RequireDocument(documentId);
        try
        {
            var package = await catalog.ReadAsync(document.Id, document.Version, cancellation);
            if (package is null || !package.Exercises.ContainsKey((pageId, exerciseId))) return null;
            var hint = await rubrics.ReadStudyHintAsync(document, pageId, exerciseId, cancellation);
            await rooms.GetMemberAsync(Context.ConnectionId, false, cancellation, selfStudy: true);
            if (hint is not null) await learning.RecordStudyAidAsync(document, pageId, exerciseId, cancellation);
            return hint;
        }
        catch (Exception error) when (error is IOException or JsonException or MySqlException)
        {
            throw new HubException("The study hint is unavailable.");
        }
    }

    private async Task<LessonAssessment?> Grade(Guid documentId, string? pageId, string? exerciseId)
    {
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        try { return await learning.GradeAsync(member, documentId, Context.ConnectionAborted, pageId, exerciseId); }
        catch (Exception error) when (error is MySqlException or IOException or JsonException)
        {
            throw new HubException("The grading rubric is unavailable.");
        }
    }

    private async Task<LearningSnapshot> ReadPage(Guid? documentId, string? page, long? after)
    {
        if (after is < 0 || page is not null && !LessonContent.ValidId(page)) throw new HubException("Invalid snapshot location.");
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        try { return await learning.SnapshotAsync(member.WorkspaceId, page, after ?? 0, Context.ConnectionAborted, documentId); }
        catch (Exception error) when (error is MySqlException or IOException) { throw new HubException("Learning state is unavailable."); }
    }

    public Task SetStudyPlace(string page, string? question) => SetPlace(null, page, question);

    public Task SetDocumentPlace(Guid documentId, string page, string? question) => SetPlace(documentId, page, question);

    public async Task SetStudyViewport(Guid? documentId, string page, double x, double y, double zoom)
    {
        if (!double.IsFinite(x) || !double.IsFinite(y) || x is < 0 or > 1 || y is < 0 or > 1 ||
            zoom is not (0 or 0.5 or 1 or 1.5 or 2)) throw new HubException("Invalid study viewport.");
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        if (member.Role != "teacher") throw new HubException("Only the teacher publishes the study viewport.");
        var selected = member.RequireDocument(documentId);
        // The matching focus was already validated against the assigned document.
        await rooms.SetStudyViewportAsync(Context.ConnectionId, new(page, selected.DocumentId, x, y, zoom), Context.ConnectionAborted);
    }

    private async Task SetPlace(Guid? documentId, string page, string? question)
    {
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        var selected = member.RequireDocument(documentId);
        var document = await StudyPageAsync(selected, page);
        if (question is not null && (member.Role != "teacher" || !HasQuestion(document, page, question)))
            throw new HubException("Invalid question focus.");
        await rooms.SetStudyPlaceAsync(Context.ConnectionId, selected.DocumentId, page, question, Context.ConnectionAborted);
    }

    public Task PreviewStudy(string page, string kind, JsonElement payload) => Preview(null, page, kind, payload);

    public Task PreviewDocument(Guid documentId, string page, string kind, JsonElement payload) => Preview(documentId, page, kind, payload);

    private async Task Preview(Guid? documentId, string page, string kind, JsonElement payload)
    {
        if (payload.ValueKind != JsonValueKind.Object || Encoding.UTF8.GetByteCount(payload.GetRawText()) > 6144)
            throw new HubException("Invalid study preview.");
        var member = await rooms.GetMemberAsync(Context.ConnectionId, false, Context.ConnectionAborted);
        var selected = member.RequireDocument(documentId);
        var index = await StudyPageAsync(selected, page);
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
        await rooms.SendStudyAsync(Context.ConnectionId, selected.DocumentId, new(page, kind, payload), Context.ConnectionAborted);
    }

    private async Task<LessonIndex> StudyPageAsync(LessonReference selected, string page)
    {
        if (!LessonContent.ValidId(page)) throw new HubException("Invalid lesson page.");
        try
        {
            var document = await catalog.ReadAsync(selected.Id, selected.Version, Context.ConnectionAborted);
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
            // The answering student asks the offering teacher for an ICE restart.
            "restart" => Encoding.UTF8.GetByteCount(payload.GetRawText()) <= 64,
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
