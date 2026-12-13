using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

internal sealed record PublicWordSupport(
    string ControlId,
    string SurfaceForm,
    string Lemma,
    string? PartOfSpeech,
    string? Phonetic,
    string MeaningEn,
    string ExampleEn,
    bool HasVietnamese);

internal sealed record PageReadingSupport(
    int VietnameseDelaySeconds,
    int DefaultLexicalLevel,
    IReadOnlyList<PublicWordSupport> Words);

internal sealed record WordVietnameseReveal(
    string ControlId,
    string MeaningVi,
    string? NoteVi);

internal sealed class ReadingSupportContent(IConfiguration configuration, IWebHostEnvironment environment) : IDisposable
{
    private readonly string root = configuration["Content:RubricRoot"] is { Length: > 0 } folder
        ? Path.GetFullPath(folder, environment.ContentRootPath)
        : Path.Combine(AppContext.BaseDirectory, "private-rubrics");
    private readonly MemoryCache glossaryCache = new(new MemoryCacheOptions { SizeLimit = 16 });
    private static readonly JsonSerializerOptions json = new(JsonSerializerDefaults.Web);

    public int GetDelaySeconds() =>
        Math.Clamp(configuration.GetValue("Study:WordVietnameseDelaySeconds", 15), 1, 300);

    public int GetDefaultLexicalLevel() =>
        Math.Clamp(configuration.GetValue("Study:DefaultLexicalSupportLevel", 2), 0, 4);

    public async Task<PageReadingSupport> ReadPageSupportAsync(
        LessonReference lesson,
        LessonIndex index,
        string pageId,
        CancellationToken cancellation)
    {
        var delay = GetDelaySeconds();
        var defaultLevel = GetDefaultLexicalLevel();
        var entries = await ReadEntriesForPageAsync(lesson, index, pageId, cancellation);
        var words = entries.Values
            .Select(entry => new PublicWordSupport(
                entry.ControlId,
                entry.SurfaceForm,
                entry.Lemma,
                entry.PartOfSpeech,
                entry.Phonetic,
                entry.MeaningEn,
                entry.ExampleEn,
                !string.IsNullOrWhiteSpace(entry.MeaningVi)))
            .ToArray();
        return new PageReadingSupport(delay, defaultLevel, words);
    }

    public async Task<WordVietnameseReveal?> ReadWordVietnameseAsync(
        LessonReference lesson,
        LessonIndex index,
        string pageId,
        string controlId,
        CancellationToken cancellation)
    {
        var entries = await ReadEntriesForPageAsync(lesson, index, pageId, cancellation);
        if (!entries.TryGetValue(controlId, out var entry) || string.IsNullOrWhiteSpace(entry.MeaningVi))
            return null;
        return new WordVietnameseReveal(entry.ControlId, entry.MeaningVi, entry.NoteVi);
    }

