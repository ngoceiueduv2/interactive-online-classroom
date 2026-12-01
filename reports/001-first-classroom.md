# G0–G1 — Bản phòng học 1–1 đầu tiên

Ngày 2026-12-01. Bản triển khai local trên nhánh `feat/ILW-015-screen-sharing-first`. Các task ILW-001, ILW-006, ILW-009, ILW-010 và ILW-015 có mã nguồn để review. [Task queue](../planning/tasks.json) · [ADR-014](../docs/decisions.md)

## Phòng học

- Chủ phòng dùng mã quản trị để tạo workspace và nhận hai link. Giáo viên và học sinh vào bằng link của mình, bật mic hoặc camera và lần lượt chia sẻ. Không cần gán sách.
- Chrome chọn tab, cửa sổ hoặc màn hình. SignalR cấp duy nhất một lượt chia sẻ cho mỗi phiên. Track chia sẻ thay camera của người đang chia sẻ qua WebRTC. Mic là track riêng. Khi dừng, thoát hoặc mất kết nối signaling, lượt chia sẻ được giải phóng.
- MariaDB giữ hồ sơ học sinh, workspace, mã link đã băm và lịch sử tham gia. Một phiên mới tái sử dụng workspace. Phần PDF tương tác, dữ liệu học tập và chat được xếp sau G1.

## Môi trường kiểm thử

- Windows 11, Chrome 158.0.8127.89, .NET SDK 10.0.401 / ASP.NET Core 10.0.12, Node 24.21.0 và MariaDB 11.4.12 thử nghiệm bind loopback. Cấu hình và dữ liệu kiểm thử nằm ngoài Git.
- Backend production chưa được kiểm tra. Không có thông tin phiên bản, proxy, MariaDB, DNS hay coturn của host thực. Mã nguồn hỗ trợ cấp thông tin TURN có thời hạn, nhưng cần xác nhận direct và forced relay trên hai mạng, mic thật, Windows/macOS và chia sẻ cửa sổ/toàn màn hình trước khi phát hành Internet.
- [Cách chạy và lệnh kiểm thử](../README.md#chạy-bản-đầu-trên-máy-local). Native capture dùng tab tổng hợp và cờ tự chọn tab của Chrome. Bài kiểm thử packet dùng mic giả lập, WebRTC thật với hai context.

## Kết quả

- `npm test -- --reporter=line`, với `ILW_CHROME_CHANNEL=chrome` và `ILW_NATIVE_CAPTURE=1` — 4 bài qua trong 8,0 giây. Hai vai trò truyền hình lần lượt. Trình xem xác nhận pixel nhận được và gói RTP âm thanh vẫn tăng khi chia sẻ. Máy chủ từ chối ghế trùng. Yêu cầu đồng thời chỉ cấp một lượt. Hủy chọn và ngắt WebSocket đưa lượt chia sẻ về trạng thái sẵn sàng. Cuộc gọi WebRTC còn khỏe tiếp tục trên cùng peer connection khi WebSocket kết nối lại.
- `dotnet restore src/server/ILW.Api/ILW.Api.csproj --locked-mode`, `dotnet build`, `dotnet publish -c Release` và `npm run lint`, `npm run format:check`, `npm run build` — exit 0. Publish chứa HTML, CSS và JavaScript. Hai endpoint health trả 200. Kiểm tra MariaDB sau các lượt chạy tích lũy ghi nhận 11 workspace thử nghiệm, 8 phiên đã bắt đầu và kết thúc, 2 lần nối lại ghế.
- `python scripts/check_project.py` — 15 task, đồ thị không vòng lặp, ba schema và các mẫu hợp lệ. Workflow GitHub Actions đã được thêm để lặp lại build và E2E cùng MariaDB. CI từ xa và triển khai vẫn chờ.
- Chưa có số đo CPU/GPU, độ rõ giọng người, giới hạn đường truyền hoặc kích thước chữ khi chia sẻ qua WAN. Các task giữ trạng thái đang triển khai cho đến khi có bằng chứng và merge.

## Cập nhật giao diện và thiết bị — ILW-009

- Bỏ hàng tiêu đề của phòng. Trạng thái kết nối và nút VI/EN nằm trong cột người tham gia. Ở 1280×720, khung chia sẻ cao 712 px và thanh nổi cao khoảng 51 px. Menu ngôn ngữ nằm trong cửa sổ 590×650.
- Menu cạnh từng nút hiện nguồn được chọn và có cách xin quyền xem danh sách khi Chrome chưa hiện tên. Mức âm thanh bốn nấc ở mỗi người và trong menu mic được tính từ luồng đang sử dụng. VI/EN đổi điều khiển, trạng thái và thông báo ngay trong phòng, sau đó giữ lựa chọn khi tải lại.
- `npm test -- --reporter=line` với `ILW_CHROME_CHANNEL=chrome` và `ILW_NATIVE_CAPTURE=1` — 7 bài qua trong 12,9 giây. Kiểm thử tín hiệu nhỏ/lớn và tắt mic trên hai đầu WebRTC, vị trí thanh nổi, đổi ngôn ngữ và làm mới màn hình vào lớp. Kịch bản đổi thiết bị chạy thêm ba lượt, đều qua.
- Build, typecheck, lint, kiểm tra format và hợp đồng đều qua. Thiết bị dùng nhãn giả lập và track của Chrome. Chưa kiểm chứng các tổ hợp mic/camera vật lý. Ghi hình vẫn ở ILW-011.
