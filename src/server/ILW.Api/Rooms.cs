using Microsoft.AspNetCore.SignalR;
using MySqlConnector;

internal sealed record RoomState(string SessionId, long Revision, long MediaEpoch, bool TeacherOnline, bool StudentOnline,
    string? ShareOwner, IReadOnlyList<RecordingPermission> Recordings, StudyFocus? Focus, string? StudentPage);
internal sealed record RecordingPermission(Guid Id, string Role, string Status);
internal sealed record RoomMember(string WorkspaceId, string SessionId, string Role, LessonReference? Document);
internal sealed record StudyFocus(string PageId, string? QuestionId);
internal sealed record StudySignal(string PageId, string Kind, System.Text.Json.JsonElement Payload);
internal sealed record JoinResult(string WorkspaceId, string Role, string TeacherName, string StudentName, RoomState State, LessonReference? Document);
internal sealed record Relay(long Epoch, string Kind, System.Text.Json.JsonElement Payload);

internal sealed class Rooms(ClassroomStore store, LessonStore lessons, IHubContext<ClassroomHub> hub, ILogger<Rooms> logger) : BackgroundService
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
            room ??= new Room(member.WorkspaceId);
            room.Document = member.Document;
            room.Seats.TryGetValue(member.Role, out var previous);
            var reserved = previous is not null && previous.ExpiresAt > DateTimeOffset.UtcNow;
            if (previous?.Connection is not null)
                throw new HubException("This seat is already in use.");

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
            if (!resumed || retainedEpoch != room.MediaEpoch) room.ResetMedia();
            rooms[member.WorkspaceId] = room;
            connections.Add(connection, (room, seat));
            await PublishAsync(room, connection);
            return new(member.WorkspaceId, member.Role, member.TeacherName, member.StudentName, room.Snapshot(), member.Document);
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
            if (brokePair) room.PairBrokenExplicitly = !keepSeat;
            seat.Connection = null;
            seat.ExpiresAt = keepSeat ? observedAt.Add(ReconnectGrace) : DateTimeOffset.MinValue;
            var bothLeft = !keepSeat && !brokePair && room.PairBrokenExplicitly;
            room.Recordings.Clear();
            if (keepSeat) room.Share = null;
            else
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
            if (signal.Kind == "offer" && seat.Role != "teacher" || signal.Kind == "answer" && seat.Role != "student")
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

    public async Task<Guid> RequestRecordingAsync(string connection, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (!room.BothOnline) throw new HubException("Both participants must be present for recording.");
            if (room.Recordings.TryGetValue(seat.Role, out var existing) && existing.Status != "declined")
                throw new HubException("A recording request is already active.");
            var id = Guid.NewGuid();
            room.Recordings[seat.Role] = new(id, seat.Role, "requested");
            await PublishAsync(room);
            return id;
        }
        finally { gate.Release(); }
    }

    public async Task RespondRecordingAsync(string connection, Guid id, bool approved, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            var recording = room.Recordings.Values.SingleOrDefault(item => item.Id == id);
            if (!room.BothOnline || recording is null || recording.Role == seat.Role || recording.Status != "requested")
                throw new HubException("This recording request is no longer available.");
            room.Recordings[recording.Role] = recording with { Status = approved ? "approved" : "declined" };
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task StartRecordingAsync(string connection, Guid id, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (!room.BothOnline || !room.Recordings.TryGetValue(seat.Role, out var recording) ||
                recording.Id != id || recording.Status != "approved")
                throw new HubException("Recording requires consent.");
            room.Recordings[seat.Role] = recording with { Status = "recording" };
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task EndRecordingAsync(string connection, Guid id, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, _) = RequireJoined(connection);
            var recording = room.Recordings.Values.SingleOrDefault(item => item.Id == id);
            if (recording is null) return;
            room.Recordings.Remove(recording.Role);
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task<RoomMember> GetMemberAsync(string connection, bool sendingChat, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (sendingChat) seat.LimitChat();
            return new(room.WorkspaceId, room.Id, seat.Role, room.Document);
        }
        finally { gate.Release(); }
    }

    public async Task SetStudyPlaceAsync(string connection, string pageId, string? questionId, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            if (seat.Role == "teacher")
            {
                var focus = new StudyFocus(pageId, questionId);
                if (room.Focus == focus) return;
                room.Focus = focus;
            }
            else
            {
                if (questionId is not null) throw new HubException("Only the teacher changes lesson focus.");
                if (room.StudentPage == pageId) return;
                room.StudentPage = pageId;
            }
            await PublishAsync(room);
        }
        finally { gate.Release(); }
    }

    public async Task SendStudyAsync(string connection, StudySignal signal, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var (room, seat) = RequireJoined(connection);
            var peer = room.Seats.Values.FirstOrDefault(candidate => candidate.Role != seat.Role && candidate.Connection is not null);
            if (peer?.Connection is null || !seat.CanSendStudy()) return;
            await hub.Clients.Client(peer.Connection).SendAsync("StudySignal", room.WorkspaceId, signal, cancellationToken);
        }
        finally { gate.Release(); }
    }

    public async Task BroadcastAsync(string workspace, string eventName, object message)
    {
        await gate.WaitAsync();
        try
        {
            if (!rooms.TryGetValue(workspace, out var room)) return;
            var recipients = room.Seats.Values.Select(seat => seat.Connection).OfType<string>().ToArray();
            await hub.Clients.Clients(recipients).SendAsync(eventName, workspace, message);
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
        public string WorkspaceId { get; } = workspaceId;
        public string Id { get; } = Guid.NewGuid().ToString();
        public long? LessonId { get; set; }
        public LessonReference? Document { get; set; }
        public StudyFocus? Focus { get; set; }
        public string? StudentPage { get; set; }
        public bool PairBrokenExplicitly { get; set; }
        public Dictionary<string, Seat> Seats { get; } = new();
        public Dictionary<string, RecordingPermission> Recordings { get; } = new();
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

        public RoomState Snapshot() => new(Id, Revision, MediaEpoch, Online("teacher"), Online("student"), Share?.Role,
            Recordings.Values.ToArray(), Focus, StudentPage);

        private bool Online(string role) => Seats.TryGetValue(role, out var seat) && seat.Connection is not null;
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
