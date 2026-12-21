# Triển khai thử english.mathbook.vn trên Windows Server

Gói IIS gồm frontend Vite, API ASP.NET Core .NET 10 và PDF mẫu. Phía server cần Windows Server x64, IIS có WebSocket Protocol, ASP.NET Core 10 Hosting Bundle và PowerShell 7.4+. IIS cần một website riêng, HTTPS binding với chứng chỉ hợp lệ cho `english.mathbook.vn`, và một app pool riêng dùng ApplicationPoolIdentity, x64 và **No Managed Code**. Script dùng chính website và binding đó.

## Build và cấu hình

Đặt `settings.local.json` tại `.local/english.mathbook.vn/` hoặc truyền `-SettingsPath` trỏ đến file cấu hình muốn dùng. Mẫu dùng database `mathbook65f3__english1`, user `mathbook_english1` và địa chỉ mặc định `127.0.0.1:3306`. Nếu MariaDB ở máy khác, sửa host và port trước khi build. Điền STUN/TURN nếu môi trường có phục vụ các dịch vụ này.

```powershell
pwsh -NoProfile -File deploy/build-release.ps1
```

Để chuyển gói thử nghiệm sang máy khác, dùng `pwsh -NoProfile -File deploy/build-release.ps1 -IgnoreLocalSettings`. Gói nhận cấu hình riêng từ máy chủ đích. Giữ file cấu hình thật ở ngoài thư mục phát hành và lưu trữ gói đã tạo riêng với thông tin xác thực.

Script xuất cả thư mục và ZIP dưới `.local/releases`. Thư mục `app` là một website IIS. ASP.NET Core phục vụ frontend từ `wwwroot` và API trên cùng domain. Khi build có cấu hình cục bộ, connection string nằm trong `app/appsettings.Production.json`, còn `settings.local.json` ở gốc gói dành cho các lệnh IIS và migration. File `app/database-update.sql` được ghép theo thứ tự từ các migration, chỉ tạo bảng/cột/index còn thiếu và backfill dữ liệu schema; có thể chạy lại mà không xóa dữ liệu hiện có.

Với website mới dùng `*-site.zip`. Sau khi giải nén, `web.config`, `ILW.Api.dll` và `wwwroot` phải nằm ngay trong document root. Với website Plesk đang chạy, sao lưu cấu hình rồi dùng `*-update.zip` để cập nhật lớp ứng dụng. Gói này giữ các file `appsettings*.json`, `web.config` và `App_Data` của máy chủ bằng cách loại chúng khỏi ZIP. Gói `*-iis.zip` chứa script triển khai và có thư mục `app` bên trong.

Đợt thử nghiệm trên website Plesk hiện hữu có thể đóng một ZIP riêng bằng `-ServerTestConfigPath <đường-dẫn-appsettings.Production.json>`. Gói `*-plesk-test.zip` nằm cạnh cấu hình đầu vào và chứa ứng dụng cùng cấu hình thử nghiệm. Giải nén vào thư mục đang chứa `ILW.Api.dll`. Gói dựa trên IIS/.NET đã có trên host và kết nối đúng MariaDB hiện tại. Biến môi trường site, nếu có, được ASP.NET Core ưu tiên hơn file JSON. Gói này chứa thông tin kết nối thật và dùng riêng cho lượt thử nghiệm. Kiểm tra `/health/ready` sau khi giải nén để xác nhận DB và schema.

Thêm `-ServerTestContentPath <thư-mục-nội-dung>` để tạo `*-plesk-full-test.zip`. Thư mục đầu vào có `lesson-content` cho các phiên bản sách đã chọn và `private-rubrics` cho đáp án và Tutor. ZIP đầy đủ có `web.config`, tài liệu và cấu hình thử cùng cấp với `ILW.Api.dll`. Sao lưu `web.config` và các tệp cấu hình trước khi ghi đè trên Plesk. Giải nén vào document root, giữ các thư mục nội dung và `App_Data` đã có để các lớp cũ còn truy cập đúng phiên bản.

Trong cấu hình riêng của gói thử, `HostTest.CreateAdmin=true` dùng `HostTest.AdminUsername` và `HostTest.AdminPassword` để tạo một tài khoản admin còn thiếu khi khởi động. Mật khẩu của tài khoản cùng tên đã có được giữ nguyên. Gói cần MariaDB đã có schema hiện hành. Để liệt kê tên admin trong DB mà website đang dùng, chạy `dotnet ILW.Api.dll list-admins` tại host hoặc chạy `SELECT username FROM accounts WHERE role = 'admin' ORDER BY username;` trên đúng database trong phpMyAdmin. Cả hai chỉ đọc tên đăng nhập. Tắt `HostTest.CreateAdmin` và gỡ phần cấu hình admin thử khi chuyển gói sang production.

