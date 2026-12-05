using System.Globalization;
using System.Text;
using System.Text.Json;

internal sealed record GradingCriterion(string Label, int Points);
internal sealed record GradedAnswer(string FieldId, string PageId, string QuestionId, string Status,
    int Points, int Maximum, IReadOnlyList<GradingCriterion>? Criteria, bool RequiresTeacher = false);
internal sealed record LessonAssessment(long Revision, IReadOnlyList<GradedAnswer> Answers);
internal sealed record StudyHint(string Vi, string En);
internal sealed record StudyAnswer(string FieldId, IReadOnlyList<string> Values, IReadOnlyList<GradingCriterion>? Criteria);

internal sealed class LessonRubrics(IConfiguration configuration, IWebHostEnvironment environment)
{
    private readonly string root = configuration["Content:RubricRoot"] is { Length: > 0 } folder
        ? Path.GetFullPath(folder, environment.ContentRootPath)
        : Path.Combine(AppContext.BaseDirectory, "private-rubrics");
    private static readonly JsonSerializerOptions json = new(JsonSerializerDefaults.Web);

    public async Task<StudyHint?> ReadStudyHintAsync(LessonReference lesson, string pageId, string exerciseId,
        CancellationToken cancellationToken)
    {
        var file = new FileInfo(Path.Combine(root, lesson.Id, FormattableString.Invariant($"v{lesson.Version}.hints.json")));
        if (!file.Exists) return null;
        if (file.Length > 64 * 1024) throw InvalidRubric();
        await using var stream = file.OpenRead();
        var pages = await JsonSerializer.DeserializeAsync<Dictionary<string, Dictionary<string, StudyHint>>>(
            stream, json, cancellationToken);
        var hint = pages?.GetValueOrDefault(pageId)?.GetValueOrDefault(exerciseId);
        if (hint is not null && (!ValidHint(hint.Vi) || !ValidHint(hint.En))) throw InvalidRubric();
        return hint;
    }

    private static bool ValidHint(string? hint) => hint is { Length: <= 480 } && !string.IsNullOrWhiteSpace(hint);

