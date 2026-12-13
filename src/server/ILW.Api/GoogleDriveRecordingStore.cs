using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

internal sealed record DriveFile(long Bytes, string? Mime, bool Trashed);
internal sealed record DriveQuota(long Used, long? Limit);
internal sealed class DriveAuthorizationRequiredException() :
    HttpRequestException("Google Drive authorization must be renewed.", null, HttpStatusCode.BadRequest);
internal sealed class DriveStorageException(string code, HttpStatusCode status) :
    HttpRequestException("Google Drive storage is unavailable.", null, status)
{
    public string Code => code;
}

internal interface IRecordingCloudStore
{
    Task<string> AllocateAsync(CancellationToken cancellation);
    Task<Uri> OpenUploadAsync(string file, DateTime month, CancellationToken cancellation);
    Uri UploadLocation(string value);
    Task<DriveFile?> InspectAsync(string file, CancellationToken cancellation);
    Task<DriveCheckpoint> CheckpointAsync(Uri upload, long? size, CancellationToken cancellation);
    Task DeleteAsync(string file, CancellationToken cancellation);
    Task<HttpResponseMessage> StreamAsync(string file, RangeHeaderValue? range, CancellationToken cancellation);
    Task<DriveQuota> QuotaAsync(CancellationToken cancellation);
    Task<bool> CanAddToRootAsync(string folder, CancellationToken cancellation);
}

