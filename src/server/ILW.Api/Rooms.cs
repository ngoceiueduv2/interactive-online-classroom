using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed record RoomState(string SessionId, long Revision, long MediaEpoch, bool TeacherOnline, bool StudentOnline, bool TeacherReserved,
    string? ShareOwner, IReadOnlyList<RecordingActivity> Recordings, StudyFocus? Focus, string? StudentPage, Guid? StudentDocumentId,
    ListeningCue? Listening, StudyViewport? Viewport, string TutorMode, bool CloudRecordingEnabled, bool StudentReserved = false)
{
    public bool IndependentRecording => true;
}
internal sealed record RecordingActivity(Guid Id, string Role);
internal sealed record RoomMember(string WorkspaceId, string SessionId, string Role, LessonReference? Document,
    IReadOnlyList<LessonReference> Documents, string TutorMode, bool SoloStudy, CancellationToken TutorInterrupted)
{
    public LessonReference RequireDocument(Guid? id) =>
        (id is null ? Document : Documents.FirstOrDefault(book => book.DocumentId == id))
        ?? throw new HubException("Invalid classroom document.");
}
internal sealed record StudyFocus(string PageId, string? QuestionId, Guid? DocumentId);
internal sealed record StudyViewport(string PageId, Guid? DocumentId, double X, double Y, double Zoom);
internal sealed record ListeningCue(Guid DocumentId, string PageId, string ClipId, bool Playing, double Position, long At,
    double Rate = 1.0, double? EndPosition = null, string? ControlId = null);
internal sealed record StudySignal(string PageId, string Kind, System.Text.Json.JsonElement Payload);
internal sealed record JoinResult(string WorkspaceId, string Role, string TeacherName, string StudentName, RoomState State,
    LessonReference? Document, IReadOnlyList<LessonReference> Documents, string? Label,
    string? AssetTicket = null, string? AssetKey = null);
internal sealed record Relay(long Epoch, string Kind, System.Text.Json.JsonElement Payload);
internal sealed record ActiveClassroom(string WorkspaceId, string? Label, string Teacher, string Student,
    DateTimeOffset StartedAt, int PairedSeconds, bool TeacherOnline, bool StudentOnline,
    LessonReference? Book, string? Page, bool TeacherRecording, bool CloudRecordingEnabled, string? RecordingStorageIssue);

