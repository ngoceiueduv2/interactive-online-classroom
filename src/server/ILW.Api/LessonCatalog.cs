using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

internal sealed record LessonReference(string Id, int Version, string Title)
{
    public string ManifestPath => $"/lessons/{Id}/v{Version}/manifest.json";
    public Guid? DocumentId { get; init; }
}

internal sealed record CatalogField(string Id, string QuestionId, string PageId, string Type, int? MaxLength,
    bool Multiline, IReadOnlySet<string> Options);
internal sealed record LessonIndex(LessonReference Reference, byte[] Hash, IReadOnlyList<string> Pages,
    IReadOnlyDictionary<string, CatalogField> Fields, IReadOnlyDictionary<string, IReadOnlySet<string>> Audio);

internal sealed class LessonCatalog(LessonContent content) : IDisposable
{
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 32 });
    private static readonly JsonSerializerOptions json = new(JsonSerializerDefaults.Web);

    public async Task<IReadOnlyList<LessonReference>> ListAsync(CancellationToken cancellationToken)
    {
        var result = new List<LessonReference>();
        foreach (var (id, version) in content.Versions())
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                if (await ReadAsync(id, version, cancellationToken) is { } package)
                    result.Add(package.Reference);
            }
            catch (InvalidDataException) { /* A malformed package is excluded from the picker. */ }
        }
        return result.OrderBy(book => book.Title, StringComparer.CurrentCultureIgnoreCase)
            .ThenByDescending(book => book.Version).ToArray();
    }

    public async Task<LessonIndex?> ReadAsync(string id, int version, CancellationToken cancellationToken)
    {
        var key = (id, version);
        if (cache.TryGetValue<LessonIndex>(key, out var existing)) return existing;

        var folder = FormattableString.Invariant($"v{version}");
        var manifestFile = content.Find(id, folder, "manifest.json");
        if (manifestFile is null) return null;

        using var digest = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        try
        {
            var manifest = await LoadAsync<Manifest>(manifestFile, digest, cancellationToken);
            if (manifest.SchemaVersion != 1 || manifest.LessonId != id || manifest.Version != version ||
                manifest.Title is not { Length: >= 1 and <= 200 } || string.IsNullOrWhiteSpace(manifest.Title) ||
                manifest.Pages is not { Length: > 0 }) throw InvalidPackage();

            var pages = new List<string>(manifest.Pages.Length);
            var pageIds = new HashSet<string>(StringComparer.Ordinal);
            var files = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "manifest.json" };
            var fields = new Dictionary<string, CatalogField>(StringComparer.Ordinal);
            var tracks = new Dictionary<string, IReadOnlySet<string>>(StringComparer.Ordinal);
            foreach (var page in manifest.Pages)
            {
                if (page is null || !LessonContent.ValidId(page.Id) || !pageIds.Add(page.Id) ||
                    page.Label is not null && (page.Label.Length > 40 || string.IsNullOrWhiteSpace(page.Label)) ||
                    page.Metadata is null || !page.Metadata.EndsWith(".json", StringComparison.Ordinal) || !files.Add(page.Metadata))
                    throw InvalidPackage();
                var source = page.Pdf ?? page.Image;
                if ((page.Pdf is null) == (page.Image is null) || source is null ||
                    (page.Pdf is not null ? Path.GetExtension(source) != ".pdf" :
                        Path.GetExtension(source) is not (".png" or ".jpg" or ".jpeg" or ".webp" or ".svg")) ||
                    !files.Add(source) || content.Find(id, folder, source) is not { Length: > 0 and <= 16 * 1024 * 1024 })
                    throw InvalidPackage();
                if (page.Audio is { } audio && (audio.Length > 15 ||
                    audio.Any(clip => clip is null || !LessonContent.ValidId(clip.Id) ||
                        clip.Label is not { Length: >= 1 and <= 80 } || string.IsNullOrWhiteSpace(clip.Label) ||
                        clip.Region is { } region && !region.Fits() ||
                        clip.File is null || !clip.File.EndsWith(".mp3", StringComparison.Ordinal) ||
                        content.Find(id, folder, clip.File) is not { Length: > 0 }) ||
                    audio.Select(clip => clip.Id).Distinct(StringComparer.Ordinal).Count() != audio.Length))
                    throw InvalidPackage();
                if (page.Audio is { Length: > 0 } clips)
                    tracks.Add(page.Id, clips.Select(clip => clip.Id).ToHashSet(StringComparer.Ordinal));
                var metadata = content.Find(id, folder, page.Metadata) ?? throw InvalidPackage();
                var definition = await LoadAsync<Page>(metadata, digest, cancellationToken);
                if (definition.SchemaVersion != 1 || definition.LessonId != id || definition.Version != version ||
                    definition.PageId != page.Id || definition.Fields is not { Length: <= 200 }) throw InvalidPackage();
                pages.Add(page.Id);
                foreach (var field in definition.Fields)
                {
                    if (field is null || !LessonContent.ValidId(field.Id) || !LessonContent.ValidId(field.QuestionId))
                        throw InvalidPackage();
                    var options = field.Options?.Select(option => option?.Id).ToArray() ?? [];
                    var isValid = field.Type switch
                    {
                        "text" => field.MaxLength is >= 1 and <= 2048 && field.Multiline.HasValue,
                        "number" => field.MaxLength is >= 1 and <= 64,
                        "ink" => true,
                        "single-choice" or "multiple-choice" => options.Length is >= 2 and <= 20 &&
                            options.All(LessonContent.ValidId) && options.Distinct(StringComparer.Ordinal).Count() == options.Length,
                        _ => false
                    };
                    if (!isValid || !fields.TryAdd(field.Id, new(field.Id, field.QuestionId, page.Id, field.Type,
                        field.MaxLength, field.Multiline ?? false, options.OfType<string>().ToHashSet(StringComparer.Ordinal))))
                        throw InvalidPackage();
                }
            }
            var package = new LessonIndex(new(id, version, manifest.Title), digest.GetHashAndReset(), pages, fields, tracks);
            cache.Set(key, package, new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5) });
            return package;
        }
        catch (JsonException) { throw InvalidPackage(); }
    }

    public void Dispose() => cache.Dispose();

    private static async Task<T> LoadAsync<T>(FileInfo file, IncrementalHash digest, CancellationToken cancellationToken)
    {
        if (file.Length > 1024 * 1024) throw InvalidPackage();
        var bytes = await File.ReadAllBytesAsync(file.FullName, cancellationToken);
        var length = new byte[4];
        BinaryPrimitives.WriteInt32BigEndian(length, bytes.Length);
        digest.AppendData(length);
        digest.AppendData(bytes);
        return JsonSerializer.Deserialize<T>(bytes, json) ?? throw InvalidPackage();
    }

    private static InvalidDataException InvalidPackage() => new("Invalid lesson package metadata.");

    private sealed record Manifest(int SchemaVersion, string LessonId, int Version, string Title, Asset[] Pages);
    private sealed record Asset(string Id, string? Pdf, string? Image, string Metadata, string? Label, AudioClip[]? Audio);
    private sealed record AudioClip(string Id, string Label, string File, Region? Region);
    private sealed record Region(double X, double Y, double Width, double Height)
    {
        public bool Fits() => X >= 0 && Y >= 0 && Width > 0 && Height > 0 &&
            X + Width <= 1.000000001 && Y + Height <= 1.000000001;
    }
    private sealed record Page(int SchemaVersion, string LessonId, int Version, string PageId, Field[] Fields);
    private sealed record Field(string Id, string QuestionId, string Type, int? MaxLength, bool? Multiline, Option[]? Options);
    private sealed record Option(string Id);
}