ZIP phát hành chứa tài liệu mẫu tổng hợp. Hai gói sách thương mại và phiếu chấm riêng được kiểm thử bằng thư mục dữ liệu local. Website cần có bản sách hợp lệ ở thư mục nội dung hiện hành để danh sách gắn sách hiện đúng. Trước khi đưa sách thương mại lên host Internet, xác nhận quyền sử dụng và quyền truy cập theo lớp, vì các URL tệp bài học hiện cho phép đọc trực tiếp.

Trên shared host, ứng dụng tìm thư mục `App_Data/ilw-keys` cạnh `ILW.Api.dll` khi chưa cấu hình đường dẫn khác. Giữ thư mục này qua các lần upload, cấp quyền ghi cho tài khoản chạy website và giữ kiểm soát truy cập HTTP mặc định của IIS đối với `App_Data`. Sau lần đăng nhập đầu, thư mục có tệp `key-*.xml`. Đường dẫn `DataProtection__KeysPath` đã được đặt trên máy chủ được ưu tiên.

Cookie quản trị hết hạn sau 365 ngày không sử dụng chức năng quản trị. Thư mục khóa giữ cookie qua lần IIS khởi động lại. Link tạo từ bản này lưu nguyên token vào MariaDB và đọc được sau khi đổi bộ khóa. Với các lớp thử đã lưu bằng định dạng mã hóa cũ, tạo lớp thử mới để nhận link theo định dạng hiện tại. Có thể giữ nguyên schema và dữ liệu trong DB.

Upload ZIP, giải nén rồi mở PowerShell 7 với quyền quản trị tại thư mục gói. Script IIS dùng `settings.local.json` đi kèm. Với gói build từ máy chưa có cấu hình cục bộ, dùng `-SettingsPath` hoặc đặt file tại `$env:ProgramData\ILW-English\settings.local.json`. Chuẩn bị lần đầu bằng một thư mục IIS hợp lệ để script có đường dẫn quay lại nếu bản mới lỗi.

## Triển khai