    private async Task<Dictionary<string, WordEntry>> ReadEntriesForPageAsync(
        LessonReference lesson,
        LessonIndex index,
        string pageId,
        CancellationToken cancellation)
    {
        var controls = index.SpatialControls.Values
            .Where(item => item.PageId == pageId && item.Kind == "word")
            .ToArray();
        var result = new Dictionary<string, WordEntry>(StringComparer.Ordinal);
        if (controls.Length == 0) return result;

        var byId = controls.ToDictionary(item => item.ControlId, StringComparer.Ordinal);
        var byRef = controls
            .GroupBy(item => item.TargetRefId, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(group => group.Key, group => group.Select(c => c.ControlId).ToArray(), StringComparer.OrdinalIgnoreCase);

        // 0. Shared deduplicated sense-keyed glossary (lesson-glossary.schema.json)
        var glossary = await ReadGlossaryAsync(lesson, cancellation);
        if (glossary is { Count: > 0 })
        {
            foreach (var ctrl in controls)
            {
                var key = ctrl.TargetRefId.Trim();
                if (!glossary.TryGetValue(key, out var g)) continue;
                var surface = string.IsNullOrWhiteSpace(ctrl.Label) ? g.Lemma : ctrl.Label.Trim();
                result[ctrl.ControlId] = new WordEntry(
                    ctrl.ControlId,
                    surface,
                    g.Lemma.Trim(),
                    NullIfBlank(g.PartOfSpeech),
                    NullIfBlank(g.Phonetic),
                    g.MeaningEn.Trim(),
                    g.ExampleEn.Trim(),
                    g.MeaningVi.Trim(),
                    NullIfBlank(g.NoteVi));
            }
        }

        // 1. Corpus source (page-corpus.schema.json extended)
        var corpus = await ReadFileAsync<CorpusFile>(lesson, "corpus", 256 * 1024, cancellation);
        if (corpus is { SchemaVersion: 1, Pages: not null } &&
            corpus.LessonId == lesson.Id && corpus.Version == lesson.Version &&
            corpus.Pages.TryGetValue(pageId, out var pageCorpus) &&
            pageCorpus.Vocabulary is { Length: > 0 })
        {
            foreach (var vocab in pageCorpus.Vocabulary)
            {
                if (vocab is null) continue;
                foreach (var controlId in ResolveControlIds(vocab.ControlId ?? vocab.Id, vocab.Lemma ?? vocab.Label, byId, byRef))
                {
                    result.TryGetValue(controlId, out var existing);
                    var surface = string.IsNullOrWhiteSpace(vocab.Label)
                        ? existing?.SurfaceForm ?? byId[controlId].TargetRefId
                        : vocab.Label.Trim();
                    var lemma = string.IsNullOrWhiteSpace(vocab.Lemma)
                        ? existing?.Lemma ?? surface
                        : vocab.Lemma.Trim();
                    var meaningEn = NullIfBlank(vocab.MeaningEn) ?? existing?.MeaningEn ?? "";
                    var exampleEn = NullIfBlank(vocab.ExampleEn) ?? existing?.ExampleEn ?? "";
                    var meaningVi = NullIfBlank(vocab.MeaningVi ?? vocab.GuideVi) ?? existing?.MeaningVi ?? "";
                    result[controlId] = new WordEntry(
                        controlId,
                        surface,
                        lemma,
                        NullIfBlank(vocab.PartOfSpeech) ?? existing?.PartOfSpeech,
                        NullIfBlank(vocab.Phonetic) ?? existing?.Phonetic,
                        meaningEn,
                        exampleEn,
                        meaningVi,
                        existing?.NoteVi);
                }
            }
        }

        // 2. Pedagogy pack source (pedagogy-unit-pack.schema.json from pedagogy-demo)
        var pedagogy = await ReadFileAsync<PedagogyPackFile>(lesson, "pedagogy", 256 * 1024, cancellation);
        if (pedagogy is { SchemaVersion: "2.0.0", LexicalItems: { Length: > 0 } } &&
            pedagogy.LessonId == lesson.Id && pedagogy.Version == lesson.Version)
        {
            foreach (var item in pedagogy.LexicalItems)
            {
                if (item is null || item.PrivateReveal is null) continue;
                foreach (var controlId in ResolveControlIds(item.ControlId, item.Lemma ?? item.SurfaceForm, byId, byRef))
                {
                    result.TryGetValue(controlId, out var existing);
                    var surface = NullIfBlank(item.SurfaceForm) ?? existing?.SurfaceForm ?? byId[controlId].TargetRefId;
                    var lemma = NullIfBlank(item.Lemma) ?? existing?.Lemma ?? surface;
                    var meaningEn = NullIfBlank(item.PrivateReveal.SimpleEnglish) ?? existing?.MeaningEn ?? "";
                    var exampleEn = NullIfBlank(item.PrivateReveal.ParallelExampleSeed) ?? existing?.ExampleEn ?? "";
                    var meaningVi = NullIfBlank(item.PrivateReveal.SenseVi) ?? existing?.MeaningVi ?? "";
                    var noteVi = NullIfBlank(item.PrivateReveal.NegativeL1ContrastVi) ?? existing?.NoteVi;
                    result[controlId] = new WordEntry(
                        controlId,
                        surface,
                        lemma,
                        existing?.PartOfSpeech,
                        existing?.Phonetic,
                        meaningEn,
                        exampleEn,
                        meaningVi,
                        noteVi);
                }
            }
        }

        return result;
    }

    public void Dispose() => glossaryCache.Dispose();

    private async Task<IReadOnlyDictionary<string, GlossaryEntry>?> ReadGlossaryAsync(
        LessonReference lesson,
        CancellationToken cancellation)
    {
        var key = (lesson.Id, lesson.Version);
        if (glossaryCache.TryGetValue<IReadOnlyDictionary<string, GlossaryEntry>?>(key, out var cached))
            return cached;
        var file = await ReadFileAsync<GlossaryFile>(lesson, "glossary", 2 * 1024 * 1024, cancellation);
        IReadOnlyDictionary<string, GlossaryEntry>? map = null;
        if (file is { SchemaVersion: 1, Entries: not null } &&
            file.LessonId == lesson.Id && file.Version == lesson.Version)
        {
            var dict = new Dictionary<string, GlossaryEntry>(StringComparer.OrdinalIgnoreCase);
            foreach (var (entryKey, entry) in file.Entries)
            {
                if (!string.IsNullOrWhiteSpace(entryKey) && entry is not null &&
                    !string.IsNullOrWhiteSpace(entry.Lemma) && !string.IsNullOrWhiteSpace(entry.MeaningEn))
                {
                    dict[entryKey.Trim()] = entry;
                }
            }
            map = dict;
        }
        glossaryCache.Set(key, map, new MemoryCacheEntryOptions
        {
            Size = 1,
            SlidingExpiration = TimeSpan.FromMinutes(10),
        });
        return map;
    }

    private static IEnumerable<string> ResolveControlIds(
        string? explicitId,
        string? refCandidate,
        Dictionary<string, SpatialControlRef> byId,
        Dictionary<string, string[]> byRef)
    {
        if (!string.IsNullOrWhiteSpace(explicitId) && byId.ContainsKey(explicitId)) return [explicitId];
        if (!string.IsNullOrWhiteSpace(refCandidate) && byRef.TryGetValue(refCandidate.Trim(), out var mapped)) return mapped;
        return [];
    }

    private static string? NullIfBlank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private async Task<T?> ReadFileAsync<T>(LessonReference lesson, string suffix, long maxBytes, CancellationToken cancellation) where T : class
    {
        var name = string.Create(CultureInfo.InvariantCulture, $"v{lesson.Version}.{suffix}.json");
        var file = new FileInfo(Path.Combine(root, lesson.Id, name));
        if (!file.Exists) return null;
        if (file.Length > maxBytes || (file.Attributes & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Invalid reading support asset.");
        await using var stream = file.OpenRead();
        return await JsonSerializer.DeserializeAsync<T>(stream, json, cancellation);
    }

    private sealed record WordEntry(
        string ControlId,
        string SurfaceForm,
        string Lemma,
        string? PartOfSpeech,
        string? Phonetic,
        string MeaningEn,
        string ExampleEn,
        string MeaningVi,
        string? NoteVi);

    private sealed record GlossaryFile(
        int SchemaVersion,
        string LessonId,
        int Version,
        Dictionary<string, GlossaryEntry?>? Entries);
    private sealed record GlossaryEntry(
        string Lemma,
        bool? IsPhrase,
        string? PartOfSpeech,
        string? Phonetic,
        string MeaningEn,
        string ExampleEn,
        string MeaningVi,
        string? NoteVi);

    private sealed record CorpusFile(int SchemaVersion, string LessonId, int Version, Dictionary<string, CorpusPage>? Pages);
    private sealed record CorpusPage(CorpusVocab?[]? Vocabulary);
    private sealed record CorpusVocab(
        string Id,
        string Label,
        string? ControlId,
        string? Lemma,
        string? MeaningEn,
        string? MeaningVi,
        string? PartOfSpeech,
        string? Phonetic,
        string? GuideVi,
        string? ExampleEn);

    private sealed record PedagogyPackFile(
        string SchemaVersion,
        string LessonId,
        int Version,
        PedagogyLexicalItem?[]? LexicalItems);
    private sealed record PedagogyLexicalItem(
        string ControlId,
        string? Lemma,
        string? SurfaceForm,
        PedagogyLexicalReveal? PrivateReveal);
    private sealed record PedagogyLexicalReveal(
        string? SenseVi,
        string? SimpleEnglish,
        string? ParallelExampleSeed,
        string? NegativeL1ContrastVi);
}
