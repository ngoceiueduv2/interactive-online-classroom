using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.SignalR;

internal sealed record ValidatedChange(string Table, string Id, string? PageId, JsonElement Payload, bool Delete = false);

internal static partial class LearningValidation
{
    [GeneratedRegex(@"\A-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?\z", RegexOptions.CultureInvariant)]
    private static partial Regex DecimalPattern();

    public static ValidatedChange Validate(LearningOperation operation, string role, LessonIndex lesson)
    {
        var payload = operation.Payload;
        return operation.Kind switch
        {
            "response.upsert" when role == "student" => Response(payload, lesson),
            "review.upsert" when role == "teacher" => Review(payload, lesson),
            "annotation.upsert" => Annotation(payload, lesson),
            "annotation.delete" => Delete("annotations", "annotationId", payload),
            "note.upsert" => Note(payload, lesson),
            "note.delete" => Delete("notes", "noteId", payload),
            _ => throw new HubException("This learning operation is unavailable to this role.")
        };
    }

    private static ValidatedChange Response(JsonElement payload, LessonIndex lesson)
    {
        RequireKeys(payload, "fieldId value", "");
        var id = Id(payload, "fieldId");
        var value = payload.GetProperty("value");
        if (!lesson.Fields.TryGetValue(id, out var field)) throw Invalid();
        var valid = value.ValueKind == JsonValueKind.Null || field.Type switch
        {
            "text" => Text(value, field.MaxLength!.Value, field.Multiline),
            "number" => Text(value, field.MaxLength!.Value, false) && DecimalPattern().IsMatch(value.GetString()!),
            "single-choice" => value.ValueKind == JsonValueKind.String && field.Options.Contains(value.GetString()!),
            "multiple-choice" => ValidChoices(value, field.Options),
            "ink" => ValidInk(value),
            _ => false
        };
        if (!valid) throw Invalid();
        return new("responses", id, field.PageId, payload);
    }

    private static ValidatedChange Review(JsonElement payload, LessonIndex lesson)
    {
        RequireKeys(payload, "questionId status comment", "");
        var id = Id(payload, "questionId");
        var pages = QuestionPages(lesson, id);
        var status = String(payload, "status");
        if (pages.Length == 0 || status is not ("not_started" or "in_progress" or "answered" or "needs_revision" or "complete") ||
            !Text(payload.GetProperty("comment"), 2048, true)) throw Invalid();
        return new("reviews", id, pages.Length == 1 ? pages[0] : null, payload);
    }

    private static ValidatedChange Annotation(JsonElement payload, LessonIndex lesson)
    {
        var kind = String(payload, "kind");
        var required = "annotationId pageId kind style ";
        switch (kind)
        {
            case "pen":
            case "highlight":
                RequireKeys(payload, required + "points", "fieldId");
                var points = payload.GetProperty("points");
                if (points.ValueKind != JsonValueKind.Array || points.GetArrayLength() is < 1 or > 2000) throw Invalid();
                foreach (var point in points.EnumerateArray())
                {
                    RequireKeys(point, "x y", "pressure");
                    Coordinate(point, "x");
                    Coordinate(point, "y");
                    if (point.TryGetProperty("pressure", out _)) Coordinate(point, "pressure");
                }
                break;
            case "text":
                RequireKeys(payload, required + "region text", "fieldId");
                Region(payload.GetProperty("region"));
                if (!Text(payload.GetProperty("text"), 2048, true)) throw Invalid();
                break;
            case "rectangle":
            case "ellipse":
            case "line":
                RequireKeys(payload, required + "region", "fieldId");
                Region(payload.GetProperty("region"));
                break;
            default:
                throw Invalid();
        }

        var style = payload.GetProperty("style");
        RequireKeys(style, "color width opacity", "");
        var color = String(style, "color");
        if (color.Length != 7 || color[0] != '#' || !color[1..].All(char.IsAsciiHexDigit) ||
            Coordinate(style, "width") is <= 0 or > 0.1) throw Invalid();
        Coordinate(style, "opacity");
        var id = GuidId(payload, "annotationId");
        var page = Id(payload, "pageId");
        if (!lesson.Pages.Contains(page, StringComparer.Ordinal)) throw Invalid();
        if (payload.TryGetProperty("fieldId", out _) &&
            (!lesson.Fields.TryGetValue(Id(payload, "fieldId"), out var field) || field.PageId != page))
            throw Invalid();
        return new("annotations", id, page, payload);
    }

