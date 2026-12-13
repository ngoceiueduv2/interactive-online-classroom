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
internal sealed record LessonSection(string Id, string Label, string PageId);
internal sealed record SpatialControlRef(string ControlId, string PageId, string Kind, string Label, string TargetRefId);
internal sealed record LessonIndex(LessonReference Reference, byte[] Hash, IReadOnlyList<string> Pages,
    IReadOnlyDictionary<string, CatalogField> Fields, IReadOnlyDictionary<string, IReadOnlySet<string>> Audio,
    IReadOnlyDictionary<(string Page, string Exercise), IReadOnlySet<string>> Exercises,
    IReadOnlyList<LessonSection> Sections,
    IReadOnlyDictionary<(string Page, string Control), SpatialControlRef> SpatialControls);

internal sealed class LessonCatalog(LessonContent content, IWebHostEnvironment environment) : IDisposable
{
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 32 });
    private static readonly JsonSerializerOptions json = new(JsonSerializerDefaults.Web);

    public async Task<IReadOnlyList<LessonReference>> ListAsync(CancellationToken cancellationToken)
    {
        var versions = content.Versions().ToArray();
        var books = versions.Where(book => book.Id is
                "ket-student-book" or "reading-explorer-1" or "fun-for-movers" or "fun-for-flyers")
            .OrderByDescending(book => book.Version).ToArray();
        var editionPicker = books.Length > 0 || !environment.IsDevelopment();
        var result = new List<LessonReference>();
        var loaded = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (id, version) in editionPicker ? books : versions)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (editionPicker && loaded.Contains(id)) continue;
            try
            {
                if (await ReadAsync(id, version, cancellationToken) is { } package)
                {
                    result.Add(package.Reference);
                    loaded.Add(id);
                }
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
            var tracks = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
            var exercises = new Dictionary<(string Page, string Exercise), IReadOnlySet<string>>();
            var spatialControls = new Dictionary<(string Page, string Control), SpatialControlRef>();
            var pendingSpans = new List<(string ClipId, string[] SpanPageIds)>();
            var pendingSpatial = new List<(string PageId, string SpatialFile)>();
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
                if (page.Audio is { } audio)
                {
                    if (audio.Length > 15 ||
                        audio.Select(clip => clip?.Id).Distinct(StringComparer.Ordinal).Count() != audio.Length)
                        throw InvalidPackage();
                    foreach (var clip in audio)
                    {
                        if (clip is null || !LessonContent.ValidId(clip.Id) ||
                            clip.Label is not { Length: >= 1 and <= 80 } || string.IsNullOrWhiteSpace(clip.Label) ||
                            clip.Region is { } region && !region.Fits() ||
                            clip.File is null || !clip.File.EndsWith(".mp3", StringComparison.Ordinal) ||
                            content.Find(id, folder, clip.File) is not { Length: > 0 })
                            throw InvalidPackage();
                        var segmentIds = new HashSet<string>(StringComparer.Ordinal);
                        if (clip.Segments is { } segments)
                        {
                            if (segments.Length is < 1 or > 40) throw InvalidPackage();
                            foreach (var seg in segments)
                            {
                                if (seg is null || !LessonContent.ValidId(seg.Id) || !segmentIds.Add(seg.Id) ||
                                    string.IsNullOrWhiteSpace(seg.Label) || !ValidLabel(seg.Label) ||
                                    !double.IsFinite(seg.StartSec) || !double.IsFinite(seg.EndSec) ||
                                    seg.StartSec < 0 || seg.EndSec <= seg.StartSec || seg.EndSec > 21600 ||
                                    seg.PageId is not null && !LessonContent.ValidId(seg.PageId))
                                    throw InvalidPackage();
                            }
                        }
                        if (clip.Markers is { } markers)
                        {
                            if (clip.Region is not null || markers.Length is < 1 or > 6) throw InvalidPackage();
                            foreach (var marker in markers)
                            {
                                if (marker?.Region is not { } box || !box.Fits() || !ValidLabel(marker.Label))
                                    throw InvalidPackage();
                                if (marker.StartSec.HasValue != marker.EndSec.HasValue)
                                    throw InvalidPackage();
                                if (marker.StartSec.HasValue &&
                                    (!double.IsFinite(marker.StartSec.Value) || !double.IsFinite(marker.EndSec!.Value) ||
                                     marker.StartSec.Value < 0 || marker.EndSec.Value <= marker.StartSec.Value || marker.EndSec.Value > 21600))
                                    throw InvalidPackage();
                                if (marker.SegmentId is not null &&
                                    (!LessonContent.ValidId(marker.SegmentId) || segmentIds.Count > 0 && !segmentIds.Contains(marker.SegmentId)))
                                    throw InvalidPackage();
                            }
                        }
                        if (clip.SpanPageIds is { } spanPages)
                        {
                            if (spanPages.Length is < 1 or > 6 || spanPages.Any(p => !LessonContent.ValidId(p)) ||
                                spanPages.Distinct(StringComparer.Ordinal).Count() != spanPages.Length)
                                throw InvalidPackage();
                            pendingSpans.Add((clip.Id, spanPages));
                        }
                        if (!tracks.TryGetValue(page.Id, out var set)) tracks[page.Id] = set = new HashSet<string>(StringComparer.Ordinal);
                        set.Add(clip.Id);
                    }
                }
                if (page.Spatial is { } spatialName)
                {
                    if (!spatialName.EndsWith(".json", StringComparison.Ordinal) || !files.Add(spatialName))
                        throw InvalidPackage();
                    pendingSpatial.Add((page.Id, spatialName));
                }
                if (page.Video is { } video && (video.Length is < 1 or > 6 ||
                    video.Any(clip => clip is null || !LessonContent.ValidId(clip.Id) ||
                        clip.Label is not { Length: >= 1 and <= 80 } || string.IsNullOrWhiteSpace(clip.Label) ||
                        clip.File is null || !clip.File.EndsWith(".mp4", StringComparison.Ordinal) ||
                        content.Find(id, folder, clip.File) is not { Length: > 0 }) ||
                    video.Select(clip => clip!.Id).Distinct(StringComparer.Ordinal).Count() != video.Length))
                    throw InvalidPackage();
                var metadata = content.Find(id, folder, page.Metadata) ?? throw InvalidPackage();
                var definition = await LoadAsync<Page>(metadata, digest, cancellationToken);
                if (definition.SchemaVersion != 1 || definition.LessonId != id || definition.Version != version ||
                    definition.PageId != page.Id || definition.Fields is not { Length: <= 200 }) throw InvalidPackage();
                pages.Add(page.Id);
                foreach (var field in definition.Fields)
                {
                    if (field is null || !LessonContent.ValidId(field.Id) || !LessonContent.ValidId(field.QuestionId))
                        throw InvalidPackage();
                    if ((field.Presentation is not null || field.Label is not null) && (field.Type != "single-choice" ||
                        field.Presentation is not (null or "underline" or "circle") || !ValidLabel(field.Label)))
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
                if (definition.Exercises is { } checks)
                {
                    if (checks.Length > 24) throw InvalidPackage();
                    var available = definition.Fields.Where(field => field.Type != "ink")
                        .Select(field => field.Id).ToHashSet(StringComparer.Ordinal);
                    foreach (var check in checks)
                    {
                        if (check is null || !LessonContent.ValidId(check.Id) || string.IsNullOrWhiteSpace(check.Label) ||
                            !ValidLabel(check.Label) || check.Region?.Fits() != true || check.FieldIds is not { Length: >= 1 and <= 60 } ||
                            !check.FieldIds.All(available.Remove) || !exercises.TryAdd((page.Id, check.Id), check.FieldIds.ToHashSet(StringComparer.Ordinal)))
                            throw InvalidPackage();
                    }
                }
            }
            foreach (var (clipId, spanPages) in pendingSpans)
            {
                foreach (var spanned in spanPages)
                {
                    if (!pageIds.Contains(spanned)) throw InvalidPackage();
                    if (!tracks.TryGetValue(spanned, out var set)) tracks[spanned] = set = new HashSet<string>(StringComparer.Ordinal);
                    set.Add(clipId);
                }
            }
            foreach (var (pageId, spatialFile) in pendingSpatial)
            {
                var spatialInfo = content.Find(id, folder, spatialFile) ?? throw InvalidPackage();
                if (spatialInfo.Length > 256 * 1024) throw InvalidPackage();
                var spatial = await LoadAsync<SpatialPage>(spatialInfo, digest, cancellationToken);
                if (spatial.SchemaVersion != 1 || spatial.LessonId != id || spatial.Version != version ||
                    spatial.PageId != pageId || spatial.Controls is not { Length: <= 240 })
                    throw InvalidPackage();
                foreach (var ctrl in spatial.Controls)
                {
                    if (ctrl is null || !LessonContent.ValidId(ctrl.ControlId) ||
                        ctrl.Kind is not ("word" or "sentence" or "coach" or "hotspot") ||
                        string.IsNullOrWhiteSpace(ctrl.Label) || ctrl.Label.Length > 140 ||
                        ctrl.Regions is not { Length: >= 1 and <= 12 } ||
                        ctrl.Regions.Any(region => region is null || !region.Fits()))
                        throw InvalidPackage();
                    if (ctrl.WordAudioFile is { } wordAudio &&
                        (!wordAudio.EndsWith(".mp3", StringComparison.Ordinal) || content.Find(id, folder, wordAudio) is not { Length: > 0 }))
                        throw InvalidPackage();
                    if (ctrl.AudioClip is { } ac &&
                        (!LessonContent.ValidId(ac.TrackId) || !double.IsFinite(ac.StartSec) || !double.IsFinite(ac.EndSec) ||
                         ac.StartSec < 0 || ac.EndSec <= ac.StartSec || ac.EndSec > 21600))
                        throw InvalidPackage();
                    var targetRef = string.IsNullOrWhiteSpace(ctrl.TargetRefId) ? ctrl.ControlId : ctrl.TargetRefId.Trim();
                    if (targetRef.Length > 100 || !spatialControls.TryAdd((pageId, ctrl.ControlId),
                        new SpatialControlRef(ctrl.ControlId, pageId, ctrl.Kind, ctrl.Label.Trim(), targetRef)))
                        throw InvalidPackage();
                }
            }
            if (manifest.Sections is { } sections)
            {
                if (sections.Length is < 1 or > 200) throw InvalidPackage();
                var ids = new HashSet<string>(StringComparer.Ordinal);
                var previous = -1;
                foreach (var section in sections)
                {
                    if (section is null || !LessonContent.ValidId(section.Id) || !ids.Add(section.Id) ||
                        string.IsNullOrWhiteSpace(section.Label) || !ValidLabel(section.Label)) throw InvalidPackage();
                    var index = pages.IndexOf(section.PageId);
                    if (index <= previous) throw InvalidPackage();
                    previous = index;
                }
            }
            var readOnlyTracks = tracks.ToDictionary(pair => pair.Key, pair => (IReadOnlySet<string>)pair.Value, StringComparer.Ordinal);
            var package = new LessonIndex(new(id, version, manifest.Title), digest.GetHashAndReset(), pages, fields, readOnlyTracks, exercises,
                manifest.Sections?.OfType<LessonSection>().ToArray() ?? [], spatialControls);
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

    private sealed record Manifest(int SchemaVersion, string LessonId, int Version, string Title, Asset[] Pages, LessonSection?[]? Sections);
    private sealed record Asset(string Id, string? Pdf, string? Image, string Metadata, string? Label, AudioClip[]? Audio, VideoClip?[]? Video, string? Spatial);
    private sealed record VideoClip(string Id, string Label, string File);
    private static bool ValidLabel(string? label) => label is null || label.Length <= 100 && !string.IsNullOrWhiteSpace(label);
    private sealed record AudioSegment(string Id, string Label, string? PageId, double StartSec, double EndSec);
    private sealed record AudioClip(string Id, string Label, string File, Region? Region, AudioMarker?[]? Markers, string[]? SpanPageIds, AudioSegment?[]? Segments);
    private sealed record AudioMarker(Region? Region, string? Label, string? SegmentId, double? StartSec, double? EndSec);
    private sealed record Region(double X, double Y, double Width, double Height)
    {
        public bool Fits() => X >= 0 && Y >= 0 && Width > 0 && Height > 0 &&
            X + Width <= 1.000000001 && Y + Height <= 1.000000001;
    }
    private sealed record SpatialAudioClip(string TrackId, double StartSec, double EndSec);
    private sealed record SpatialControl(string ControlId, string Kind, string Label, string? TargetRefId, Region?[]? Regions, string? WordAudioFile, SpatialAudioClip? AudioClip);
    private sealed record SpatialPage(int SchemaVersion, string LessonId, int Version, string PageId, SpatialControl?[]? Controls);
    private sealed record Page(int SchemaVersion, string LessonId, int Version, string PageId, Field[] Fields, Exercise?[]? Exercises);
    private sealed record Exercise(string Id, string Label, Region? Region, string[] FieldIds);
    private sealed record Field(string Id, string QuestionId, string Type, int? MaxLength, bool? Multiline, Option[]? Options,
        string? Presentation, string? Label);
    private sealed record Option(string Id);
}
