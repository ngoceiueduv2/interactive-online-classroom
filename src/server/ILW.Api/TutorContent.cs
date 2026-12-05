using System.Globalization;
using System.Text.Json;

internal sealed record TutorEntry(string Id, string Label, string GuideVi, string ExampleEn);
internal sealed record TutorPage(string GoalVi, string ReadingEn, TutorEntry[] Vocabulary, TutorEntry[] Grammar);
internal sealed record TutorExercise(string Skill, string? HintVi, string? ExplanationVi, TutorTransfer? Transfer);
internal sealed record TutorTransfer(string Question, string[] Options, int AnswerIndex, string WhyVi);
internal sealed record TutorTransferQuestion(string Question, string[] Options);
internal sealed record TutorTransferResult(bool Correct, string WhyVi);
internal sealed record TutorContext(TutorPage? Page, IReadOnlyDictionary<string, string> Skills, TutorAvailability Provider);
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