    private static ValidatedChange Note(JsonElement payload, LessonIndex lesson)
    {
        RequireKeys(payload, "noteId body", "pageId questionId region");
        var id = GuidId(payload, "noteId");
        var body = payload.GetProperty("body");
        if (!Text(body, 1024, true) || string.IsNullOrWhiteSpace(body.GetString())) throw Invalid();
        var page = payload.TryGetProperty("pageId", out _) ? Id(payload, "pageId") : null;
        if (page is not null && !lesson.Pages.Contains(page, StringComparer.Ordinal)) throw Invalid();
        if (payload.TryGetProperty("questionId", out _))
        {
            var pages = QuestionPages(lesson, Id(payload, "questionId"));
            if (pages.Length == 0 || (page is not null && !pages.Contains(page, StringComparer.Ordinal))) throw Invalid();
            if (page is null && pages.Length == 1) page = pages[0];
        }
        if (payload.TryGetProperty("region", out var region))
        {
            if (page is null) throw Invalid();
            Region(region);
        }
        return new("notes", id, page, payload);
    }

    private static ValidatedChange Delete(string table, string key, JsonElement payload)
    {
        RequireKeys(payload, key, "");
        return new(table, GuidId(payload, key), null, payload, true);
    }

    private static bool ValidChoices(JsonElement value, IReadOnlySet<string> options)
    {
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > options.Count) return false;
        var unique = new HashSet<string>(StringComparer.Ordinal);
        return value.EnumerateArray().All(option => option.ValueKind == JsonValueKind.String &&
            options.Contains(option.GetString()!) && unique.Add(option.GetString()!));
    }

    private static bool ValidInk(JsonElement value)
    {
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > 200) return false;
        var unique = new HashSet<Guid>();
        return value.EnumerateArray().All(item => item.ValueKind == JsonValueKind.String &&
            Guid.TryParseExact(item.GetString(), "D", out var id) && id != Guid.Empty && unique.Add(id));
    }

    private static bool Text(JsonElement value, int maxLength, bool multiline) =>
        value.ValueKind == JsonValueKind.String && value.GetString() is { } text && text.Length <= maxLength &&
        text.All(character => !char.IsControl(character) || (multiline && character is '\n' or '\r' or '\t'));

    private static string[] QuestionPages(LessonIndex lesson, string id) =>
        lesson.Fields.Values.Where(field => field.QuestionId == id).Select(field => field.PageId).Distinct(StringComparer.Ordinal).ToArray();

    private static void Region(JsonElement value)
    {
        RequireKeys(value, "x y width height", "");
        var x = Coordinate(value, "x");
        var y = Coordinate(value, "y");
        var width = Coordinate(value, "width");
        var height = Coordinate(value, "height");
        if (width <= 0 || height <= 0 || x + width > 1.000000001 || y + height > 1.000000001) throw Invalid();
    }

    private static double Coordinate(JsonElement value, string key)
    {
        if (!value.TryGetProperty(key, out var property) || property.ValueKind != JsonValueKind.Number ||
            !property.TryGetDouble(out var number) || !double.IsFinite(number) || number is < 0 or > 1) throw Invalid();
        return number;
    }

    private static string Id(JsonElement value, string key)
    {
        var id = String(value, key);
        return LessonContent.ValidId(id) ? id : throw Invalid();
    }

    private static string GuidId(JsonElement value, string key) =>
        Guid.TryParseExact(String(value, key), "D", out var id) && id != Guid.Empty ? id.ToString("D") : throw Invalid();

    private static string String(JsonElement value, string key) =>
        value.ValueKind == JsonValueKind.Object && value.TryGetProperty(key, out var item) &&
        item.ValueKind == JsonValueKind.String ? item.GetString()! : throw Invalid();

    private static void RequireKeys(JsonElement value, string required, string optional)
    {
        if (value.ValueKind != JsonValueKind.Object) throw Invalid();
        var remaining = required.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToHashSet(StringComparer.Ordinal);
        var acceptedOptional = optional.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToHashSet(StringComparer.Ordinal);
        foreach (var property in value.EnumerateObject())
            if (!remaining.Remove(property.Name) && !acceptedOptional.Remove(property.Name)) throw Invalid();
        if (remaining.Count != 0) throw Invalid();
    }

    private static HubException Invalid() => new("Invalid learning object or lesson reference.");
}