internal sealed class Rooms(ClassroomStore store, LessonStore lessons, IHubContext<ClassroomHub> hub,
    ILogger<Rooms> logger, RecordingLibrary recordings, LessonAssetProtection assetProtection) : BackgroundService
{
    private static readonly TimeSpan ReconnectGrace = TimeSpan.FromSeconds(25);
    private readonly SemaphoreSlim gate = new(1);
    private readonly Dictionary<string, Room> rooms = new();
    private readonly Dictionary<string, (Room Room, Seat Seat)> connections = new();

    public async Task<JoinResult> JoinAsync(string connection, string token, string resumeKey, long? retainedEpoch,
        CancellationToken cancellationToken)
    {
        if (!Guid.TryParseExact(resumeKey, "D", out _)) throw new HubException("Invalid connection identifier.");
        var member = await store.FindAsync(token, cancellationToken) ?? throw new HubException("Invalid room link.");
        if (!member.LinkEnabled) throw new HubException("This classroom link is disabled.");
        var documents = await store.DocumentsAsync(member.WorkspaceId, cancellationToken);
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (connections.ContainsKey(connection)) throw new HubException("This connection has already joined.");
            rooms.TryGetValue(member.WorkspaceId, out var room);
            if (room is not null && IsEmpty(room, DateTimeOffset.UtcNow))
            {
                await store.EndAsync(room.Id, cancellationToken);
                rooms.Remove(member.WorkspaceId);
                room = null;
            }

            var newSession = room is null;
            room ??= new Room(member.WorkspaceId)
            {
                TutorMode = await store.TutorModeAsync(Guid.Parse(member.WorkspaceId), cancellationToken) ?? "off",
                CloudRecordingEnabled = await recordings.AllowedAsync(Guid.Parse(member.WorkspaceId), cancellationToken)
            };
            room.Documents = documents;
            room.Document = documents.FirstOrDefault(book => book.DocumentId == Guid.Parse(member.WorkspaceId));
            room.Seats.TryGetValue(member.Role, out var previous);
            string? replaced = null;
            if (previous?.Connection is { } existing)
            {
                // The same browser tab reconnecting (for example after a Wi-Fi to 4G switch)
                // takes over its seat at once instead of waiting for the stale connection to
                // time out. Any other browser still gets the busy answer.
                if (previous.ResumeKey != resumeKey) throw new HubException("This seat is already in use.");
                connections.Remove(existing);
                previous.Connection = null;
                previous.ExpiresAt = DateTimeOffset.UtcNow.Add(ReconnectGrace);
                replaced = existing;
            }
            var reserved = previous is not null && previous.ExpiresAt > DateTimeOffset.UtcNow;
            var resumed = reserved && previous!.ResumeKey == resumeKey;
            var participant = resumed ? previous!.Id : Guid.NewGuid().ToString();
            var bothPresent = room.Seats.Values.Any(seat => seat.Connection is not null);
            var lesson = await store.JoinAsync(member.WorkspaceId, room.Id, participant, member.Role, newSession, resumed,
                bothPresent, cancellationToken);

            if (lesson is not null)
            {
                room.LessonId = lesson;
                room.PairBrokenExplicitly = false;
            }
            var seat = new Seat(participant, member.Role, resumeKey, connection);
            room.Seats[member.Role] = seat;
            room.Label = member.Label;
            room.Teacher = member.TeacherName;
            room.Student = member.StudentName;
            if (room.BothOnline) room.PairedSince ??= DateTimeOffset.UtcNow;
            if (member.Role == "teacher") room.InterruptTutor();
            if (member.Role == "teacher" && !resumed) room.Listening = null;
            if (!resumed || retainedEpoch != room.MediaEpoch) room.ResetMedia();
            rooms[member.WorkspaceId] = room;
            connections.Add(connection, (room, seat));
            await PublishAsync(room, connection);
            if (replaced is not null)
                await hub.Clients.Client(replaced).SendAsync("SeatReplaced", cancellationToken);
            var access = assetProtection.Issue(member.WorkspaceId, documents);
            return new(member.WorkspaceId, member.Role, member.TeacherName, member.StudentName, room.Snapshot(), room.Document, documents, member.Label,
                access.AssetTicket, access.AssetKey);
        }
        finally { gate.Release(); }
    }

    public async Task LeaveAsync(string connection, bool keepSeat)
    {
        await gate.WaitAsync();
        try
        {
            if (!connections.Remove(connection, out var active)) return;
            var (room, seat) = active;
            var observedAt = DateTimeOffset.UtcNow;
            var brokePair = room.BothOnline;
            if (brokePair && room.PairedSince is { } paired)
            {
                room.PairedDuration += observedAt - paired;
                room.PairedSince = null;
            }
            if (brokePair) room.PairBrokenExplicitly = !keepSeat;
            seat.Connection = null;
            seat.ExpiresAt = keepSeat ? observedAt.Add(ReconnectGrace) : DateTimeOffset.MinValue;
            var bothLeft = !keepSeat && !brokePair && room.PairBrokenExplicitly;
            room.Recordings.Remove(seat.Role);
            if (seat.Role == "teacher" && !keepSeat) room.Listening = null;
            // A reconnecting seat keeps the screen reservation through the grace. The sharer's
            // browser keeps sending while the peer connection stays up; seat expiry or a new
            // media epoch clears it.
            if (!keepSeat)
            {
                room.Seats.Remove(seat.Role);
                room.ResetMedia();
            }
            await PublishAsync(room);
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            try { await store.LeaveAsync(seat.Id, room.LessonId, brokePair, bothLeft, observedAt.UtcDateTime, timeout.Token); }
            catch (Exception error) when (error is MySqlException or OperationCanceledException)
            {
                logger.LogWarning("Classroom presence checkpoint failed. Attendance can recover from the last committed observation.");
            }
            if (bothLeft) room.LessonId = null;
        }
        finally { gate.Release(); }
    }

    public async Task<Guid?> AcquireAsync(string connection, long epoch, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequirePair(connection, epoch);
            if (room.Share is not null) return null;
            var id = Guid.NewGuid();
            room.Share = (seat.Role, id);
            await PublishAsync(room);
            return id;
        }
        finally { gate.Release(); }
    }

    public async Task ReleaseAsync(string connection, Guid shareId, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (room.Share != (seat.Role, shareId)) return;
            room.Share = null;
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task RelayAsync(string connection, Relay signal, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            if (!connections.TryGetValue(connection, out var active)) throw new HubException("Join a room first.");
            var (room, seat) = active;
            if (room.MediaEpoch != signal.Epoch || !room.BothOnline) return;
            if (signal.Kind == "offer" && seat.Role != "teacher" || signal.Kind == "answer" && seat.Role != "student" ||
                signal.Kind == "restart" && seat.Role != "student")
                throw new HubException("Invalid signaling role.");
            var peer = room.Seats.Values.Single(other => other.Role != seat.Role);
            await hub.Clients.Client(peer.Connection!).SendAsync("Signal", signal, cancellationToken);
        }
        finally { gate.Release(); }
    }

    public async Task RestartMediaAsync(string connection, long epoch, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, _) = RequirePair(connection, epoch);
            if (DateTimeOffset.UtcNow - room.LastRestart < TimeSpan.FromSeconds(5)) return;
            room.LastRestart = DateTimeOffset.UtcNow;
            room.ResetMedia();
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task CheckJoinedAsync(string connection, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try { RequireJoined(connection); }
        finally { gate.Release(); }
    }

    public async Task<LessonAccessGrant> RefreshLessonAccessAsync(string connection, CancellationToken cancellationToken)
    {
        string workspaceId;
        await gate.WaitAsync(cancellationToken);
        try { workspaceId = RequireJoined(connection).Room.WorkspaceId; }
        finally { gate.Release(); }

        var documents = await store.DocumentsAsync(workspaceId, cancellationToken);
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, _) = RequireJoined(connection);
            room.Documents = documents;
            room.Document = documents.FirstOrDefault(book => book.DocumentId == Guid.Parse(workspaceId));
            return assetProtection.Issue(workspaceId, documents);
        }
        finally { gate.Release(); }
    }

    public async Task StartRecordingAsync(string connection, Guid id, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (id == Guid.Empty) throw new HubException("Invalid recording ID.");
            if (room.Recordings.TryGetValue(seat.Role, out var active))
            {
                if (active.Id == id) return;
                throw new HubException("A recording is already active for this seat.");
            }
            room.Recordings.Add(seat.Role, new(id, seat.Role));
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task EndRecordingAsync(string connection, Guid id, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (!room.Recordings.TryGetValue(seat.Role, out var recording) || recording.Id != id) return;
            room.Recordings.Remove(seat.Role);
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task SetRecordingStorageIssueAsync(string connection, Guid id, string? code, CancellationToken cancellationToken)
    {
        if (code is not (null or "authorization_required" or "quota_exceeded" or "storage_permission" or "classroom_permission" or "unavailable"))
            throw new HubException("Invalid recording status.");
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (seat.Role != "teacher" || !room.CloudRecordingEnabled ||
                !room.Recordings.TryGetValue("teacher", out var active) || active.Id != id) return;
            room.RecordingStorageIssue = code is null ? null : (id, code, DateTimeOffset.UtcNow.AddSeconds(45));
        }
        finally { gate.Release(); }
    }

    public async Task<bool> RecorderPresentAsync(string workspace, string resumeKey, CancellationToken cancellation)
    {
        await gate.WaitAsync(cancellation);
        try
        {
            return rooms.TryGetValue(workspace, out var active) &&
                active.Seats.TryGetValue("teacher", out var teacher) &&
                teacher.Connection is not null && teacher.ResumeKey == resumeKey;
        }
        finally { gate.Release(); }
    }

    public async Task<bool> IsRecordingActiveAsync(Guid workspace, Guid segment, CancellationToken cancellation)
    {
        await gate.WaitAsync(cancellation);
        try
        {
            return rooms.TryGetValue(workspace.ToString("D"), out var room) &&
                room.Recordings.TryGetValue("teacher", out var activity) && activity.Id == segment;
        }
        finally { gate.Release(); }
    }

    public async Task<IReadOnlyList<ActiveClassroom>> ActiveAsync(CancellationToken cancellation)
    {
        await gate.WaitAsync(cancellation);
        try
        {
            var now = DateTimeOffset.UtcNow;
            return rooms.Values.Where(room => room.Online("teacher") || room.Online("student"))
                .Select(room => new ActiveClassroom(room.WorkspaceId, room.Label, room.Teacher, room.Student, room.StartedAt,
                    (int)(room.PairedDuration + (room.PairedSince is { } since ? now - since : TimeSpan.Zero)).TotalSeconds,
                    room.Online("teacher"), room.Online("student"),
                    room.Documents.FirstOrDefault(book => book.DocumentId == room.Focus?.DocumentId) ?? room.Document,
                    room.Focus?.PageId ?? room.StudentPlace?.PageId, room.Recordings.ContainsKey("teacher"), room.CloudRecordingEnabled,
                    room.RecordingStorageIssue is { } issue && issue.Expires > now &&
                        room.Recordings.TryGetValue("teacher", out var capture) && capture.Id == issue.Id ? issue.Code : null))
                .ToArray();
        }
        finally { gate.Release(); }
    }

    public async Task<RoomMember> GetMemberAsync(string connection, bool sendingChat, CancellationToken cancellationToken,
        bool selfStudy = false)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (selfStudy && (seat.Role != "student" || room.TeacherReserved))
                throw new HubException("Self-study is unavailable while a teacher seat is active.");
            if (selfStudy && room.TutorMode == "off")
                throw new HubException("Self-study is disabled for this classroom.");
            if (sendingChat) seat.LimitChat();
            return new(room.WorkspaceId, room.Id, seat.Role, room.Document, room.Documents, room.TutorMode,
                seat.Role == "student" && !room.TeacherReserved && room.TutorMode != "off", room.TutorInterrupted);
        }
        finally { gate.Release(); }
    }

    public async Task<bool> SetTutorModeAsync(Guid workspace, string mode, CancellationToken cancellation)
    {
        await gate.WaitAsync(cancellation);
        try
        {
            if (!await store.SetTutorModeAsync(workspace, mode, cancellation)) return false;
            if (rooms.TryGetValue(workspace.ToString("D"), out var room) && room.TutorMode != mode)
            {
                room.InterruptTutor();
                room.TutorMode = mode;
                await PublishAsync(room);
            }
            return true;
        }
        finally { gate.Release(); }
    }

    public async Task SetCloudRecordingAsync(Guid workspace, bool enabled, CancellationToken cancellation)
    {
        await gate.WaitAsync(cancellation);
        try
        {
            await recordings.SetAllowedAsync(workspace, enabled, cancellation);
            if (rooms.TryGetValue(workspace.ToString("D"), out var room))
                await UpdateRecordingStateAsync(room, enabled);
        }
        finally { gate.Release(); }
    }

    public async Task EnableTeacherRecordingAsync(string connection, CancellationToken cancellation)
    {
        await gate.WaitAsync(cancellation);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (seat.Role != "teacher" ||
                !await recordings.SetAllowedAsync(Guid.Parse(room.WorkspaceId), true, cancellation, requireLink: true))
                throw new HubException("Recording cannot be enabled for this seat.");
            await UpdateRecordingStateAsync(room, true);
        }
        finally { gate.Release(); }
    }

    private async Task UpdateRecordingStateAsync(Room room, bool enabled)
    {
        if (room.CloudRecordingEnabled == enabled) return;
        room.CloudRecordingEnabled = enabled;
        await PublishAsync(room);
    }

    public async Task SetStudyPlaceAsync(string connection, Guid? documentId, string pageId, string? questionId, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (seat.Role == "teacher")
            {
                var focus = new StudyFocus(pageId, questionId, documentId);
                if (room.Focus == focus) return;
                room.Focus = focus;
                if (room.Viewport is { } viewport && (viewport.PageId != pageId || viewport.DocumentId != documentId))
                    room.Viewport = null;
                if (room.Listening is { } cue && (cue.DocumentId != documentId || cue.PageId != pageId))
                    room.Listening = null;
            }
            else
            {
                if (questionId is not null) throw new HubException("Only the teacher changes lesson focus.");
                var focus = new StudyFocus(pageId, null, documentId);
                if (room.StudentPlace == focus) return;
                room.StudentPlace = focus;
            }
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task SetStudyViewportAsync(string connection, StudyViewport viewport, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (seat.Role != "teacher") throw new HubException("Only the teacher publishes the study viewport.");
            if (room.Focus is null || room.Focus.PageId != viewport.PageId || room.Focus.DocumentId != viewport.DocumentId ||
                room.Viewport == viewport || !seat.CanSendStudy()) return;
            room.Viewport = viewport;
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task SetListeningAsync(string connection, ListeningCue cue, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (seat.Role != "teacher") throw new HubException("Only the teacher starts classroom audio.");
            room.Listening = cue with { At = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() };
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task SendStudyAsync(string connection, Guid? documentId, StudySignal signal, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            var peer = room.Seats.Values.FirstOrDefault(candidate => candidate.Role != seat.Role && candidate.Connection is not null);
            if (peer?.Connection is null || !seat.CanSendStudy()) return;
            await hub.Clients.Client(peer.Connection).SendAsync("StudySignal", documentId?.ToString("D") ?? room.WorkspaceId, signal, cancellationToken);
        }
        finally { gate.Release(); }
    }

    public async Task BroadcastAsync(string workspace, string eventName, object message, Guid? documentId = null)
    {
        await gate.WaitAsync();
        try
        {
            if (!rooms.TryGetValue(workspace, out var room)) return;
            var recipients = room.Seats.Values.Select(seat => seat.Connection).OfType<string>().ToArray();
            await hub.Clients.Clients(recipients).SendAsync(eventName, documentId?.ToString("D") ?? workspace, message);
        }
        finally { gate.Release(); }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(3));
        var nextCheckpoint = DateTimeOffset.UtcNow.AddSeconds(12);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await gate.WaitAsync(stoppingToken);
            try
            {
                var now = DateTimeOffset.UtcNow;
                if (now >= nextCheckpoint)
                {
                    nextCheckpoint = now.AddSeconds(12);
                    var paired = rooms.Values.Where(room => room.BothOnline).Select(room => room.LessonId).OfType<long>().ToArray();
                    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                    timeout.CancelAfter(TimeSpan.FromSeconds(3));
                    try { await lessons.CheckpointAsync(paired, now.UtcDateTime, timeout.Token); }
                    catch (Exception error) when (!stoppingToken.IsCancellationRequested && error is (MySqlException or OperationCanceledException))
                    { logger.LogWarning("Classroom attendance checkpoint will be retried."); }
                }
                foreach (var (workspace, room) in rooms.ToArray())
                {
                    if (IsEmpty(room, now))
                    {
                        try
                        {
                            await store.EndAsync(room.Id, stoppingToken);
                            rooms.Remove(workspace);
                        }
                        catch (MySqlException) { logger.LogWarning("Classroom session close will be retried."); }
                        continue;
                    }
                    var expired = room.Seats.Values.SingleOrDefault(seat => seat.Connection is null && seat.ExpiresAt <= now);
                    if (expired is not null)
                    {
                        room.Seats.Remove(expired.Role);
                        if (expired.Role == "teacher") room.Listening = null;
                        room.ResetMedia();
                        await PublishAsync(room);
                    }
                }
            }
            finally { gate.Release(); }
        }
    }

    private (Room Room, Seat Seat) RequireJoined(string connection) => connections.TryGetValue(connection, out var active)
        ? active : throw new HubException("Join a room first.");

    private (Room Room, Seat Seat) RequirePair(string connection, long epoch)
    {
        var active = RequireJoined(connection);
        if (active.Room.MediaEpoch != epoch || !active.Room.BothOnline) throw new HubException("The peer is reconnecting.");
        return active;
    }

    private Task PublishAsync(Room room, string? excluded = null)
    {
        room.Revision++;
        var recipients = room.Seats.Values.Select(seat => seat.Connection).OfType<string>().Where(id => id != excluded).ToArray();
        return hub.Clients.Clients(recipients).SendAsync("RoomChanged", room.Snapshot());
    }

    private static bool IsEmpty(Room room, DateTimeOffset now) =>
        room.Seats.Values.All(seat => seat.Connection is null && seat.ExpiresAt <= now);

    private sealed class Room(string workspaceId)
    {
        private CancellationTokenSource tutorCall = new();
        public CancellationToken TutorInterrupted => tutorCall.Token;

        public void InterruptTutor()
        {
            using var previous = tutorCall;
            tutorCall = new();
            previous.Cancel();
        }

        public string WorkspaceId { get; } = workspaceId;
        public string? Label { get; set; }
        public string Teacher { get; set; } = "";
        public string Student { get; set; } = "";
        public DateTimeOffset StartedAt { get; } = DateTimeOffset.UtcNow;
        public DateTimeOffset? PairedSince { get; set; }
        public TimeSpan PairedDuration { get; set; }
        public string Id { get; } = Guid.NewGuid().ToString();
        public long? LessonId { get; set; }
        public LessonReference? Document { get; set; }
        public IReadOnlyList<LessonReference> Documents { get; set; } = [];
        public StudyFocus? Focus { get; set; }
        public StudyViewport? Viewport { get; set; }
        public StudyFocus? StudentPlace { get; set; }
        public ListeningCue? Listening { get; set; }
        public string TutorMode { get; set; } = "off";
        public bool CloudRecordingEnabled { get; set; }
        public bool PairBrokenExplicitly { get; set; }
        public Dictionary<string, Seat> Seats { get; } = new();
        public Dictionary<string, RecordingActivity> Recordings { get; } = new();
        public (Guid Id, string Code, DateTimeOffset Expires)? RecordingStorageIssue { get; set; }
        public long Revision { get; set; }
        public long MediaEpoch { get; private set; }
        public DateTimeOffset LastRestart { get; set; }
        public (string Role, Guid Id)? Share { get; set; }
        public bool BothOnline => Online("teacher") && Online("student");

        public void ResetMedia()
        {
            MediaEpoch++;
            Share = null;
        }

        public RoomState Snapshot() => new(Id, Revision, MediaEpoch, Online("teacher"), Online("student"), TeacherReserved, Share?.Role,
            Recordings.Values.ToArray(), Focus, StudentPlace?.PageId, StudentPlace?.DocumentId, Listening, Viewport, TutorMode, CloudRecordingEnabled,
            StudentReserved);

        public bool Online(string role) => Seats.TryGetValue(role, out var seat) && seat.Connection is not null;

        // A student who lost signaling keeps the seat during the reconnect grace. The teacher's
        // recorder keeps capturing through that window instead of pausing on every blip.
        public bool StudentReserved => Seats.TryGetValue("student", out var student) &&
            student.Connection is null && student.ExpiresAt > DateTimeOffset.UtcNow;

        public bool TeacherReserved => Seats.TryGetValue("teacher", out var teacher) &&
            (teacher.Connection is not null || teacher.ExpiresAt > DateTimeOffset.UtcNow);
    }

    private sealed class Seat(string id, string role, string resumeKey, string connection)
    {
        private DateTimeOffset chatWindow;
        private int chatCount;
        private long studyWindow;
        private int studyCount;
        public string Id { get; } = id;
        public string Role { get; } = role;
        public string ResumeKey { get; } = resumeKey;
        public string? Connection { get; set; } = connection;

        public bool CanSendStudy()
        {
            var second = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            if (second != studyWindow)
            {
                studyWindow = second;
                studyCount = 0;
            }
            return ++studyCount <= 55;
        }
        public DateTimeOffset ExpiresAt { get; set; }

        public void LimitChat()
        {
            var now = DateTimeOffset.UtcNow;
            if (now - chatWindow >= TimeSpan.FromSeconds(10))
            {
                chatWindow = now;
                chatCount = 0;
            }
            if (chatCount >= 12) throw new HubException("Chat rate limit exceeded.");
            chatCount++;
        }
    }
}