Trước khi bật ghi Drive cho lớp, công bố và kiểm tra trang chủ `/`, chính sách `/privacy` và điều khoản `/terms` trên domain đã xác minh. Khối `Brand` trong cấu hình máy chủ điều khiển tên, đơn vị vận hành, origin hiển thị và email hỗ trợ. Trường `Recording.PublicOrigin` vẫn là origin HTTPS được kiểm tra khi cấp URL tải. [Quy trình Google OAuth Production](https://github.com/ngoceiueduv2/interactive-online-classroom/blob/main/docs/operations/google-oauth-production.md)

Ghi lên Drive cần OAuth Desktop và một thư mục riêng của tài khoản lưu trữ. Dùng `python scripts/setup_google_drive_oauth.py <desktop-client.json> <private-output.json>` trên máy có trình duyệt. Công cụ chỉ xin quyền `drive.file`. Đặt các khóa `Recording__GoogleDrive__ClientId`, `Recording__GoogleDrive__ClientSecret`, `Recording__GoogleDrive__RefreshToken` và `Recording__GoogleDrive__RootFolderId` vào cấu hình bí mật trên máy chủ. Đặt `Recording__PublicOrigin` đúng origin HTTPS và giữ khóa Data Protection qua các lần khởi động lại. Cấu hình Drive được đưa vào máy chủ qua môi trường hoặc cấu hình riêng của ASP.NET Core. Mẫu JSON mô tả các trường cần đặt.

Sau khi nghiệm thu Drive trên staging, quản trị viên bật ghi cho từng lớp đủ điều kiện từ mục **Quản lý link**. Khi thiếu cấu hình Drive, lớp vẫn học bình thường. Có thể bật cấu hình khẩn cấp `Recording__LegacyLocalFileSaveEnabled=true` để xuất WebM như trước. [Đặc tả ghi hình Drive](https://github.com/ngoceiueduv2/interactive-online-classroom/blob/main/docs/specs/drive-recording.md)

### Nghiệm thu trên IIS hoặc Plesk

1. Chuẩn bị hostname HTTPS và DB riêng cho lớp thử nghiệm. Giữ cấu hình kết nối và OAuth trong máy đích, với thư mục Drive dành riêng cho dữ liệu thử. Dùng mục `Recording.GoogleDrive` trong mẫu và đặt `Recording.PublicOrigin` đúng origin của hostname thử.
2. Với IIS có quyền quản trị, giải nén gói `*-iis.zip`. Đặt `settings.local.json` ngoài gói và truyền `-SettingsPath`. Chọn `-Action Prepare` để tạo thư mục ứng dụng đã cấu hình. Khi được phép chuyển website sang bản mới, `-Action Deploy -SiteName <tên-site> -PublicOrigin <origin-https>` kiểm tra HTTPS và quay về thư mục trước nếu kiểm tra không đạt.
3. Với Plesk shared hosting, dùng `*-site.zip` (hoặc gói trọn bộ `*-full.zip`), cấu hình `appsettings.Production.json` trên máy chủ và chạy SQL khởi tạo từ `deploy/migrations/001_initial_schema.sql` (kèm tài khoản quản trị). Giữ đường dẫn `App_Data/ilw-keys` qua các bản cập nhật. Khi khởi động, ứng dụng tự kiểm tra sẵn sàng schema (`Database__AutoMigrate=true` mặc định) và `/health/ready` trả 200 khi DB sẵn sàng. Lệnh `Deploy-Iis.ps1 -Action Deploy` cũng tự chạy `migrate-db` trước khi chuyển đường dẫn IIS. `/health/ready` trả 503 nếu kết nối DB lỗi hoặc thiếu schema.
4. Xác nhận `/health/live` và `/health/ready` trả 200 trên HTTPS. Bật Drive cho một lớp tổng hợp rồi thử hai ghế, lần tải trực tiếp, rời sớm, tải tiếp sau F5, phát lại có Range và thu hồi quyền xem. Đo một ca Chrome với màn hình và mic thật trước khi dùng với lớp có dữ liệu học sinh.

Sao lưu DB trước nếu đã có dữ liệu. Sau khi duyệt thay đổi schema, chạy migration và tạo admin. Nhập mật khẩu admin riêng khi được hỏi. Chạy lại bước tạo admin sẽ giữ mật khẩu đã có.

```powershell
.\Deploy-Iis.ps1 -Action Migrate
.\Deploy-Iis.ps1 -Action CreateAdmin -AdminUsername minhngoc
.\Deploy-Iis.ps1 -Action Deploy
```

Nếu tên site trong IIS khác tên domain, dùng `-SiteName 'Tên site trong IIS'`. Kiểm tra luôn dùng HTTPS hostname `english.mathbook.vn`. Nếu binding HTTPS dùng IP cụ thể, truyền `-ProbeAddress 'IP cục bộ của binding'` cho lệnh Deploy.

Script tạo một thư mục riêng cho từng bản, điền cấu hình vào `web.config`, cấp quyền cho app pool và đổi đường dẫn site. Script kiểm tra đúng phiên bản, readiness và trang admin qua HTTPS. Nếu lỗi, script quay lại đường dẫn IIS trước đó. Khôi phục DB dùng bản sao lưu riêng. Giữ thư mục `keys` dưới `$root` để duy trì đăng nhập quản trị qua các lần cập nhật. Link vào lớp được lưu trong DB.

Sau khi chạy, mở [trang quản trị](https://english.mathbook.vn/admin), đăng nhập và thử hai link trong Chrome để xác nhận WebSocket và chia sẻ màn hình. Lệnh `-Action Prepare` tạo thư mục triển khai để kiểm tra cấu hình trước, chưa đổi site IIS.

## Kiểm tra khi IIS trả 503

- Nếu cả `/health/live` và trang chính đều trả 503, kiểm tra trạng thái application pool, đường dẫn website và mã `sc-status` / `sc-substatus` trong log IIS. Xem thêm Application log trong Event Viewer.
- Nếu `/health/live` trả 200 và `/health/ready` trả 503 sau khi cập nhật, kiểm tra máy chủ còn nhận `ConnectionStrings__LearningDb` hoặc `ConnectionStrings:LearningDb` từ cấu hình cũ. Xác nhận đúng database chứa lớp trước khi chạy migration còn thiếu. Trang quản trị có thể mở trong lúc truy vấn danh sách lớp đang lỗi. [Hướng dẫn triển khai và khôi phục](https://github.com/ngoceiueduv2/interactive-online-classroom/blob/main/docs/operations/deployment.md)
- Nếu thao tác trong trang quản trị lỗi, mở **DevTools → Network**, chọn yêu cầu lỗi và xem mã HTTP. Đổi trạng thái link dùng `POST /api/v1/workspaces/{id}/links`. Với bản cũ gửi PATCH, mã IIS `404.6` trong access log cho biết host đã chặn phương thức đó. [Bộ lọc phương thức HTTP của IIS](https://learn.microsoft.com/en-us/iis/configuration/system.webserver/security/requestfiltering/verbs/)
- Có thể build với `-EnableStartupLog` để bật log khởi động ANCM. Cấp quyền ghi cho worker process tại thư mục `logs` của site khi dùng chế độ này. Tắt log khởi động sau khi lấy được lỗi.

[Hosting ASP.NET Core trên IIS](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/iis/?view=aspnetcore-10.0) · [WebSocket Protocol trong IIS](https://learn.microsoft.com/en-us/iis/configuration/system.webserver/websocket)
