using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using MySqlConnector;

internal static class Maintenance
{
    public static async Task<int> RunAsync(string[] args)
    {
        var configuration = new ConfigurationBuilder().AddEnvironmentVariables().Build();
        var store = new ClassroomStore(configuration, new EphemeralDataProtectionProvider());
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