    public async Task<LessonAssessment?> AssessAsync(LessonIndex lesson, long revision,
        IReadOnlyDictionary<string, JsonElement> responses, CancellationToken cancellationToken, IReadOnlySet<string>? fieldIds = null)
    {
        var rubric = await ReadAsync(lesson.Reference, cancellationToken);
        if (rubric is null) return null;
        var results = new List<GradedAnswer>(rubric.Items.Length);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in rubric.Items)
        {
            if (item?.FieldId is not { } id || !seen.Add(id) || !lesson.Fields.TryGetValue(id, out var field) || item.Points is < 1 or > 1000)
                throw InvalidRubric();
            if (fieldIds is not null && !fieldIds.Contains(id)) continue;
            var value = responses.GetValueOrDefault(id);
            var blank = value.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null ||
                value.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(value.GetString()) ||
                value.ValueKind == JsonValueKind.Array && value.GetArrayLength() == 0;
            if (item.Criteria is { } criteria)
            {
                if (criteria.Length == 0 || criteria.Any(entry => entry is null || string.IsNullOrWhiteSpace(entry.Label) || entry.Points is < 1 or > 1000) ||
                    criteria.Sum(entry => (long)entry.Points) != item.Points ||
                    item.Accepted is not null || item.AcceptedTextGroups is not null)
                    throw InvalidRubric();
                results.Add(new(id, field.PageId, field.QuestionId, blank ? "blank" : "manual", 0, item.Points,
                    fieldIds is null ? criteria : null, RequiresTeacher: true));
                continue;
            }
            bool correct;
            if (item.AcceptedTextGroups is { } groups)
            {
                if (field.Type != "text" || item.Accepted is not null) throw InvalidRubric();
                var aliases = TextAliases(groups);
                correct = !blank && value.ValueKind == JsonValueKind.String &&
                    MatchesTextGroups(value.GetString()!, groups.Length, aliases);
            }
            else
            {
                var expected = item.Accepted;
                if (expected is not { Length: > 0 } || expected.Any(answer => !ValidKey(field, answer))) throw InvalidRubric();
                correct = !blank && expected.Any(answer => Matches(field.Type, value, answer));
            }
            results.Add(new(id, field.PageId, field.QuestionId, blank ? "blank" : correct ? "correct" : "incorrect",
                correct ? item.Points : 0, item.Points, null));
        }
        return fieldIds is not null && results.Count == 0 ? null : new(revision, results);
    }

    public async Task<IReadOnlyList<StudyAnswer>> ReadStudyAnswersAsync(LessonIndex lesson, IReadOnlySet<string> fields,
        CancellationToken cancellation)
    {
        var rubric = await ReadAsync(lesson.Reference, cancellation);
        if (rubric is null) return [];
        return rubric.Items.Where(item => fields.Contains(item.FieldId)).Select(item =>
        {
            IReadOnlyList<string> values = item.AcceptedTextGroups is { } groups
                ? groups.Select(group => group.OrderByDescending(value => value.Length).First()).ToArray()
                : item.Accepted?.FirstOrDefault() switch
                {
                    { ValueKind: JsonValueKind.Array } value => value.EnumerateArray().Select(part => part.GetString()!).ToArray(),
                    { ValueKind: JsonValueKind.String } value => [value.GetString()!],
                    _ => []
                };
            return new StudyAnswer(item.FieldId, values, item.Criteria);
        }).ToArray();
    }

    private async Task<Rubric?> ReadAsync(LessonReference reference, CancellationToken cancellationToken)
    {
        var path = Path.Combine(root, reference.Id, FormattableString.Invariant($"v{reference.Version}.json"));
        var file = new FileInfo(path);
        if (!file.Exists) return null;
        if (file.Length > 512 * 1024) throw InvalidRubric();
        await using var stream = file.OpenRead();
        var rubric = await JsonSerializer.DeserializeAsync<Rubric>(stream, json, cancellationToken);
        if (rubric is null || rubric.LessonId != reference.Id || rubric.Version != reference.Version || rubric.Items is not { Length: > 0 })
            throw InvalidRubric();
        return rubric;
    }

    private static bool ValidKey(CatalogField field, JsonElement answer) => field.Type switch
    {
        "multiple-choice" => Choices(answer) is { Count: > 0 } choices && choices.IsSubsetOf(field.Options),
        "single-choice" => answer.ValueKind == JsonValueKind.String && field.Options.Contains(answer.GetString()!),
        "number" => Number(answer) is not null,
        "text" => answer.ValueKind == JsonValueKind.String && Normalize(answer.GetString()!).Length > 0,
        _ => false
    };

    private static bool Matches(string kind, JsonElement value, JsonElement answer) => kind switch
    {
        "multiple-choice" => Choices(value) is { } chosen && chosen.SetEquals(Choices(answer)!),
        "number" => Number(value) == Number(answer),
        "text" => value.ValueKind == JsonValueKind.String && Normalize(value.GetString()!) == Normalize(answer.GetString()!),
        _ => value.ValueKind == JsonValueKind.String && value.GetString() == answer.GetString()
    };

    private static HashSet<string>? Choices(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Array) return null;
        var results = new HashSet<string>(StringComparer.Ordinal);
        foreach (var option in value.EnumerateArray())
            if (option.ValueKind != JsonValueKind.String || !results.Add(option.GetString()!)) return null;
        return results;
    }

    private static Dictionary<string, int> TextAliases(string[][] groups)
    {
        if (groups.Length is < 1 or > 20) throw InvalidRubric();
        var aliases = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var index = 0; index < groups.Length; index++)
        {
            if (groups[index] is not { Length: > 0 } alternatives) throw InvalidRubric();
            foreach (var alternative in alternatives)
            {
                if (alternative is null || Normalize(alternative) is not { Length: > 0 } alias ||
                    !aliases.TryAdd(alias, index))
                    throw InvalidRubric();
            }
        }
        return aliases;
    }

    private static bool MatchesTextGroups(string value, int count, IReadOnlyDictionary<string, int> aliases)
    {
        var parts = value.Normalize(NormalizationForm.FormKC)
            .Split([',', ';', '/', '\r', '\n'], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 1 && count > 1)
        {
            var letters = parts[0].Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (letters.All(letter => Normalize(letter).Length == 1)) parts = letters;
        }
        if (parts.Length != count) return false;
        var matched = new HashSet<int>();
        foreach (var part in parts)
            if (!aliases.TryGetValue(Normalize(part), out var group) || !matched.Add(group)) return false;
        return true;
    }

    private static decimal? Number(JsonElement value) => value.ValueKind == JsonValueKind.String &&
        decimal.TryParse(value.GetString()!.Trim().Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var number) ? number : null;

    private static string Normalize(string value) => string.Join(' ', value.Normalize(NormalizationForm.FormKC)
        .ToLowerInvariant().Replace('’', '\'').Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).TrimEnd('.', '!', '?').TrimEnd();

    private static InvalidDataException InvalidRubric() => new("Invalid lesson rubric.");
    private sealed record Rubric(string LessonId, int Version, RubricEntry[] Items);
    private sealed record RubricEntry(string FieldId, int Points, JsonElement[]? Accepted, GradingCriterion[]? Criteria,
        string[][]? AcceptedTextGroups);
}
