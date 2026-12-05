using System.Net.Mail;
using System.Text.Encodings.Web;

internal sealed class BrandProfile(IConfiguration configuration)
{
    public string Name { get; } = ReadLabel(configuration["Brand:Name"], "MathBook English");
    public string? OperatorName { get; } = ReadOptionalLabel(configuration["Brand:OperatorName"]);
    public string HomeUrl { get; } = HomeOrigin(configuration["Brand:HomeUrl"]);
    public string SupportEmail { get; } = Email(configuration["Brand:SupportEmail"]);
    public string PrivacyPath => "/privacy";
    public string TermsPath => "/terms";

    private static string? ReadOptionalLabel(string? value) =>
        value?.Trim() is { Length: >= 1 and <= 100 } label && !label.Any(char.IsControl) ? label : null;

    private static string ReadLabel(string? value, string fallback) => ReadOptionalLabel(value) ?? fallback;

    private static string HomeOrigin(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == "https" &&
        uri.AbsolutePath == "/" && string.IsNullOrEmpty(uri.UserInfo) &&
        string.IsNullOrEmpty(uri.Query) && string.IsNullOrEmpty(uri.Fragment)
            ? uri.GetLeftPart(UriPartial.Authority) : "https://english.mathbook.vn";

    private static string Email(string? value) =>
        value is { Length: >= 3 and <= 254 } && MailAddress.TryCreate(value, out var address) && address.Address == value
            ? value : "ngoceiuedu@gmail.com";
}

internal static class BrandEndpoints
{
    private const string Description = "Lớp học tiếng Anh trực tuyến 1–1 và tự học có hướng dẫn.";
    private static readonly HtmlEncoder Html = HtmlEncoder.Default;

    public static void MapBrand(this WebApplication app)
    {
        app.MapGet("/", (BrandProfile brand) => Page(brand, "/", brand.Name, Home(brand)));
        app.MapGet("/privacy", (BrandProfile brand) => Page(brand, brand.PrivacyPath, "Chính sách quyền riêng tư", Privacy(brand)));
        app.MapGet("/terms", (BrandProfile brand) => Page(brand, brand.TermsPath, "Điều khoản sử dụng", Terms(brand)));
        app.MapGet("/api/v1/brand", (BrandProfile brand) => Results.Ok(new
        {
            brand.Name, brand.PrivacyPath, brand.TermsPath
        }));
    }

    private static IResult Page(BrandProfile brand, string path, string title, string content)
    {
        var pageTitle = path == "/" ? brand.Name : $"{title} · {brand.Name}";
        return Results.Content($"""
            <!doctype html>
            <html lang="vi">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <meta name="description" content="{Html.Encode(brand.Name + " · " + Description)}">
              <title>{Html.Encode(pageTitle)}</title>
              <link rel="canonical" href="{Html.Encode(brand.HomeUrl + path)}">
              <link rel="stylesheet" href="/public-brand.css">
            </head>
            <body>
              <header class="site-header">
                <a class="brand" href="/">{Html.Encode(brand.Name)}</a>
                <a class="admin" href="/admin">Quản trị lớp học</a>
              </header>
              <main>{content}</main>
              <footer class="site-footer">
                <nav aria-label="Thông tin dịch vụ">
                  <a href="{brand.PrivacyPath}">Chính sách quyền riêng tư</a>
                  <a href="{brand.TermsPath}">Điều khoản sử dụng</a>
                </nav>
                <span>Hỗ trợ {Contact(brand)}</span>
              </footer>
            </body>
            </html>
            """, "text/html; charset=utf-8");
    }

    private static string Contact(BrandProfile brand) =>
        $"""<a href="mailto:{Uri.EscapeDataString(brand.SupportEmail)}">{Html.Encode(brand.SupportEmail)}</a>""";

    private static string Operator(BrandProfile brand) => Html.Encode(brand.OperatorName ?? brand.Name);

