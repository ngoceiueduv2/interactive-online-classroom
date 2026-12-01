using System.Text.RegularExpressions;
using Microsoft.Net.Http.Headers;

internal static partial class LessonContent
{
    [GeneratedRegex(@"\A[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\z", RegexOptions.CultureInvariant)]
    private static partial Regex LessonIdPattern();

    [GeneratedRegex(@"\Av[1-9][0-9]{0,9}\z", RegexOptions.CultureInvariant)]
    private static partial Regex VersionPattern();

    [GeneratedRegex(@"\A[A-Za-z0-9][A-Za-z0-9_-]{0,96}\.(pdf|json)\z", RegexOptions.CultureInvariant)]
    private static partial Regex AssetPattern();

    public static void MapLessonContent(this WebApplication app)
    {
        var configuredRoot = app.Configuration["Content:Root"];
        var root = string.IsNullOrWhiteSpace(configuredRoot)
            ? Path.Combine(AppContext.BaseDirectory, "lesson-content")
            : Path.GetFullPath(configuredRoot, app.Environment.ContentRootPath);

        app.MapMethods("/lessons/{lessonId}/{version}/{asset}", [HttpMethods.Get, HttpMethods.Head],
            (string lessonId, string version, string asset, HttpContext context) => Read(root, lessonId, version, asset, context));
        app.MapMethods("/lessons/{**remaining}", [HttpMethods.Get, HttpMethods.Head], () => Results.NotFound());
    }

    private static IResult Read(string root, string lessonId, string version, string asset, HttpContext context)
    {
        if (!LessonIdPattern().IsMatch(lessonId) || !VersionPattern().IsMatch(version) || !AssetPattern().IsMatch(asset))
            return Results.NotFound();

        var lesson = new DirectoryInfo(Path.Combine(root, lessonId));
        var folder = new DirectoryInfo(Path.Combine(lesson.FullName, version));
        var file = new FileInfo(Path.Combine(folder.FullName, asset));
        if (!lesson.Exists || !folder.Exists || !file.Exists ||
            ((lesson.Attributes | folder.Attributes | file.Attributes) & FileAttributes.ReparsePoint) != 0)
            return Results.NotFound();

        // A published lesson version is immutable. Metadata changes must ship at a new version URL.
        var lastModified = file.LastWriteTimeUtc;
        var etag = new EntityTagHeaderValue($"\"{lastModified.Ticks:x}-{file.Length:x}\"");
        var pdf = asset.EndsWith(".pdf", StringComparison.Ordinal);
        context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
        return Results.File(file.FullName, pdf ? "application/pdf" : "application/json; charset=utf-8",
            lastModified: lastModified, entityTag: etag, enableRangeProcessing: pdf);
    }
}
