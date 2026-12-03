# Interactive Online Classroom — Interactive Learning Workspace (ILW)

Phòng học trực tuyến 1–1 xoay quanh PDF tương tác. Giáo viên và học sinh cùng đọc tài liệu, viết tay, trả lời câu hỏi, trao đổi và tiếp tục bài học qua nhiều buổi; âm thanh và camera truyền P2P khi có thể. Bản ghi buổi học chỉ lưu trên thiết bị người dùng.

**Tình trạng** — Bản thử nghiệm local có lớp 1–1, chia sẻ màn hình, ghi hình, báo cáo tháng và bộ công cụ cộng tác PDF. Các bước xác nhận trước khi phát hành được theo dõi trong báo cáo kiểm thử.

## Dành cho chủ dự án

- [Tổng quan sản phẩm và tiêu chí nghiệm thu](docs/product.md)
- [Báo cáo khởi tạo (tiếng Việt)](reports/000-bootstrap.md)
- [Báo cáo bản phòng học đầu tiên](reports/001-first-classroom.md)
- [Báo cáo trang quản trị và seed local](reports/002-admin-local.md)
- [Báo cáo chat và độ trễ chia sẻ](reports/003-chat-and-share-latency.md)
- [Báo cáo nút ghi hình cá nhân](reports/016-recording-control.md)
- [Báo cáo quản trị lớp và xuất dữ liệu](reports/006-admin-links-and-monthly-report.md)
- [Báo cáo đồng bộ PDF và lưu lại bài đang sửa](reports/012-live-learning.md)
- [Báo cáo chat gắn trang, ghi chú và nhận xét](reports/013-learning-conversation.md)
- [Bản thử KET Student Book và chấm bài](docs/ket-pilot.md)
- [Chuẩn hóa gói sách, metadata và phiếu chấm](docs/book-package-workflow.md)
- [Quy tắc bố trí bài tương tác](docs/book-authoring-rules.md)
- [Theo dõi chuyển đổi toàn bộ KET](docs/ket-production-plan.md)
- [Kết quả kiểm thử trước phát hành](reports/014-release-checks.md)
- [Roadmap và các mốc bàn giao](docs/implementation-plan.md)
- [Báo cáo tiến độ](reports/README.md)

## Dành cho coding agents

1. Read [AGENTS.md](AGENTS.md) before editing.
2. Read [architecture](docs/architecture.md), [learning UX](docs/learning-ux.md), [document contract](docs/document-contract.md), [state/data](docs/state-and-data.md), [protocol](docs/realtime-protocol.md), [media & recording](docs/media-recording.md), [deployment](docs/deployment.md), [testing](docs/quality-and-testing.md), [decisions](docs/decisions.md).
3. Pick the first unblocked task in [planning/tasks.json](planning/tasks.json); dependencies must be completed and evidenced first.
4. Work in a small PR, execute tests, and record verified evidence. Never claim implementation or a benchmark that was not run.

## Current decisions

- ASP.NET Core + SignalR, existing MariaDB, same-origin HTTPS; no separate Node backend, Redis, SFU, or third-party cloud recording.
- React/TypeScript/Vite; native WebRTC, PDF.js, HTML controls, Konva; optional perfect-freehand and RNNoise after measured need.
- A room and its links can be used without a book. Chat is available in G1. G2 adds a pinned lesson version, answers and annotations. G3 adds live PDF collaboration and anchored chat links.
- Two people only. Chrome desktop on Windows/macOS. Audio prioritized and 240p/360p camera. G1 prioritizes local 15 FPS video recording.
- Either role can share an entire screen chosen in Chrome. One source at a time; the sharer's video track changes and the microphone stays separate.
- Either role can independently record a chosen screen with their microphone and system audio when available. Without system audio, the mix includes the remote voice and lesson audio. MediaRecorder writes to a local file.
- No system audio in screen sharing, virtual backgrounds, meetings with >2 participants, complex accounts/permissions, AI or LMS.

## Chạy bản đầu trên máy local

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

Để thử tài liệu, vào **Quản lý link → Tài liệu của lớp**, chọn **Tài liệu tương tác mẫu** và bấm **Gắn tài liệu**. Sau đó mở hai link. Mẫu có một trang PDF, một ảnh PNG và một trang SVG. Học sinh mặc định theo trang, độ thu phóng và vị trí cuộn của giáo viên. Hai bên dùng **Bút** và **Ghi chú và nhận xét** ngay trên trang đang mở. [Thư mục mẫu](contracts/examples/lesson-surfaces/v1/manifest.json) · [Schema manifest](contracts/schemas/lesson-manifest.schema.json) · [Schema tương tác từng trang](contracts/schemas/page-metadata.schema.json)

## Kiểm thử bản đầu

Chạy ứng dụng với seed trên database thử nghiệm. Đặt cùng thông tin đăng nhập admin cho `ILW_TEST_ADMIN_USERNAME` và `ILW_TEST_ADMIN_PASSWORD` trong shell kiểm thử. Mặc định Playwright dùng Chromium tải bằng lệnh `npx playwright install chromium` tại `src/client`. Đặt `ILW_CHROME_CHANNEL=chrome` để dùng Chrome cài sẵn, `ILW_NATIVE_CAPTURE=1` để kiểm tra ứng dụng từ chối tab do Chrome chọn và `ILW_TEST_URL` nếu dùng cổng khác.

```powershell
npm.cmd --prefix src/client run typecheck
npm.cmd --prefix src/client run lint
npm.cmd --prefix src/client run format:check
npm.cmd --prefix src/client test
dotnet build src/server/ILW.Api/ILW.Api.csproj --no-restore
```

Thiết lập HTTPS, MariaDB và STUN/TURN cho môi trường ngoài local theo [tài liệu deployment](docs/deployment.md).

## Bootstrap checks

```sh
python3 -m pip install -r scripts/requirements.txt
python3 scripts/check_project.py
```

The checks validate the dependency graph, example JSON contracts, single-page PDFs, image assets and cross-references. Run `python3 scripts/generate_lesson_fixture.py --check` to verify the reproducible PDF fixtures. The app serves the mixed-format example at `/lessons/lesson-surfaces/v1/manifest.json`. Keep course source files, real student data, recordings and database dumps outside the repository.