    private static string Home(BrandProfile brand) => $"""
        <section class="hero">
          <h1>{Html.Encode(brand.Name)}</h1>
          <p class="intro">{Description}</p>
          <p>Giáo viên và học sinh cùng đọc sách tương tác, trao đổi và lưu bài làm để tiếp tục ở buổi sau.</p>
          <p lang="en">An interactive English classroom for one teacher and one learner, with guided self-study and saved progress.</p>
        </section>
        <section class="entry-note" aria-labelledby="entry-title">
          <h2 id="entry-title">Cần link vào phòng</h2>
          <p>Mở liên kết riêng mà giáo viên hoặc người quản lý lớp đã gửi cho bạn. Nếu cần cấp lại liên kết, liên hệ {Contact(brand)}.</p>
        </section>
        """;

    private static string Privacy(BrandProfile brand) => $"""
        <h1>Chính sách quyền riêng tư</h1>
        <p>{Operator(brand)} vận hành dịch vụ tại {Html.Encode(brand.HomeUrl)}. Liên hệ {Contact(brand)} về dữ liệu và quyền riêng tư.</p>
        <h2>Dữ liệu lớp học</h2>
        <p>Hệ thống dùng tên hiển thị và liên kết riêng theo vai trò để xác định đúng lớp. Câu trả lời, bài viết, ghi chú, nhận xét, tin nhắn và thời gian tham gia được lưu để duy trì lớp, phản hồi bài làm và lập báo cáo học tập. Dữ liệu học tập được duy trì theo lớp để tiếp tục học ở các buổi sau. Trình duyệt dùng cookie đăng nhập cho quản trị và lưu thông tin phiên vào lớp để nối lại kết nối.</p>
        <h2>Âm thanh, hình ảnh và bản ghi</h2>
        <p>Mic, camera và màn hình trực tiếp được truyền mã hóa bằng WebRTC. Khi quản trị viên bật ghi cho lớp, giáo viên chọn màn hình để chia sẻ với trình ghi của Chrome. Bản ghi có thể chứa hình ảnh trên màn hình và âm thanh thu được trong buổi học. Ứng dụng thông báo khả năng ghi trước khi vào phòng và hiển thị trạng thái ghi trong lớp.</p>
        <p>Bản ghi được tải vào thư mục Google Drive riêng do đơn vị vận hành quản lý. Hệ thống dùng quyền theo tệp <code>drive.file</code> để lưu và quản lý bản ghi cũng như thư mục lưu trữ được chỉ định. Giáo viên, học sinh và phụ huynh vào lớp bằng liên kết riêng. Việc vào lớp không yêu cầu cấp quyền cho Drive cá nhân.</p>
        <p>Người có quyền của lớp và quản trị viên được phân quyền có thể xem lại. Quyền xem hết hạn trong tối đa 30 ngày. Hệ thống lên lịch xóa tệp trên Drive và thử lại nếu kho lưu trữ tạm thời không thực hiện được. Trình duyệt có thể giữ bản tạm để phục hồi khi việc tải bị gián đoạn. Nếu đơn vị vận hành bật chế độ xuất cục bộ, bản xuất được lưu trên thiết bị.</p>
        <h2>Sử dụng dữ liệu Google</h2>
        <p>{Html.Encode(brand.Name)} sử dụng và chuyển giao thông tin nhận từ các API của Google theo <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, bao gồm các yêu cầu Limited Use.</p>
        <h2>Hỗ trợ tự học</h2>
        <p>Tutor tích hợp sử dụng nội dung bài học và tiến độ đã lưu để đưa ra gợi ý. Khi Gemini được bật trong cấu hình dành cho người trưởng thành đủ điều kiện, dịch vụ gửi ngữ cảnh bài học đã chọn cho Google để tạo hướng dẫn. Khóa API nhập trong chế độ trình duyệt chỉ lưu trong bộ nhớ cục bộ của trình duyệt và được gửi trực tiếp tới Google khi gọi Gemini.</p>
        <h2>Yêu cầu về dữ liệu</h2>
        <p>Để hỏi, yêu cầu sửa hoặc xóa dữ liệu, hãy liên hệ {Contact(brand)}. Gửi thông tin đủ để xác định lớp và nội dung cần xử lý. Giữ bí mật đường link vào lớp và thông tin đăng nhập khi trao đổi.</p>

        <section lang="en" class="translation">
          <h2>Privacy Policy</h2>
          <p>{Operator(brand)} operates the service at {Html.Encode(brand.HomeUrl)}. For privacy and data requests, contact {Contact(brand)}.</p>
          <h3>Classroom records</h3>
          <p>The service uses display names and role-specific links to identify the right classroom. It stores responses, written work, notes, feedback, messages and attendance for learning continuity, teacher feedback and progress reporting. The browser keeps an admin sign-in cookie and classroom session information used to reconnect.</p>
          <h3>Live media and recordings</h3>
          <p>Microphone, camera and live screen sharing use encrypted WebRTC. When an administrator enables recording for a class, the teacher selects a screen in Chrome. A recording may contain screen content and lesson audio. The room discloses recording before entry and shows when it is active.</p>
          <p>Recordings go to a private Google Drive folder managed by the service operator. The service uses the per-file <code>drive.file</code> scope for recordings and the designated storage folder. Joining by classroom link does not require access to a participant’s personal Google Drive.</p>
          <p>Authorized classroom members and administrators can play recordings. Playback access expires within 30 days. The service schedules deletion from Drive and retries if storage is unavailable. The browser may retain a recovery draft following an interrupted upload. If the operator enables local export, the exported copy is kept on the device.</p>
          <h3>Google data use</h3>
          <p>{Html.Encode(brand.Name)}’s use and transfer to any other app of information received from Google APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
          <h3>Solo study and data requests</h3>
          <p>The built-in tutor uses lesson context and saved progress. When Gemini is enabled in an eligible adult-only deployment, selected lesson context is sent to Google for guidance. A key entered in browser mode is kept in local browser storage and sent directly to Google for Gemini requests.</p>
          <p>Contact {Contact(brand)} to ask about, correct or delete data. Identify the class and the data concerned while keeping classroom links and credentials private.</p>
        </section>
        """;

