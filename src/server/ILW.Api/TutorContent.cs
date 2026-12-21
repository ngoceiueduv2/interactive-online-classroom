using System.Globalization;
using System.Text.Json;

internal sealed record TutorEntry(string Id, string Label, string GuideVi, string ExampleEn);
internal sealed record TutorPage(string GoalVi, string ReadingEn, TutorEntry[] Vocabulary, TutorEntry[] Grammar);
internal sealed record TutorExercise(string Skill, string? HintVi, string? ExplanationVi, TutorTransfer? Transfer);
internal sealed record TutorTransfer(string Question, string[] Options, int AnswerIndex, string WhyVi);
internal sealed record TutorTransferQuestion(string Question, string[] Options);
internal sealed record TutorTransferResult(bool Correct, string WhyVi);
internal sealed record TutorReadingSource(string PageId, string Text);
internal sealed record TutorReading(string Unit, string Reading, TutorReadingSource[] Sources);
internal sealed record TutorContext(TutorPage? Page, IReadOnlyDictionary<string, string> Skills, TutorAvailability Provider,
    TutorReading? Reading);
internal sealed record TutorExerciseHelp(string Skill, string? HintVi, string? ExplanationVi, TutorTransferQuestion? Transfer);

internal sealed class TutorContent(IConfiguration configuration, IWebHostEnvironment environment)
{
    private readonly string root = configuration["Content:RubricRoot"] is { Length: > 0 } folder
        ? Path.GetFullPath(folder, environment.ContentRootPath)
        : Path.Combine(AppContext.BaseDirectory, "private-rubrics");
    private static readonly JsonSerializerOptions json = new(JsonSerializerDefaults.Web);

    public async Task<TutorPage?> ReadPageAsync(LessonReference lesson, string page, CancellationToken cancellation)
    {
        var corpus = await ReadAsync<Dictionary<string, TutorPage>>(lesson, "corpus", cancellation);
        return corpus?.GetValueOrDefault(page);
    }

    public async Task<(TutorPage? Page, TutorReading? Reading)> ReadContextAsync(
        LessonReference lesson, LessonIndex index, string page, CancellationToken cancellation)
    {
        var corpus = await ReadAsync<Dictionary<string, TutorPage>>(lesson, "corpus", cancellation);
        var current = corpus?.GetValueOrDefault(page);
        if (corpus is null) return (current, null);

        var pageOrder = index.Pages.ToList();
        var position = pageOrder.IndexOf(page);
        var sections = index.Sections.TakeWhile(section => pageOrder.IndexOf(section.PageId) <= position).ToArray();
        var section = sections.LastOrDefault();
        if (section is not null && section.Id.StartsWith("reading-", StringComparison.Ordinal))
        {
            var start = pageOrder.IndexOf(section.PageId);
            var unit = sections.LastOrDefault(item => item.Id.StartsWith("unit-", StringComparison.Ordinal));
            var sources = new List<TutorReadingSource>();
            // Passage pages precede the first group of structured reading exercises.
            foreach (var source in pageOrder.Skip(start).Take(3))
            {
                if (source != section.PageId && (index.Sections.Any(item => item.PageId == source) ||
                    index.Exercises.Keys.Any(exercise => exercise.Page == source))) break;
                if (corpus.GetValueOrDefault(source)?.ReadingEn is { Length: > 0 } text)
                    sources.Add(new(source, text[..Math.Min(text.Length, 700)]));
            }
            return (current, new(unit?.Label ?? lesson.Title, section.Label, sources.ToArray()));
        }

        if (current?.ReadingEn is { Length: > 0 } pageReading)
        {
            return (current, new(
                section?.Label ?? lesson.Title,
                string.IsNullOrWhiteSpace(current.GoalVi) ? (section?.Label ?? page) : current.GoalVi,
                [new(page, pageReading[..Math.Min(pageReading.Length, 1200)])]));
        }

        return (current, null);
    }

    public async Task<IReadOnlyDictionary<string, string>> ReadSkillsAsync(LessonReference lesson, string page, CancellationToken cancellation)
    {
        var exercises = await ReadExercisesAsync(lesson, cancellation);
        return exercises?.GetValueOrDefault(page)?.ToDictionary(pair => pair.Key, pair => pair.Value.Skill, StringComparer.Ordinal)
            ?? new Dictionary<string, string>();
    }

    public async Task<TutorExercise?> ReadExerciseAsync(LessonReference lesson, string page, string exercise, CancellationToken cancellation)
    {
        var exercises = await ReadExercisesAsync(lesson, cancellation);
        return exercises?.GetValueOrDefault(page)?.GetValueOrDefault(exercise);
    }

    public async Task<StudyHistory> LabelHistoryAsync(LessonReference lesson, LessonIndex? index,
        StudyHistory history, CancellationToken cancellation)
    {
        var exercises = await ReadExercisesAsync(lesson, cancellation);
        return history with
        {
            Exercises = history.Exercises.Select(row =>
            {
                var fields = index?.Exercises.GetValueOrDefault((row.PageId, row.ExerciseId));
                var field = fields?.Order(StringComparer.Ordinal).FirstOrDefault();
                return row with
                {
                    Skill = exercises?.GetValueOrDefault(row.PageId)?.GetValueOrDefault(row.ExerciseId)?.Skill,
                    QuestionId = field is null ? null : index!.Fields.GetValueOrDefault(field)?.QuestionId
                };
            }).ToArray()
        };
    }

    private Task<Dictionary<string, Dictionary<string, TutorExercise>>?> ReadExercisesAsync(LessonReference lesson, CancellationToken cancellation) =>
        ReadAsync<Dictionary<string, Dictionary<string, TutorExercise>>>(lesson, "tutor", cancellation);

    private async Task<T?> ReadAsync<T>(LessonReference lesson, string suffix, CancellationToken cancellation) where T : class
    {
        var name = string.Create(CultureInfo.InvariantCulture, $"v{lesson.Version}.{suffix}.json");
        var file = new FileInfo(Path.Combine(root, lesson.Id, name));
        if (!file.Exists) return null;
        if (file.Length > 256 * 1024 || (file.Attributes & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Invalid tutor asset.");
        await using var stream = file.OpenRead();
        var content = await JsonSerializer.DeserializeAsync<TutorAsset<T>>(stream, json, cancellation);
        if (content is null || content.SchemaVersion != 1 || content.LessonId != lesson.Id ||
            content.Version != lesson.Version || content.Pages is null)
            throw new InvalidDataException("Invalid tutor asset.");
        return content.Pages;
    }

    private sealed record TutorAsset<T>(int SchemaVersion, string LessonId, int Version, T Pages);
}
