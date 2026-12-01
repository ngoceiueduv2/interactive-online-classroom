using System.Security.Cryptography;
using MySqlConnector;

internal sealed record Membership(string WorkspaceId, string Role, string TeacherName, string StudentName);
internal sealed record WorkspaceLinks(string WorkspaceId, string StudentId, string TeacherToken, string StudentToken);

internal sealed class ClassroomStore(IConfiguration configuration)
{
    private readonly string? connectionString = configuration.GetConnectionString("LearningDb");

    public async Task<bool> IsReadyAsync(CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(connectionString)) return false;
        await using var connection = await OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT workspace_id FROM workspaces LIMIT 1";
        await command.ExecuteScalarAsync(cancellationToken);
        return true;
    }

    public async Task InitializeAsync(CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        await using var stream = typeof(ClassroomStore).Assembly.GetManifestResourceStream("001_classroom.sql")!;
        using var reader = new StreamReader(stream);
        await ExecuteAsync(connection, null, await reader.ReadToEndAsync(cancellationToken), cancellationToken);
    }

    public async Task<WorkspaceLinks> CreateAsync(string teacherName, string studentName, CancellationToken cancellationToken)
    {
        var workspace = Guid.NewGuid().ToString();
        var student = Guid.NewGuid().ToString();
        var teacherToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var studentToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await using var connection = await OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        await ExecuteAsync(connection, transaction, "INSERT INTO students VALUES (@student, @name)",
            cancellationToken, ("@student", student), ("@name", studentName));
        await ExecuteAsync(connection, transaction, """
            INSERT INTO workspaces (workspace_id, student_id, teacher_name, teacher_capability, student_capability, created_at)
            VALUES (@workspace, @student, @teacherName, @teacher, @studentToken, UTC_TIMESTAMP(6))
            """, cancellationToken, ("@workspace", workspace), ("@student", student), ("@teacherName", teacherName),
            ("@teacher", Digest(teacherToken)), ("@studentToken", Digest(studentToken)));
        await transaction.CommitAsync(cancellationToken);
        return new(workspace, student, teacherToken, studentToken);
    }

    public async Task<Membership?> FindAsync(string token, CancellationToken cancellationToken)
    {
        if (token.Length != 64 || !token.All(char.IsAsciiHexDigit)) return null;
        await using var connection = await OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT w.workspace_id, IF(w.teacher_capability = @digest, 'teacher', 'student'), w.teacher_name, s.display_name
            FROM workspaces w JOIN students s ON s.student_id = w.student_id
            WHERE w.teacher_capability = @digest OR w.student_capability = @digest
            """;
        command.Parameters.AddWithValue("@digest", Digest(token));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new(reader.GetGuid(0).ToString("D"), reader.GetString(1), reader.GetString(2), reader.GetString(3))
            : null;
    }

    public async Task JoinAsync(string workspace, string session, string participant, string role,
        bool newSession, bool resumed, bool bothPresent, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        if (newSession)
        {
            await ExecuteAsync(connection, transaction, """
                UPDATE participation p JOIN sessions s ON s.session_id = p.session_id
                SET p.left_at = UTC_TIMESTAMP(6)
                WHERE s.workspace_id = @workspace AND s.ended_at IS NULL AND p.left_at IS NULL;
                UPDATE sessions SET ended_at = UTC_TIMESTAMP(6) WHERE workspace_id = @workspace AND ended_at IS NULL;
                INSERT INTO sessions (session_id, workspace_id, created_at) VALUES (@session, @workspace, UTC_TIMESTAMP(6));
                """, cancellationToken, ("@workspace", workspace), ("@session", session));
        }

        if (resumed)
        {
            await ExecuteAsync(connection, transaction, """
                UPDATE participation SET last_joined_at = UTC_TIMESTAMP(6), left_at = NULL,
                    reconnect_count = reconnect_count + 1 WHERE participant_id = @participant
                """, cancellationToken, ("@participant", participant));
        }
        else
        {
            await ExecuteAsync(connection, transaction, """
                INSERT INTO participation (participant_id, session_id, role, joined_at, last_joined_at)
                VALUES (@participant, @session, @role, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))
                """, cancellationToken, ("@participant", participant), ("@session", session), ("@role", role));
        }

        if (bothPresent)
            await ExecuteAsync(connection, transaction, "UPDATE sessions SET started_at = UTC_TIMESTAMP(6) WHERE session_id = @session AND started_at IS NULL",
                cancellationToken, ("@session", session));
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task LeaveAsync(string participant, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        await ExecuteAsync(connection, null, "UPDATE participation SET left_at = UTC_TIMESTAMP(6) WHERE participant_id = @participant AND left_at IS NULL",
            cancellationToken, ("@participant", participant));
    }

    public async Task EndAsync(string session, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        await ExecuteAsync(connection, transaction, """
            UPDATE participation SET left_at = UTC_TIMESTAMP(6) WHERE session_id = @session AND left_at IS NULL;
            UPDATE sessions SET ended_at = UTC_TIMESTAMP(6) WHERE session_id = @session AND ended_at IS NULL;
            """, cancellationToken, ("@session", session));
        await transaction.CommitAsync(cancellationToken);
    }

    private async Task<MySqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(connectionString)) throw new InvalidOperationException("LearningDb is not configured.");
        var connection = new MySqlConnection(connectionString);
        try
        {
            await connection.OpenAsync(cancellationToken);
            return connection;
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }

    private static byte[] Digest(string token) => SHA256.HashData(Convert.FromHexString(token));

    private static async Task ExecuteAsync(MySqlConnection connection, MySqlTransaction? transaction, string sql,
        CancellationToken cancellationToken, params (string Name, object Value)[] parameters)
    {
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = sql;
        foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }
}