    private static string Terms(BrandProfile brand) => $"""
        <h1>Điều khoản sử dụng</h1>
        <p>{Operator(brand)} cung cấp phòng học trực tuyến và công cụ tự học có hướng dẫn. Liên hệ {Contact(brand)} khi cần hỗ trợ.</p>
        <h2>Liên kết lớp và tài khoản</h2>
        <p>Chỉ sử dụng liên kết được cấp cho đúng vai trò của mình. Giữ link và dữ liệu lớp trong phạm vi người được phép. Nếu link bị chia sẻ nhầm, báo người quản lý lớp để xử lý quyền truy cập.</p>
        <h2>Chia sẻ và ghi hình</h2>
        <p>Chỉ trình chiếu hoặc phát nội dung mà bạn có quyền sử dụng trong lớp. Giữ an toàn cho trẻ em và tôn trọng quyền riêng tư của người khác. Khi lớp bật ghi, giáo viên cần kiểm tra màn hình và nguồn âm thanh trước khi ghi. Bản xem lại phục vụ việc học trong lớp. Cần có quyền phù hợp trước khi sao chép, chuyển tiếp hoặc công bố bản ghi.</p>
        <h2>Thông tin và hỗ trợ</h2>
        <p>Xem <a href="{brand.PrivacyPath}">Chính sách quyền riêng tư</a> về dữ liệu lớp, quyền xem và thời hạn lưu bản ghi. Liên hệ {Contact(brand)} để yêu cầu xử lý quyền truy cập, dữ liệu hoặc sự cố.</p>

        <section lang="en" class="translation">
          <h2>Terms of Service</h2>
          <p>{Operator(brand)} provides an online classroom and guided self-study. Contact {Contact(brand)} for support.</p>
          <h3>Classroom links and accounts</h3>
          <p>Use your assigned classroom link and keep that link and classroom data private. Notify the classroom manager if a link was shared in error so they can address access.</p>
          <h3>Sharing and recording</h3>
          <p>Share materials you are entitled to use. Keep the learning environment safe for children and respect other people’s privacy. In a class with recording enabled, the teacher should check the selected screen and audio sources. Playback is for classroom learning. Copying, forwarding or publishing a recording requires appropriate permission.</p>
          <h3>Privacy and support</h3>
          <p>See the <a href="{brand.PrivacyPath}">Privacy Policy</a> for classroom data, access and recording retention. Contact {Contact(brand)} for access, data requests or technical issues.</p>
        </section>
        """;
}
