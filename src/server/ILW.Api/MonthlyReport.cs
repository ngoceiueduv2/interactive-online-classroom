using System.Globalization;
using System.Text;
using MySqlConnector;

internal static class MonthlyReport
{
    private sealed record PersonRow(string Id, string Name, string? Code, long LessonCount, long PairedSeconds);
    private static readonly TimeZoneInfo SchoolZone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Bangkok");

    public static void MapMonthlyReport(this RouteGroupBuilder admin)
    {
        admin.MapGet("/reports/monthly", (string? month, string? group, LessonStore store, CancellationToken cancellationToken) =>
            ReadAsync(month, group, store, asCsv: false, cancellationToken));
        admin.MapGet("/reports/monthly.csv", (string? month, string? group, LessonStore store, CancellationToken cancellationToken) =>
            ReadAsync(month, group, store, asCsv: true, cancellationToken));
    }

    private static async Task<IResult> ReadAsync(string? month, string? group, LessonStore store, bool asCsv, CancellationToken cancellationToken)
    {
        if (!DateTime.TryParseExact(month, "yyyy-MM", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start) ||
            start.Year is < 2 or > 9998 || group is not (null or "class" or "teacher" or "student")) return Results.BadRequest();

        try
        {
            var rows = await store.MonthlyAsync(TimeZoneInfo.ConvertTimeToUtc(start, SchoolZone),
                TimeZoneInfo.ConvertTimeToUtc(start.AddMonths(1), SchoolZone), cancellationToken);
            var totalSeconds = rows.Sum(row => row.PairedMicroseconds) / 1_000_000;
            if (group is "teacher" or "student")
            {
                var teacher = group == "teacher";
                var people = rows.GroupBy(row => teacher ? row.TeacherId ?? row.WorkspaceId : row.StudentId)
                    .Select(person =>
                    {
                        var first = person.First();
                        return new PersonRow(person.Key, teacher ? first.TeacherName : first.StudentName,
                            teacher ? first.TeacherCode : first.StudentCode, person.Sum(row => row.LessonCount),
                            person.Sum(row => row.PairedMicroseconds) / 1_000_000);
                    }).OrderBy(person => person.Name).ThenBy(person => person.Code).ThenBy(person => person.Id).ToArray();
                return asCsv
                    ? Results.File(BuildPeopleCsv(month!, people, teacher), "text/csv; charset=utf-8", $"ilw-bao-cao-{month}-{group}.csv")
                    : Results.Ok(new { Month = month, Group = group, TimeZone = SchoolZone.Id, Rows = people, TotalSeconds = totalSeconds });
            }
            return asCsv
                ? Results.File(BuildCsv(month!, rows), "text/csv; charset=utf-8", $"ilw-bao-cao-{month}.csv")
                : Results.Ok(new { Month = month, Group = "class", TimeZone = SchoolZone.Id, Rows = rows, TotalSeconds = totalSeconds });
        }
        catch (MySqlException) { return Results.StatusCode(503); }
    }

    private static byte[] BuildPeopleCsv(string month, IReadOnlyList<PersonRow> rows, bool teacher)
    {
        var output = new StringBuilder($"\uFEFFTháng,Mã hồ sơ,{(teacher ? "Giáo viên" : "Học sinh")},Số buổi,Thời lượng (giây)\r\n");
        foreach (var row in rows)
            output.Append(month).Append(',').Append(Cell(row.Code ?? row.Id)).Append(',').Append(Cell(row.Name)).Append(',')
                .Append(row.LessonCount.ToString(CultureInfo.InvariantCulture)).Append(',')
                .Append(row.PairedSeconds.ToString(CultureInfo.InvariantCulture)).Append("\r\n");
        return Encoding.UTF8.GetBytes(output.ToString());
    }

    private static byte[] BuildCsv(string month, IReadOnlyList<MonthlyLessonRow> rows)
    {
        var output = new StringBuilder("\uFEFFTháng,Mã lớp,Tên lớp,Giáo viên,Học sinh,Số buổi,Thời lượng (giây)\r\n");
        foreach (var row in rows)
        {
            output.Append(month).Append(',').Append(row.WorkspaceId).Append(',')
                .Append(Cell(row.Label ?? "")).Append(',').Append(Cell(row.TeacherName)).Append(',').Append(Cell(row.StudentName))
                .Append(',').Append(row.LessonCount.ToString(CultureInfo.InvariantCulture))
                .Append(',').Append(row.PairedSeconds.ToString(CultureInfo.InvariantCulture)).Append("\r\n");
        }
        return Encoding.UTF8.GetBytes(output.ToString());
    }

    private static string Cell(string value)
    {
        var leading = value.AsSpan().TrimStart();
        var formula = !leading.IsEmpty && "=+-@＝＋－＠".Contains(leading[0]);
        return "\"" + (formula ? "\t" : "") + value.Replace("\"", "\"\"") + "\"";
    }
}
