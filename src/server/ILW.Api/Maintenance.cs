using Microsoft.AspNetCore.Identity;
using MySqlConnector;

internal static class Maintenance
{
    public static async Task<int> RunAsync(string[] args)
    {
        var configuration = new ConfigurationBuilder()
            .SetBasePath(AppContext.BaseDirectory)
            .AddJsonFile("appsettings.Production.json", optional: true)
            .AddEnvironmentVariables().Build();
        var store = new ClassroomStore(configuration);
        using var stopping = new CancellationTokenSource();
        Console.CancelKeyPress += (_, eventArgs) =>
        {
            eventArgs.Cancel = true;
            stopping.Cancel();
        };

        try
        {
            if (args[0] == "migrate-db")
            {
                await store.InitializeAsync(stopping.Token);
                Console.WriteLine("Database migrations applied.");
                return 0;
            }

            if (args[0] == "list-admins")
            {
                await using var connection = await store.OpenAsync(stopping.Token);
                using var command = connection.CreateCommand();
                command.CommandText = "SELECT username FROM accounts WHERE role = 'admin' ORDER BY username";
                await using var rows = await command.ExecuteReaderAsync(stopping.Token);
                while (await rows.ReadAsync(stopping.Token)) Console.WriteLine(rows.GetString(0));
                return 0;
            }

            var username = AccountStore.NormalizeUsername(args[1]);
            var password = await Console.In.ReadLineAsync(stopping.Token);
            if (username is null || !AccountStore.IsValidPassword(password))
                throw new InvalidOperationException("Use a valid admin username and an 8–128 character password on stdin.");
            var accounts = new AccountStore(store, new PasswordHasher<string>());
            await accounts.EnsureAccountAsync(username, "admin", password, stopping.Token);
            Console.WriteLine("Admin account is available. An existing password is preserved.");
            return 0;
        }
        catch (Exception error) when (error is MySqlException or ArgumentException or InvalidOperationException or OperationCanceledException)
        {
            Console.Error.WriteLine(error is InvalidOperationException
                ? error.Message
                : "Maintenance failed. Check the database configuration, connection and privileges.");
            return 1;
        }
    }
}
