using System.Text.RegularExpressions;
using Microsoft.Net.Http.Headers;

internal sealed partial class LessonContent(IConfiguration configuration, IWebHostEnvironment environment)
{
    private readonly string root = string.IsNullOrWhiteSpace(configuration["Content:Root"])
        ? Path.Combine(AppContext.BaseDirectory, "lesson-content")
        : Path.GetFullPath(configuration["Content:Root"]!, environment.ContentRootPath);

    [GeneratedRegex(@"\A[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\z", RegexOptions.CultureInvariant)]
    private static partial Regex LessonIdPattern();

    [GeneratedRegex(@"\Av[1-9][0-9]{0,9}\z", RegexOptions.CultureInvariant)]
    private static partial Regex VersionPattern();

    [GeneratedRegex(@"\A[A-Za-z0-9][A-Za-z0-9_-]{0,96}\.(pdf|json|mp3|mp4|png|jpg|jpeg|webp|svg)\z", RegexOptions.CultureInvariant)]
    private static partial Regex AssetPattern();

    public static bool ValidId(string? id) => id is not null && LessonIdPattern().IsMatch(id);

    public IEnumerable<(string Id, int Version)> Versions()
    {
        var folder = new DirectoryInfo(root);
        if (!folder.Exists) yield break;
        foreach (var lesson in folder.EnumerateDirectories())
        {
            if (!ValidId(lesson.Name) || (lesson.Attributes & FileAttributes.ReparsePoint) != 0) continue;
            foreach (var version in lesson.EnumerateDirectories())
                if (VersionPattern().IsMatch(version.Name) && int.TryParse(version.Name.AsSpan(1), out var number))
                    yield return (lesson.Name, number);
        }
    }

    public FileInfo? Find(string lessonId, string version, string asset)
    {
        if (!ValidId(lessonId) || !VersionPattern().IsMatch(version) || !AssetPattern().IsMatch(asset))
            return null;

        var lesson = new DirectoryInfo(Path.Combine(root, lessonId));
        var folder = new DirectoryInfo(Path.Combine(lesson.FullName, version));
        var file = new FileInfo(Path.Combine(folder.FullName, asset));
        if (!lesson.Exists || !folder.Exists || !file.Exists ||
            ((lesson.Attributes | folder.Attributes | file.Attributes) & FileAttributes.ReparsePoint) != 0)
            return null;
        return file;
    }
}

internal static class LessonContentEndpoints
{
    public static void MapLessonContent(this WebApplication app)
    {
        app.MapMethods("/lessons/{lessonId}/{version}/{asset}", [HttpMethods.Get, HttpMethods.Head],
            (string lessonId, string version, string asset, LessonContent content, LessonAssetProtection protection, HttpContext context) =>
                ReadAsync(content.Find(lessonId, version, asset), lessonId, version, asset, protection, context));
        app.MapMethods("/lessons/{**remaining}", [HttpMethods.Get, HttpMethods.Head], () => Results.NotFound());
    }

    private static async Task<IResult> ReadAsync(
        FileInfo? file,
        string lessonId,
        string version,
        string asset,
        LessonAssetProtection protection,
        HttpContext context)
    {
        if (file is null) return Results.NotFound();
        // A published lesson version is immutable. Metadata changes must ship at a new version URL.
        var lastModified = file.LastWriteTimeUtc;
        var etag = new EntityTagHeaderValue($"\"{lastModified.Ticks:x}-{file.Length:x}\"");
        var extension = Path.GetExtension(asset);
        if (extension.Equals(".json", StringComparison.OrdinalIgnoreCase))
        {
            context.Response.Headers.XContentTypeOptions = "nosniff";
            if (context.Request.Headers.TryGetValue("X-Lesson-Ticket", out var rawTicket) &&
                !string.IsNullOrWhiteSpace(rawTicket))
            {
                if (!protection.TryValidate(rawTicket.ToString(), out var ticket))
                    return Results.Unauthorized();
                if (!ticket.Allows(lessonId, version))
                    return Results.StatusCode(StatusCodes.Status403Forbidden);
                context.Response.Headers.CacheControl = "private, no-store";
                if (HttpMethods.IsHead(context.Request.Method))
                    return Results.Ok();
                var encrypted = await protection.EncryptJsonFileAsync(
                    file,
                    $"{lessonId}/{version}/{asset}",
                    ticket.AssetKey,
                    context.RequestAborted);
                return Results.Bytes(encrypted, "application/octet-stream");
            }

            if (context.User.Identity?.IsAuthenticated == true)
            {
                context.Response.Headers.CacheControl = "private, no-cache";
                return Results.File(file.FullName, "application/json; charset=utf-8",
                    lastModified: lastModified, entityTag: etag);
            }

            return Results.Unauthorized();
        }

        var type = extension switch
        {
            ".pdf" => "application/pdf",
            ".mp3" => "audio/mpeg",
            ".mp4" => "video/mp4",
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".webp" => "image/webp",
            ".svg" => "image/svg+xml",
            _ => "application/octet-stream"
        };
        context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        if (extension == ".svg")
            context.Response.Headers.ContentSecurityPolicy = "sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";
        return Results.File(file.FullName, type,
            lastModified: lastModified, entityTag: etag, enableRangeProcessing: extension is ".pdf" or ".mp3" or ".mp4");
    }
}
