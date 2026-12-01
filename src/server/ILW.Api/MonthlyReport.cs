using System.Globalization;
using System.Text;
using MySqlConnector;

internal static class MonthlyReport
{
    private static readonly TimeZoneInfo SchoolZone = TimeZoneInfo.FindSystemTimeZoneById("Asia/Bangkok");

    public static void MapMonthlyReport(this RouteGroupBuilder admin)
    {
        admin.MapGet("/reports/monthly", (string? month, LessonStore store, CancellationToken cancellationToken) =>
            ReadAsync(month, store, asCsv: false, cancellationToken));
        admin.MapGet("/reports/monthly.csv", (string? month, LessonStore store, CancellationToken cancellationToken) =>
            ReadAsync(month, store, asCsv: true, cancellationToken));
    }

    private static async Task<IResult> ReadAsync(string? month, LessonStore store, bool asCsv, CancellationToken cancellationToken)
    {
        if (!DateTime.TryParseExact(month, "yyyy-MM", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start) ||
            start.Year is < 2 or > 9998) return Results.BadRequest();

        try
        {
            var rows = await store.MonthlyAsync(TimeZoneInfo.ConvertTimeToUtc(start, SchoolZone),
                TimeZoneInfo.ConvertTimeToUtc(start.AddMonths(1), SchoolZone), cancellationToken);
            return asCsv
                ? Results.File(BuildCsv(month!, rows), "text/csv; charset=utf-8", $"ilw-bao-cao-{month}.csv")
                : Results.Ok(new { Month = month, TimeZone = SchoolZone.Id, Rows = rows });
        }
        catch (MySqlException) { return Results.StatusCode(503); }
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