internal sealed class GoogleDriveRecordingStore(
    IHttpClientFactory factory, RecordingPolicy policy, IConfiguration configuration, IWebHostEnvironment environment,
    ILogger<GoogleDriveRecordingStore> logger)
    : IRecordingCloudStore
{
    private readonly SemaphoreSlim credentials = new(1);
    private readonly SemaphoreSlim months = new(1);
    private readonly Dictionary<(string Root, string Month), string> folders = new();
    private (string Value, DateTimeOffset Expires) token;
    private sealed record CachedQuota(DriveQuota Value, DateTimeOffset Expires);
    private volatile CachedQuota? quota;
    private long checkAuthorizationAfter;
    private readonly Uri? testEndpoint = environment.IsDevelopment() &&
        Uri.TryCreate(configuration["Recording:GoogleDrive:TestEndpoint"], UriKind.Absolute, out var endpoint) &&
        endpoint.IsLoopback && endpoint.Scheme == "http" ? endpoint : null;

    public async Task<string> AllocateAsync(CancellationToken cancellation)
    {
        using var response = await RequestAsync(HttpMethod.Get, "/drive/v3/files/generateIds?count=1&space=drive", cancellation);
        using var body = await JsonAsync(response, cancellation);
        return Id(body.RootElement.GetProperty("ids")[0].GetString());
    }

    public async Task<Uri> OpenUploadAsync(string file, DateTime month, CancellationToken cancellation)
    {
        file = Id(file);
        var parent = await MonthAsync(month, cancellation);
        // A client-generated Drive ID makes a repeat of this create safe after an ambiguous response.
        using (var response = await RequestAsync(HttpMethod.Post, "/drive/v3/files?fields=id", cancellation,
            JsonContent.Create(new { id = file, name = file + ".webm", mimeType = RecordingPolicy.Mime, parents = new[] { parent } })))
        {
            if (response.StatusCode != HttpStatusCode.Conflict) response.EnsureSuccessStatusCode();
        }
        using var upload = await RequestAsync(HttpMethod.Patch,
            $"/upload/drive/v3/files/{file}?uploadType=resumable&fields=id,size,mimeType", cancellation,
            JsonContent.Create(new { mimeType = RecordingPolicy.Mime }), request =>
            {
                request.Headers.TryAddWithoutValidation("Origin", policy.Origin);
                request.Headers.TryAddWithoutValidation("X-Upload-Content-Type", RecordingPolicy.Mime);
            });
        upload.EnsureSuccessStatusCode();
        return UploadLocation(upload.Headers.Location?.OriginalString ?? "");
    }

    public Uri UploadLocation(string value)
    {
        var origin = Api("/");
        if (Uri.TryCreate(value, UriKind.Absolute, out var url) &&
            url.GetLeftPart(UriPartial.Authority) == origin.GetLeftPart(UriPartial.Authority) &&
            url.AbsolutePath.StartsWith("/upload/drive/v3/files", StringComparison.Ordinal) &&
            url.Query.Contains("upload_id=", StringComparison.Ordinal) && string.IsNullOrEmpty(url.Fragment) &&
            string.IsNullOrEmpty(url.UserInfo))
            return url;
        throw new InvalidDataException("The upload location was invalid.");
    }

    public async Task<DriveFile?> InspectAsync(string file, CancellationToken cancellation)
    {
        using var response = await RequestAsync(HttpMethod.Get, $"/drive/v3/files/{Id(file)}?fields=size,mimeType,trashed", cancellation);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        using var body = await JsonAsync(response, cancellation);
        var item = body.RootElement;
        return new(Number(item, "size") ?? 0,
            item.TryGetProperty("mimeType", out var mime) ? mime.GetString() : null,
            item.TryGetProperty("trashed", out var trashed) && trashed.GetBoolean());
    }

    public async Task DeleteAsync(string file, CancellationToken cancellation)
    {
        using var response = await RequestAsync(HttpMethod.Delete, $"/drive/v3/files/{Id(file)}", cancellation);
        if (response.StatusCode != HttpStatusCode.NotFound) response.EnsureSuccessStatusCode();
    }

    public async Task<DriveCheckpoint> CheckpointAsync(Uri upload, long? size, CancellationToken cancellation)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, upload) { Content = new ByteArrayContent([]) };
        request.Content.Headers.TryAddWithoutValidation("Content-Range", $"bytes */{size?.ToString() ?? "*"}");
        using var response = await factory.CreateClient("RecordingDrive").SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellation);
        if (response.StatusCode == HttpStatusCode.NotFound) return new(0, false, true);
        if (response.StatusCode is HttpStatusCode.OK or HttpStatusCode.Created) return new(0, true, false);
        await CheckStorageErrorAsync(response, cancellation);
        if ((int)response.StatusCode != 308) throw new HttpRequestException("Upload checkpoint unavailable.");
        if (!response.Headers.TryGetValues("Range", out var values)) return new(0, false, false);
        if (!RangeHeaderValue.TryParse(values.Single().Replace(" ", ""), out var range) ||
            range.Unit != "bytes" || range.Ranges.Count != 1 || range.Ranges.First() is not { From: 0, To: { } last } ||
            last >= RecordingPolicy.HardMaxBytes)
            throw new InvalidDataException("Upload checkpoint was invalid.");
        return new(last + 1, false, false);
    }

    public Task<HttpResponseMessage> StreamAsync(string file, RangeHeaderValue? range, CancellationToken cancellation) =>
        RequestAsync(HttpMethod.Get, $"/drive/v3/files/{Id(file)}?alt=media", cancellation, configure: request => request.Headers.Range = range);

    public async Task<DriveQuota> QuotaAsync(CancellationToken cancellation)
    {
        RequireDriveAuthorization();
        if (quota is { } previous && previous.Expires > DateTimeOffset.UtcNow) return previous.Value;
        using var response = await RequestAsync(HttpMethod.Get, "/drive/v3/about?fields=storageQuota", cancellation);
        using var body = await JsonAsync(response, cancellation);
        var storage = body.RootElement.GetProperty("storageQuota");
        var value = new DriveQuota(Number(storage, "usage") ?? 0, Number(storage, "limit"));
        quota = new(value, DateTimeOffset.UtcNow.AddMinutes(15));
        return value;
    }

    public async Task<bool> CanAddToRootAsync(string folder, CancellationToken cancellation)
    {
        using var response = await RequestAsync(HttpMethod.Get,
            $"/drive/v3/files/{Id(folder)}?fields=mimeType,trashed,capabilities(canAddChildren)&supportsAllDrives=true", cancellation);
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden) return false;
        using var body = await JsonAsync(response, cancellation);
        var root = body.RootElement;
        return root.TryGetProperty("mimeType", out var type) && type.GetString() == "application/vnd.google-apps.folder" &&
            root.TryGetProperty("trashed", out var trashed) && trashed.ValueKind == JsonValueKind.False &&
            root.TryGetProperty("capabilities", out var capabilities) &&
            capabilities.TryGetProperty("canAddChildren", out var add) && add.ValueKind == JsonValueKind.True;
    }

    private async Task<string> MonthAsync(DateTime month, CancellationToken cancellation)
    {
        var name = month.ToString("yyyy-MM", System.Globalization.CultureInfo.InvariantCulture);
        var root = Id(policy.RootFolder);
        var key = (root, name);
        await months.WaitAsync(cancellation);
        try
        {
            if (folders.TryGetValue(key, out var cached)) return cached;
            var filter = $"'{root}' in parents and name = '{name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
            using var list = await RequestAsync(HttpMethod.Get,
                "/drive/v3/files?fields=files(id)&pageSize=1&q=" + Uri.EscapeDataString(filter), cancellation);
            using var items = await JsonAsync(list, cancellation);
            var files = items.RootElement.GetProperty("files");
            string folder;
            if (files.GetArrayLength() > 0)
                folder = Id(files[0].GetProperty("id").GetString());
            else
            {
                using var create = await RequestAsync(HttpMethod.Post, "/drive/v3/files?fields=id", cancellation,
                    JsonContent.Create(new { name, mimeType = "application/vnd.google-apps.folder", parents = new[] { root } }));
                using var created = await JsonAsync(create, cancellation);
                folder = Id(created.RootElement.GetProperty("id").GetString());
            }
            if (folders.Count >= 12) folders.Clear();
            return folders[key] = folder;
        }
        finally { months.Release(); }
    }

    private async Task<HttpResponseMessage> RequestAsync(HttpMethod method, string path, CancellationToken cancellation,
        HttpContent? content = null, Action<HttpRequestMessage>? configure = null)
    {
        for (var attempt = 0; ; attempt++)
        {
            var request = new HttpRequestMessage(method, Api(path)) { Content = content };
            HttpResponseMessage response;
            try
            {
                request.Headers.Authorization = new("Bearer", await AccessTokenAsync(cancellation));
                configure?.Invoke(request);
                response = await factory.CreateClient("RecordingDrive").SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellation);
            }
            finally
            {
                // Keep the caller-owned body reusable for one authorization retry.
                request.Content = null;
                request.Dispose();
            }
            try
            {
                if (response.StatusCode == HttpStatusCode.Unauthorized)
                {
                    await credentials.WaitAsync(cancellation);
                    try
                    {
                        token = default;
                        quota = null;
                    }
                    finally { credentials.Release(); }
                    // An access token can expire early or be revoked in rotation. Refresh it once
                    // before reporting that the owner must authorize Drive again.
                    if (attempt == 0)
                    {
                        response.Dispose();
                        continue;
                    }
                    throw new DriveAuthorizationRequiredException();
                }
                await CheckStorageErrorAsync(response, cancellation);
                return response;
            }
            catch
            {
                response.Dispose();
                throw;
            }
        }
    }

    private async Task<string> AccessTokenAsync(CancellationToken cancellation)
    {
        await credentials.WaitAsync(cancellation);
        try
        {
            RequireDriveAuthorization();
            if (token.Expires > DateTimeOffset.UtcNow) return token.Value;
            var values = new Dictionary<string, string>
            {
                ["client_id"] = policy.ClientId!, ["client_secret"] = policy.ClientSecret!,
                ["refresh_token"] = policy.RefreshToken!, ["grant_type"] = "refresh_token"
            };
            var endpoint = testEndpoint is null ? new Uri("https://oauth2.googleapis.com/token") : new Uri(testEndpoint, "/token");
            using var form = new FormUrlEncodedContent(values);
            using var response = await factory.CreateClient("RecordingDrive").PostAsync(endpoint, form, cancellation);
            if (response.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Unauthorized &&
                await RequiresNewCredentialsAsync(response, cancellation))
            {
                quota = null;
                Interlocked.Exchange(ref checkAuthorizationAfter, DateTimeOffset.UtcNow.AddMinutes(1).ToUnixTimeSeconds());
                logger.LogWarning("Google Drive OAuth requires reauthorization.");
                throw new DriveAuthorizationRequiredException();
            }
            using var body = await JsonAsync(response, cancellation);
            var value = body.RootElement.GetProperty("access_token").GetString();
            if (string.IsNullOrWhiteSpace(value)) throw new InvalidDataException("The OAuth response was incomplete.");
            var ttl = body.RootElement.GetProperty("expires_in").GetInt32();
            if (ttl <= 0) throw new InvalidDataException("The OAuth lifetime was invalid.");
            var lifetime = Math.Min(ttl, 3600);
            token = (value, DateTimeOffset.UtcNow.AddSeconds(lifetime - Math.Min(300, lifetime / 10)));
            Interlocked.Exchange(ref checkAuthorizationAfter, 0);
            return value;
        }
        finally { credentials.Release(); }
    }

    private void RequireDriveAuthorization()
    {
        if (Interlocked.Read(ref checkAuthorizationAfter) > DateTimeOffset.UtcNow.ToUnixTimeSeconds())
            throw new DriveAuthorizationRequiredException();
    }

    private static async Task<bool> RequiresNewCredentialsAsync(HttpResponseMessage response, CancellationToken cancellation)
    {
        try
        {
            await using var stream = await response.Content.ReadAsStreamAsync(cancellation);
            using var error = await JsonDocument.ParseAsync(stream, cancellationToken: cancellation);
            return error.RootElement.ValueKind == JsonValueKind.Object &&
                error.RootElement.TryGetProperty("error", out var code) &&
                code.ValueKind == JsonValueKind.String && code.GetString() is "invalid_grant" or "invalid_client" or "unauthorized_client";
        }
        catch (JsonException) { return false; }
    }

    private async Task CheckStorageErrorAsync(HttpResponseMessage response, CancellationToken cancellation)
    {
        if (response.StatusCode == HttpStatusCode.InsufficientStorage)
        {
            quota = null;
            throw new DriveStorageException("quota_exceeded", response.StatusCode);
        }
        if (response.StatusCode != HttpStatusCode.Forbidden) return;
        try
        {
            var json = await response.Content.ReadAsStringAsync(cancellation);
            using var body = JsonDocument.Parse(json);
            if (body.RootElement.ValueKind != JsonValueKind.Object ||
                !body.RootElement.TryGetProperty("error", out var error) ||
                error.ValueKind != JsonValueKind.Object ||
                !error.TryGetProperty("errors", out var details) ||
                details.ValueKind != JsonValueKind.Array) return;
            foreach (var detail in details.EnumerateArray())
            {
                if (detail.ValueKind != JsonValueKind.Object ||
                    !detail.TryGetProperty("reason", out var reason) ||
                    reason.ValueKind != JsonValueKind.String) continue;
                if (reason.GetString() is "storageQuotaExceeded" or "teamDriveFileLimitExceeded")
                {
                    quota = null;
                    throw new DriveStorageException("quota_exceeded", response.StatusCode);
                }
                if (reason.GetString() is "insufficientFilePermissions" or "appNotAuthorizedToFile")
                    throw new DriveStorageException("storage_permission", response.StatusCode);
            }
        }
        catch (JsonException) { }
    }

    private Uri Api(string path) => new(testEndpoint ?? new Uri("https://www.googleapis.com"), path);

    private static string Id(string? value) =>
        value is { Length: >= 1 and <= 160 } && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_')
            ? value : throw new InvalidDataException("The Drive identifier was invalid.");

    private static long? Number(JsonElement value, string key) =>
        value.TryGetProperty(key, out var element) && long.TryParse(element.ToString(), out var result) && result >= 0
            ? result : null;

    private static async Task<JsonDocument> JsonAsync(HttpResponseMessage response, CancellationToken cancellation)
    {
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(cancellation);
        return await JsonDocument.ParseAsync(stream, cancellationToken: cancellation);
    }
}
