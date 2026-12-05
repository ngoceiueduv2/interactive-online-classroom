# Interactive Online Classroom — Interactive Learning Workspace (ILW)

Phòng học trực tuyến 1–1 xoay quanh PDF tương tác. Giáo viên và học sinh cùng đọc tài liệu, viết tay, trả lời câu hỏi, trao đổi và tiếp tục bài học qua nhiều buổi. Âm thanh và camera truyền P2P khi có thể. Lớp bật ghi có thể lưu bản ghi vào Google Drive riêng của đơn vị vận hành.

## Bắt đầu

- [Danh mục tài liệu](docs/README.md)
- [Cài đặt trên Windows IIS hoặc Plesk](deploy/english.mathbook.vn/README.md)
- [Dùng và triển khai KET trọn sách](docs/ket-pilot.md)
- [Tiến độ và bằng chứng kiểm thử](reports/README.md)
- [Quy trình làm việc trong repo](AGENTS.md)

Backend ASP.NET Core phục vụ frontend Vite trên cùng website. MariaDB lưu lớp, chat và bài làm. WebRTC truyền âm thanh và hình giữa hai người. Trình duyệt duy trì bản ghi tạm để phục hồi tải lên. Cấu hình dự phòng cho phép xuất bản ghi cục bộ.

## Chạy trên máy local

Cần .NET SDK 10.0.401, Node 24.21.0 với npm 11.19.0, Chrome desktop và một database MariaDB local dành riêng cho thử nghiệm.

```powershell
npm.cmd --prefix src/client ci
npm.cmd --prefix src/client run build
dotnet restore src/server/ILW.Api/ILW.Api.csproj --locked-mode
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ConnectionStrings__LearningDb = '<connection string của MariaDB local>'
$env:Database__Initialize = 'true'
dotnet run --no-launch-profile --project src/server/ILW.Api/ILW.Api.csproj --urls http://localhost:5078
```

Trước lần khởi chạy đầu tiên trên database thử nghiệm, đặt `Seed:Enabled=true`, `Seed:AdminUsername` và `Seed:AdminPassword` trong .NET User Secrets của dự án API. Cấu hình cùng tên qua biến môi trường dùng dấu gạch dưới đôi, ví dụ `Seed__AdminUsername`. Mặc định tạo hai hồ sơ giáo viên và hai hồ sơ học sinh. `Seed:TeacherCount` và `Seed:StudentCount` điều chỉnh số lượng. Khởi động lại giữ nguyên hồ sơ và mật khẩu đã có.

Mở `http://localhost:5078/admin` bằng Chrome và đăng nhập. Chọn **Tạo lớp**, sau đó mở **Quản lý link** để sao chép hai link đúng vai trò hoặc tạm khóa lớp. Mục **Lịch sử** hiển thị buổi học và chat. Mục **Báo cáo** xuất CSV theo tháng. Trong phòng, mỗi bên có thể chia sẻ lần lượt và yêu cầu ghi hình cục bộ. `/health/live` kiểm tra tiến trình, `/health/ready` kiểm tra kết nối và migration phòng học.

Để thử tài liệu, vào **Quản lý link → Tài liệu của lớp**, chọn **Tài liệu tương tác mẫu** và bấm **Gắn tài liệu**. Sau đó mở hai link. Mẫu có một trang PDF, một ảnh PNG và một trang SVG. Học sinh có thể tự đổi trang, phóng to hoặc cuộn. Khi giáo viên đổi tài liệu, chuyển trang, thay đổi mức phóng to hoặc cuộn, màn hình tài liệu của học sinh tự đồng bộ theo. Hai bên dùng **Bút** và **Ghi chú và nhận xét** ngay trên trang đang mở. [Thư mục mẫu](contracts/examples/lesson-surfaces/v1/manifest.json) · [Schema manifest](contracts/schemas/lesson-manifest.schema.json) · [Schema tương tác từng trang](contracts/schemas/page-metadata.schema.json)

## Kiểm thử

Chạy ứng dụng với seed trên database thử nghiệm. Đặt cùng thông tin đăng nhập admin cho `ILW_TEST_ADMIN_USERNAME` và `ILW_TEST_ADMIN_PASSWORD` trong shell kiểm thử. Mặc định Playwright dùng Chromium tải bằng lệnh `npx playwright install chromium` tại `src/client`. Đặt `ILW_CHROME_CHANNEL=chrome` để dùng Chrome cài sẵn, `ILW_NATIVE_CAPTURE=1` để kiểm tra ứng dụng từ chối tab do Chrome chọn và `ILW_TEST_URL` nếu dùng cổng khác.

```powershell
npm.cmd --prefix src/client run typecheck
npm.cmd --prefix src/client run lint
npm.cmd --prefix src/client run format:check
npm.cmd --prefix src/client test
dotnet build src/server/ILW.Api/ILW.Api.csproj --no-restore
```

Thiết lập HTTPS, MariaDB và STUN/TURN cho môi trường ngoài local theo [tài liệu deployment](docs/deployment.md).

## Kiểm tra cấu trúc dự án

```sh
python3 -m pip install -r scripts/requirements.txt
python3 scripts/check_project.py
```

Các lệnh kiểm tra đồ thị task, hợp đồng JSON, asset mẫu và liên kết nội bộ. Dùng `python3 scripts/generate_lesson_fixture.py --check` để đối chiếu PDF mẫu. Giữ sách gốc, dữ liệu học sinh, bản ghi và bản sao DB ngoài Git.
