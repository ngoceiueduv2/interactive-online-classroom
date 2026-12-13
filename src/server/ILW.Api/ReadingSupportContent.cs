using System.Globalization;
using System.Text.Json;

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
    IReadOnlyList<PublicWordSupport> Words);

internal sealed record WordVietnameseReveal(
    string ControlId,
    string MeaningVi,
    string? NoteVi);

internal sealed class ReadingSupportContent(IConfiguration configuration, IWebHostEnvironment environment)
{
    private readonly string root = configuration["Content:RubricRoot"] is { Length: > 0 } folder
        ? Path.GetFullPath(folder, environment.ContentRootPath)
        : Path.Combine(AppContext.BaseDirectory, "private-rubrics");
    private static readonly JsonSerializerOptions json = new(JsonSerializerDefaults.Web);

    public int GetDelaySeconds() =>
        Math.Clamp(configuration.GetValue("Study:WordVietnameseDelaySeconds", 15), 1, 300);

    public async Task<PageReadingSupport> ReadPageSupportAsync(
        LessonReference lesson,
        LessonIndex index,
        string pageId,
        CancellationToken cancellation)
    {
        var delay = GetDelaySeconds();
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
        return new PageReadingSupport(delay, words);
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
            .ToDictionary(group => group.Key, group => group.First().ControlId, StringComparer.OrdinalIgnoreCase);

        // 1. Corpus source (page-corpus.schema.json extended)
        var corpus = await ReadFileAsync<CorpusFile>(lesson, "corpus", cancellation);
        if (corpus is { SchemaVersion: 1, Pages: not null } &&
            corpus.LessonId == lesson.Id && corpus.Version == lesson.Version &&
            corpus.Pages.TryGetValue(pageId, out var pageCorpus) &&
            pageCorpus.Vocabulary is { Length: > 0 })
        {
            foreach (var vocab in pageCorpus.Vocabulary)
            {
                if (vocab is null) continue;
                var controlId = ResolveControlId(vocab.ControlId ?? vocab.Id, vocab.Lemma ?? vocab.Label, byId, byRef);
                if (controlId is null) continue;
                var surface = string.IsNullOrWhiteSpace(vocab.Label) ? byId[controlId].TargetRefId : vocab.Label.Trim();
                var lemma = string.IsNullOrWhiteSpace(vocab.Lemma) ? surface : vocab.Lemma.Trim();
                var meaningEn = vocab.MeaningEn?.Trim() ?? "";
                var exampleEn = vocab.ExampleEn?.Trim() ?? "";
                var meaningVi = (vocab.MeaningVi ?? vocab.GuideVi)?.Trim() ?? "";
                result[controlId] = new WordEntry(
                    controlId,
                    surface,
                    lemma,
                    NullIfBlank(vocab.PartOfSpeech),
                    NullIfBlank(vocab.Phonetic),
                    meaningEn,
                    exampleEn,
                    meaningVi,
                    null);
            }
        }

        // 2. Pedagogy pack source (pedagogy-unit-pack.schema.json from pedagogy-demo)
        var pedagogy = await ReadFileAsync<PedagogyPackFile>(lesson, "pedagogy", cancellation);
        if (pedagogy is { SchemaVersion: "2.0.0", LexicalItems: { Length: > 0 } } &&
            pedagogy.LessonId == lesson.Id && pedagogy.Version == lesson.Version)
        {
            foreach (var item in pedagogy.LexicalItems)
            {
                if (item is null || item.PrivateReveal is null) continue;
                var controlId = ResolveControlId(item.ControlId, item.Lemma ?? item.SurfaceForm, byId, byRef);
                if (controlId is null) continue;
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

        return result;
    }

    private static string? ResolveControlId(
        string? explicitId,
        string? refCandidate,
        Dictionary<string, SpatialControlRef> byId,
        Dictionary<string, string> byRef)
    {
        if (!string.IsNullOrWhiteSpace(explicitId) && byId.ContainsKey(explicitId)) return explicitId;
        if (!string.IsNullOrWhiteSpace(refCandidate) && byRef.TryGetValue(refCandidate.Trim(), out var mapped)) return mapped;
        return null;
    }

    private static string? NullIfBlank(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private async Task<T?> ReadFileAsync<T>(LessonReference lesson, string suffix, CancellationToken cancellation) where T : class
    {
        var name = string.Create(CultureInfo.InvariantCulture, $"v{lesson.Version}.{suffix}.json");
        var file = new FileInfo(Path.Combine(root, lesson.Id, name));
        if (!file.Exists) return null;
        if (file.Length > 256 * 1024 || (file.Attributes & FileAttributes.ReparsePoint) != 0)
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
