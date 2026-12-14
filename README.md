# Interactive Online Classroom — Interactive Learning Workspace (ILW)

Phòng học trực tuyến 1–1 xoay quanh sách/PDF tương tác. Giáo viên và học sinh cùng đọc tài liệu, nghe từng câu, tra từ tự học, viết tay, trả lời bài tập, trao đổi và tiếp tục bài học qua nhiều buổi. Âm thanh và camera truyền P2P khi có thể. Lớp bật ghi có thể lưu bản ghi trực tiếp vào Google Drive riêng của đơn vị vận hành.

## Bắt đầu

- [Danh mục tài liệu](docs/README.md)
- [Danh mục 2 bộ sách hiện hành (Reading Explorer 1 & KET)](docs/authoring/books-catalog.md)
- [Cài đặt trên Windows IIS hoặc Plesk](deploy/english.mathbook.vn/README.md)
- [Quy trình làm việc trong repo](AGENTS.md)

Backend ASP.NET Core 10 phục vụ frontend Vite trên cùng website. MariaDB lưu lớp, chat và bài làm. WebRTC truyền âm thanh và hình giữa hai người. Trình duyệt duy trì bản ghi tạm OPFS để phục hồi tải lên Drive, đồng thời hỗ trợ xuất cục bộ qua cấu hình dự phòng.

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

Trước lần khởi chạy đầu tiên trên database thử nghiệm, đặt `Seed:Enabled=true`, `Seed:AdminUsername` và `Seed:AdminPassword` trong .NET User Secrets của dự án API (hoặc biến môi trường dùng dấu gạch dưới đôi, ví dụ `Seed__AdminUsername`). Mặc định tạo hai hồ sơ giáo viên và hai hồ sơ học sinh (`Seed:TeacherCount`, `Seed:StudentCount`).

Mở `http://localhost:5078/admin` bằng Chrome và đăng nhập. Chọn **Tạo lớp**, sau đó mở **Quản lý link** để sao chép hai link đúng vai trò hoặc tạm khóa lớp. Mục **Lịch sử** hiển thị buổi học và chat. Mục **Báo cáo** xuất CSV theo tháng. `/health/live` kiểm tra tiến trình, `/health/ready` kiểm tra kết nối và migration phòng học.

Để thử tài liệu mẫu, vào **Quản lý link → Tài liệu của lớp**, chọn **Tài liệu tương tác mẫu** và bấm **Gắn tài liệu**. [Thư mục mẫu](contracts/examples/lesson-surfaces/v1/manifest.json) · [Schema manifest](contracts/schemas/lesson-manifest.schema.json) · [Schema tương tác từng trang](contracts/schemas/page-metadata.schema.json)

## Kiểm thử

Chạy ứng dụng với seed trên database thử nghiệm và đặt `ILW_TEST_ADMIN_USERNAME`, `ILW_TEST_ADMIN_PASSWORD` tương ứng trong shell kiểm thử. Mặc định Playwright dùng Chromium tải qua `npx playwright install chromium` tại `src/client`. Đặt `ILW_CHROME_CHANNEL=chrome` để dùng Chrome cài sẵn, `ILW_NATIVE_CAPTURE=1` để kiểm tra từ chối tab do Chrome chọn và `ILW_TEST_URL` nếu dùng cổng khác.

```powershell
npm.cmd --prefix src/client run typecheck
npm.cmd --prefix src/client run lint
npm.cmd --prefix src/client run format:check
npm.cmd --prefix src/client test
dotnet build src/server/ILW.Api/ILW.Api.csproj --no-restore
```

Thiết lập HTTPS, MariaDB và STUN/TURN cho môi trường ngoài local theo [tài liệu deployment](docs/operations/deployment.md).

## Kiểm tra hợp đồng & cấu trúc dự án

```sh
python3 -m pip install -r scripts/requirements.txt
python3 scripts/check_project.py
python3 scripts/generate_lesson_fixture.py --check
python3 -m unittest discover -s scripts -p test_lesson_pilot.py
```

Các lệnh kiểm tra hợp đồng JSON Schema, gói bài học mẫu, PDF fixture và liên kết nội bộ trong tài liệu. Giữ sách thật, dữ liệu học sinh, bản ghi và bản sao DB ngoài Git (trong `.local/`).
