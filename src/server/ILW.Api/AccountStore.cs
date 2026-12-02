using Microsoft.AspNetCore.Identity;
using MySqlConnector;

internal sealed record Account(Guid Id, string Username, string DisplayName, string Role);

internal sealed class AccountStore(ClassroomStore database, IPasswordHasher<string> passwords)
{
    private readonly string dummyHash = passwords.HashPassword("", Guid.NewGuid().ToString("N"));

    public static string? NormalizeUsername(string? input)
    {
        var username = input?.Trim().ToLowerInvariant();
        return username is { Length: >= 3 and <= 32 } && char.IsAsciiLetterOrDigit(username[0]) &&
               username.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or '-')
            ? username : null;
    }

    public static bool IsValidPassword(string? password) => password is { Length: >= 8 and <= 128 };

    public async Task<Account?> AuthenticateAsync(string username, string password, CancellationToken cancellationToken)
    {
        var row = await FindAsync(username, cancellationToken);
        var result = passwords.VerifyHashedPassword(username, row?.Hash ?? dummyHash, password);
        return result == PasswordVerificationResult.Failed || row?.Account.Role != "admin" ? null : row.Value.Account;
    }

    public async Task<IReadOnlyList<Account>> ListParticipantsAsync(CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT account_id, username, display_name, role
            FROM accounts WHERE role IN ('teacher', 'student') ORDER BY username
            """;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var accounts = new List<Account>();
        while (await reader.ReadAsync(cancellationToken)) accounts.Add(ReadAccount(reader));
        return accounts;
    }

    public async Task<Account> CreateAsync(string username, string displayName, string role, string? password, CancellationToken cancellationToken)
    {
        var id = Guid.NewGuid();
        var account = new Account(id, username, displayName, role);
        var hash = password is null ? null : passwords.HashPassword(username, password);
        await using var connection = await database.OpenAsync(cancellationToken);
        await using var transaction = await connection.BeginTransactionAsync(cancellationToken);
        var student = role == "student" ? id.ToString("D") : null;
        if (student is not null)
            await ClassroomStore.ExecuteAsync(connection, transaction, """
                INSERT INTO students (student_id, display_name) VALUES (@student, @name)
                """, cancellationToken, ("@student", student), ("@name", displayName));
        await ClassroomStore.ExecuteAsync(connection, transaction, """
            INSERT INTO accounts (account_id, username, display_name, password_hash, role, student_id)
            VALUES (@id, @username, @name, @hash, @role, @student)
            """, cancellationToken, ("@id", id.ToString("D")), ("@username", username), ("@name", displayName),
            ("@hash", (object?)hash ?? DBNull.Value), ("@role", role), ("@student", (object?)student ?? DBNull.Value));
        await transaction.CommitAsync(cancellationToken);
        return account;
    }

    public async Task SeedAsync(IConfiguration configuration, CancellationToken cancellationToken)
    {
        var admin = NormalizeUsername(configuration["AdminUsername"]);
        var adminPassword = configuration["AdminPassword"];
        var teachers = configuration.GetValue("TeacherCount", 2);
        var students = configuration.GetValue("StudentCount", 2);
        if (admin is null || !IsValidPassword(adminPassword) || teachers is < 1 or > 20 || students is < 1 or > 20)
            throw new InvalidOperationException("Check the local Seed configuration for the admin and participant accounts.");

        var fixtures = new List<(string Username, string Role, string? Password)> { (admin, "admin", adminPassword) };
        fixtures.AddRange(Enumerable.Range(1, teachers).Select(i => ($"teacher{i}", "teacher", (string?)null)));
        fixtures.AddRange(Enumerable.Range(1, students).Select(i => ($"student{i}", "student", (string?)null)));
        if (fixtures.Count != fixtures.Select(fixture => fixture.Username).Distinct().Count())
            throw new InvalidOperationException("The seed admin username overlaps a participant username.");

        foreach (var (username, role, password) in fixtures)
            await EnsureAccountAsync(username, role, password, cancellationToken);
    }

    public async Task EnsureAccountAsync(string username, string role, string? password, CancellationToken cancellationToken)
    {
        var existing = await FindAsync(username, cancellationToken);
        if (existing is null)
        {
            try
            {
                await CreateAsync(username, username, role, password, cancellationToken);
                return;
            }
            catch (MySqlException error) when (error.ErrorCode == MySqlErrorCode.DuplicateKeyEntry)
            {
                existing = await FindAsync(username, cancellationToken);
            }
        }
        if (existing?.Account.Role != role)
            throw new InvalidOperationException("The username is already assigned to a different account role.");
    }

    private async Task<(Account Account, string? Hash)?> FindAsync(string username, CancellationToken cancellationToken)
    {
        await using var connection = await database.OpenAsync(cancellationToken);
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT account_id, username, display_name, role, password_hash
            FROM accounts WHERE username = @username
            """;
        command.Parameters.AddWithValue("@username", username);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken) ? (ReadAccount(reader), reader.IsDBNull(4) ? null : reader.GetString(4)) : null;
    }

    private static Account ReadAccount(MySqlDataReader reader) =>
        new(reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetString(3));
}
