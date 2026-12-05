using System.Net.Mail;
using System.Text.Encodings.Web;
using System.Text.Json;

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
        app.MapGet("/robots.txt", (BrandProfile brand) => Results.Text($"""
            User-agent: *
            Disallow: /api/
            Disallow: /hubs/
            Disallow: /lessons/
            Sitemap: {brand.HomeUrl}/sitemap.xml
            """, "text/plain; charset=utf-8"));
        app.MapGet("/sitemap.xml", (BrandProfile brand) => Results.Content($"""
            <?xml version="1.0" encoding="UTF-8"?>
            <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
              <url><loc>{Html.Encode(brand.HomeUrl)}/</loc></url>
              <url><loc>{Html.Encode(brand.HomeUrl + brand.PrivacyPath)}</loc></url>
              <url><loc>{Html.Encode(brand.HomeUrl + brand.TermsPath)}</loc></url>
            </urlset>
            """, "application/xml; charset=utf-8"));
        app.MapGet("/api/v1/brand", (BrandProfile brand) => Results.Ok(new
        {
            brand.Name, brand.PrivacyPath, brand.TermsPath
        }));
    }

    private static IResult Page(BrandProfile brand, string path, string title, string content)
    {
        var home = path == "/";
        var pageTitle = home ? $"{brand.Name} · Lớp tiếng Anh trực tuyến 1–1" : $"{title} · {brand.Name}";
        var description = home ? Description : path == brand.PrivacyPath
            ? $"Cách {brand.Name} xử lý dữ liệu lớp học, bản ghi, quyền xem và yêu cầu về quyền riêng tư."
            : $"Quy tắc sử dụng liên kết lớp, chia sẻ nội dung và xem lại buổi học trên {brand.Name}.";
        var canonical = Html.Encode(brand.HomeUrl + path);
        var searchData = home ? SearchData(brand) : "";
        return Results.Content($"""
            <!doctype html>
            <html lang="vi">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <meta name="description" content="{Html.Encode(description)}">
              <meta property="og:type" content="website">
              <meta property="og:locale" content="vi_VN">
              <meta property="og:site_name" content="{Html.Encode(brand.Name)}">
              <meta property="og:title" content="{Html.Encode(pageTitle)}">
              <meta property="og:description" content="{Html.Encode(description)}">
              <meta property="og:url" content="{canonical}">
              <meta property="og:image" content="{Html.Encode(brand.HomeUrl)}/brand/study-session.webp">
              <title>{Html.Encode(pageTitle)}</title>
              <link rel="canonical" href="{canonical}">
              <link rel="icon" href="/brand/mathbook-mark.png" type="image/png">
              <link rel="stylesheet" href="/public-brand.css">
              {searchData}
            </head>
            <body class="{(home ? "public-home" : "public-policy")}">
              <a class="skip" href="#main-content">Chuyển đến nội dung</a>
              <header class="site-header">
                <div class="shell site-bar">
                  <a class="brand" href="/"><img src="/brand/mathbook-mark.png" width="38" height="38" alt="">{Html.Encode(brand.Name)}</a>
                  <a class="admin" href="/admin">Quản trị lớp học <span aria-hidden="true">↗</span></a>
                </div>
              </header>
              <main id="main-content" class="shell">{content}</main>
              <footer class="site-footer">
                <div class="shell footer-inner">
                  <span class="footer-brand">{Html.Encode(brand.Name)}</span>
                  <nav aria-label="Thông tin dịch vụ">
                    <a href="{brand.PrivacyPath}">Chính sách quyền riêng tư</a>
                    <a href="{brand.TermsPath}">Điều khoản sử dụng</a>
                  </nav>
                  <span>Hỗ trợ {Contact(brand)}</span>
                </div>
              </footer>
            </body>
            </html>
            """, "text/html; charset=utf-8");
    }

    private static string SearchData(BrandProfile brand)
    {
        var schema = new Dictionary<string, object>
        {
            ["@context"] = "https://schema.org",
            ["@graph"] = new object[]
            {
                new Dictionary<string, object>
                {
                    ["@type"] = "WebSite",
                    ["@id"] = brand.HomeUrl + "/#website",
                    ["url"] = brand.HomeUrl + "/",
                    ["name"] = brand.Name,
                    ["description"] = Description,
                    ["inLanguage"] = new[] { "vi", "en" },
                    ["publisher"] = new Dictionary<string, string> { ["@id"] = brand.HomeUrl + "/#organization" }
                },
                new Dictionary<string, object>
                {
                    ["@type"] = "Organization",
                    ["@id"] = brand.HomeUrl + "/#organization",
                    ["name"] = brand.Name,
                    ["url"] = brand.HomeUrl + "/",
                    ["logo"] = brand.HomeUrl + "/brand/mathbook-mark.png",
                    ["email"] = brand.SupportEmail
                }
            }
        };
        return $"<script type=\"application/ld+json\">{JsonSerializer.Serialize(schema)}</script>";
    }

    private static string Contact(BrandProfile brand) =>
        $"""<a href="mailto:{Uri.EscapeDataString(brand.SupportEmail)}">{Html.Encode(brand.SupportEmail)}</a>""";

    private static string Operator(BrandProfile brand) => Html.Encode(brand.OperatorName ?? brand.Name);

    private static string Home(BrandProfile brand) => $"""
        <section class="hero" aria-labelledby="home-title">
          <div class="hero-copy">
            <p class="eyebrow">Lớp tiếng Anh trực tuyến 1–1</p>
            <h1 id="home-title">{Html.Encode(brand.Name)}</h1>
            <p class="intro">Học cùng giáo viên. Ôn lại theo nhịp của mình.</p>
            <p>Dành cho giáo viên và học sinh học tiếng Anh qua sách tương tác. Hai bên cùng đọc bài, nghe, làm bài và nhận nhận xét ngay trên từng trang sách.</p>
            <a class="primary-link" href="#entry-title">Cách vào lớp <span aria-hidden="true">↓</span></a>
          </div>
          <figure class="hero-image">
            <img src="/brand/study-session.webp" width="1200" height="900" fetchpriority="high"
                 alt="Người học làm bài trên sách trong lúc học tiếng Anh trực tuyến với giáo viên.">
          </figure>
        </section>
        <section class="workflow" aria-labelledby="workflow-title">
          <h2 id="workflow-title">Từ trang sách đến giờ tự học</h2>
          <div class="benefits">
            <section><h3>Học trên cùng trang sách</h3><p>Giáo viên hướng dẫn khi học sinh làm bài. Hai bên có thể trao đổi, viết ghi chú và nghe nội dung bài học.</p></section>
            <section><h3>Tiếp tục từ bài đang làm</h3><p>Câu trả lời và nhận xét được lưu trong lớp. Khi tự học, học sinh kiểm tra bài, xem lời giải đủ điều kiện và dùng gợi ý Tutor.</p></section>
            <section><h3>Xem lại phần cần ôn</h3><p>Ở lớp đã bật ghi hình, người được cấp quyền có thể xem lại buổi học trong tối đa 30 ngày.</p></section>
          </div>
        </section>
        <section class="entry-note" aria-labelledby="entry-title">
          <div><h2 id="entry-title">Cần link vào phòng</h2>
          <p>Mở liên kết riêng do giáo viên hoặc người quản lý lớp gửi. Liên hệ hỗ trợ nếu cần xử lý quyền truy cập.</p></div>
          <a class="support-link" href="mailto:{Uri.EscapeDataString(brand.SupportEmail)}">Liên hệ hỗ trợ <span aria-hidden="true">↗</span></a>
        </section>
        <p class="english-summary" lang="en">MathBook English brings one-to-one English tutoring, interactive books, saved feedback and guided self-study into a single classroom. Teachers and learners join through their own invitation links.</p>
        """;

    private static string Privacy(BrandProfile brand) => $"""
        <header class="policy-heading">
          <a href="/">Trang chủ</a>
          <h1>Chính sách quyền riêng tư</h1>
          <p>{Operator(brand)} vận hành dịch vụ tại {Html.Encode(brand.HomeUrl)}. Trang này giải thích dữ liệu dùng để tổ chức lớp học, ai có thể xem và cách gửi yêu cầu về dữ liệu.</p>
        </header>
        <div class="policy-layout">
        <nav class="policy-nav" aria-label="Nội dung chính sách">
          <strong>Trên trang này</strong>
          <ul><li><a href="#class-data">Dữ liệu lớp học</a></li><li><a href="#media">Ghi hình</a></li><li><a href="#google">Dữ liệu Google</a></li><li><a href="#tutor">Tutor</a></li><li><a href="#rights">Yêu cầu về dữ liệu</a></li><li><a href="#privacy-en" lang="en">English</a></li></ul>
        </nav>
        <article class="policy-article">
        <h2 id="class-data">Dữ liệu lớp học</h2>
        <p>Hệ thống dùng tên hiển thị và liên kết riêng theo vai trò để xác định đúng lớp. Câu trả lời, bài viết, ghi chú, nhận xét, tin nhắn và thời gian tham gia được lưu để duy trì lớp, phản hồi bài làm và lập báo cáo học tập. Dữ liệu học tập được duy trì theo lớp để tiếp tục học ở các buổi sau. Trình duyệt dùng cookie đăng nhập cho quản trị và lưu thông tin phiên vào lớp để nối lại kết nối.</p>
        <p>Người được cấp quyền vào lớp có thể xem dữ liệu lớp theo vai trò. Đơn vị vận hành dùng dịch vụ lưu trữ website và cơ sở dữ liệu để vận hành lớp. Dữ liệu học tập được giữ theo nhu cầu duy trì lớp và xử lý các yêu cầu liên quan. Thời hạn xem bản ghi được nêu riêng dưới đây.</p>
        <h2 id="media">Âm thanh, hình ảnh và bản ghi</h2>
        <p>Mic, camera và màn hình trực tiếp được truyền mã hóa bằng WebRTC. Khi quản trị viên bật ghi cho lớp, giáo viên chọn màn hình để chia sẻ với trình ghi của Chrome. Bản ghi có thể chứa hình ảnh trên màn hình và âm thanh thu được trong buổi học. Ứng dụng thông báo khả năng ghi trước khi vào phòng và hiển thị trạng thái ghi trong lớp.</p>
        <p>Đơn vị tổ chức lớp cần thông báo mục đích, phạm vi và người được xem trước khi bật ghi hình, đồng thời xử lý sự đồng ý theo quy định áp dụng. Với lớp có trẻ em, trách nhiệm này bao gồm việc trao đổi với người đại diện hợp pháp và trẻ khi cần. Việc Chrome yêu cầu chọn màn hình là bước cấp quyền kỹ thuật trên máy giáo viên.</p>
        <p>Bản ghi được tải vào thư mục Google Drive riêng do đơn vị vận hành quản lý. Hệ thống dùng quyền theo tệp <code>drive.file</code> để lưu và quản lý bản ghi cũng như thư mục lưu trữ được chỉ định. Giáo viên, học sinh và phụ huynh vào lớp bằng liên kết riêng. Việc vào lớp không yêu cầu cấp quyền cho Drive cá nhân.</p>
        <p>Người có quyền của lớp và quản trị viên được phân quyền có thể xem lại. Quyền xem hết hạn trong tối đa 30 ngày. Hệ thống lên lịch xóa tệp trên Drive và thử lại nếu kho lưu trữ tạm thời không thực hiện được. Trình duyệt có thể giữ bản tạm để phục hồi khi việc tải bị gián đoạn. Nếu đơn vị vận hành bật chế độ xuất cục bộ, bản xuất được lưu trên thiết bị.</p>
        <h2 id="google">Sử dụng dữ liệu Google</h2>
        <p>{Html.Encode(brand.Name)} sử dụng và chuyển giao thông tin nhận từ các API của Google theo <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, bao gồm các yêu cầu Limited Use.</p>
        <p>Google xử lý tệp bản ghi và siêu dữ liệu lưu trữ để cung cấp dịch vụ Drive. Vị trí xử lý có thể phụ thuộc vào tài khoản và dịch vụ Google được sử dụng.</p>
        <h2 id="tutor">Hỗ trợ tự học</h2>
        <p>Tutor tích hợp sử dụng nội dung bài học và tiến độ đã lưu để đưa ra gợi ý. Khi Gemini được bật trong cấu hình dành cho người trưởng thành đủ điều kiện, dịch vụ gửi ngữ cảnh bài học đã chọn cho Google để tạo hướng dẫn. Khóa API nhập trong chế độ trình duyệt chỉ lưu trong bộ nhớ cục bộ của trình duyệt và được gửi trực tiếp tới Google khi gọi Gemini.</p>
        <h2 id="rights">Yêu cầu về dữ liệu</h2>
        <p>Người học hoặc người đại diện hợp pháp có thể liên hệ {Contact(brand)} để yêu cầu biết dữ liệu đang được xử lý, truy cập, sửa, xóa, hạn chế xử lý hoặc rút lại sự đồng ý trong phạm vi pháp luật cho phép. Nêu lớp và dữ liệu cần xử lý. Đơn vị vận hành có thể yêu cầu thông tin xác minh phù hợp trước khi cung cấp hoặc thay đổi dữ liệu.</p>

        <section lang="en" class="translation" id="privacy-en">
          <h2>Privacy Policy</h2>
          <p>{Operator(brand)} operates the service at {Html.Encode(brand.HomeUrl)}. For privacy and data requests, contact {Contact(brand)}.</p>
          <h3>Classroom records</h3>
          <p>The service uses display names and role-specific links to identify the right classroom. It stores responses, written work, notes, feedback, messages and attendance for learning continuity, teacher feedback and progress reporting. The browser keeps an admin sign-in cookie and classroom session information used to reconnect.</p>
          <p>Authorized participants access classroom records according to their role. The operator uses website and database hosting to run the service and retains learning records as needed to maintain the classroom and handle related requests.</p>
          <h3>Live media and recordings</h3>
          <p>Microphone, camera and live screen sharing use encrypted WebRTC. When an administrator enables recording for a class, the teacher selects a screen in Chrome. A recording may contain screen content and lesson audio. The room discloses recording before entry and shows when it is active.</p>
          <p>The classroom organizer should explain the purpose, scope and viewers before enabling recording and handle consent as required by applicable law. For classes with children, this includes communicating with their legal representatives and the children where required. Chrome's screen selection prompt grants a technical permission on the teacher's device.</p>
          <p>Recordings go to a private Google Drive folder managed by the service operator. The service uses the per-file <code>drive.file</code> scope for recordings and the designated storage folder. Joining by classroom link does not require access to a participant’s personal Google Drive.</p>
          <p>Authorized classroom members and administrators can play recordings. Playback access expires within 30 days. The service schedules deletion from Drive and retries if storage is unavailable. The browser may retain a recovery draft following an interrupted upload. If the operator enables local export, the exported copy is kept on the device.</p>
          <h3>Google data use</h3>
          <p>{Html.Encode(brand.Name)}’s use and transfer to any other app of information received from Google APIs will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
          <p>Google processes recording files and storage metadata to provide Drive. Processing locations may depend on the Google account and service used.</p>
          <h3>Solo study and data requests</h3>
          <p>The built-in tutor uses lesson context and saved progress. When Gemini is enabled in an eligible adult-only deployment, selected lesson context is sent to Google for guidance. A key entered in browser mode is kept in local browser storage and sent directly to Google for Gemini requests.</p>
          <p>Learners or their legal representatives can contact {Contact(brand)} for information, access, correction, deletion, restriction or withdrawal of consent as provided by applicable law. Identify the class and data concerned. The operator may request appropriate verification before disclosing or changing records.</p>
        </section>
        </article>
        </div>
        """;

    private static string Terms(BrandProfile brand) => $"""
        <header class="policy-heading">
          <a href="/">Trang chủ</a>
          <h1>Điều khoản sử dụng</h1>
          <p>{Operator(brand)} cung cấp phòng học tiếng Anh trực tuyến 1–1 và công cụ tự học có hướng dẫn.</p>
        </header>
        <div class="policy-layout">
        <nav class="policy-nav" aria-label="Nội dung điều khoản">
          <strong>Trên trang này</strong>
          <ul><li><a href="#access">Quyền vào lớp</a></li><li><a href="#sharing">Chia sẻ và ghi hình</a></li><li><a href="#study">Nội dung và Tutor</a></li><li><a href="#help">Hỗ trợ</a></li><li><a href="#terms-en" lang="en">English</a></li></ul>
        </nav>
        <article class="policy-article">
        <h2 id="access">Liên kết lớp và tài khoản</h2>
        <p>Chỉ sử dụng liên kết được cấp cho đúng vai trò của mình. Giữ link và dữ liệu lớp trong phạm vi người được phép. Nếu link bị chia sẻ nhầm, báo người quản lý lớp để xử lý quyền truy cập.</p>
        <h2 id="sharing">Chia sẻ và ghi hình</h2>
        <p>Chỉ trình chiếu hoặc phát nội dung mà bạn có quyền sử dụng trong lớp. Giữ an toàn cho trẻ em và tôn trọng quyền riêng tư của người khác. Khi lớp bật ghi, giáo viên cần kiểm tra màn hình và nguồn âm thanh trước khi ghi. Bản xem lại phục vụ việc học trong lớp. Cần có quyền phù hợp trước khi sao chép, chuyển tiếp hoặc công bố bản ghi.</p>
        <p>Giáo viên và người quản lý lớp cần thông báo trực tiếp về việc ghi theo chính sách quyền riêng tư. Tôn trọng yêu cầu dừng ghi và tránh mở dữ liệu của lớp khác, thông báo cá nhân hoặc nội dung ngoài buổi học khi chọn toàn màn hình.</p>
        <h2 id="study">Tài liệu và Tutor</h2>
        <p>Tài liệu được dùng trong phạm vi lớp và theo quyền của bên cấp tài liệu. Tutor hỗ trợ tự học bằng gợi ý và ví dụ. Giáo viên và học sinh nên đối chiếu nội dung và lời giải với tài liệu bài học khi đánh giá kết quả.</p>
        <h2 id="help">Thông tin và hỗ trợ</h2>
        <p>Xem <a href="{brand.PrivacyPath}">Chính sách quyền riêng tư</a> về dữ liệu lớp, quyền xem và thời hạn lưu bản ghi. Liên hệ {Contact(brand)} để yêu cầu xử lý quyền truy cập, dữ liệu hoặc sự cố.</p>

        <section lang="en" class="translation" id="terms-en">
          <h2>Terms of Service</h2>
          <p>{Operator(brand)} provides an online classroom and guided self-study. Contact {Contact(brand)} for support.</p>
          <h3>Classroom links and accounts</h3>
          <p>Use your assigned classroom link and keep that link and classroom data private. Notify the classroom manager if a link was shared in error so they can address access.</p>
          <h3>Sharing and recording</h3>
          <p>Share materials you are entitled to use. Keep the learning environment safe for children and respect other people’s privacy. In a class with recording enabled, the teacher should check the selected screen and audio sources. Playback is for classroom learning. Copying, forwarding or publishing a recording requires appropriate permission.</p>
          <p>Teachers and classroom organizers should provide timely notice of recording, respect requests to stop and avoid exposing other classes’ data, personal notifications or unrelated content during whole-screen capture.</p>
          <h3>Materials and Tutor</h3>
          <p>Use materials within your class according to the applicable rights. Tutor provides study guidance and examples. Check its guidance against the lesson material when assessing learning or marking answers.</p>
          <h3>Privacy and support</h3>
          <p>See the <a href="{brand.PrivacyPath}">Privacy Policy</a> for classroom data, access and recording retention. Contact {Contact(brand)} for access, data requests or technical issues.</p>
        </section>
        </article>
        </div>
        """;
}
