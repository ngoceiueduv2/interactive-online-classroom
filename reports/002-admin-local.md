# ILW-016 — Quản trị lớp 1–1 và dữ liệu thử nghiệm

Ngày 2026-12-01. [Task queue](../planning/tasks.json) · [Migration tài khoản](../deploy/migrations/002_accounts.sql)

- `/admin` đăng nhập bằng tên và mật khẩu của admin. Admin thêm hồ sơ giáo viên/học sinh, chọn cặp để tạo lớp, và mở **Danh sách lớp** để lấy lại hai link.
- Chỉ admin có mật khẩu được băm. Giáo viên và học sinh vào lớp theo link. Dev seed khởi tạo admin từ cấu hình riêng và hai hồ sơ mẫu mỗi vai trò. Chạy lại giữ nguyên các ID và mật khẩu đã có.
- Link mới có bản mã hóa để admin đọc lại. Link cũ vẫn xác thực bằng mã băm từ bản trước. Danh sách hiển thị lớp cũ nhưng không thể sao chép lại link từ mã băm.

## Kiểm chứng

- MariaDB 11.4.12 local với một database rỗng. Khởi chạy tạo đúng năm hồ sơ mẫu. Lần khởi động thứ hai giữ nguyên toàn bộ ID và hash. API danh sách lớp trả 401 khi chưa có cookie.
- `npm test -- --reporter=line` với `ILW_CHROME_CHANNEL=chrome` và `ILW_NATIVE_CAPTURE=1` — 5 bài qua trong 9,1 giây. Bao gồm đăng nhập admin, thêm hai vai trò, tải lại bảng link và luồng WebRTC đã có.
- Đã xác nhận URL lớp mới giữ nguyên qua lần khởi động lại trên MariaDB. Hai link của một lớp tạo trước migration vẫn kết nối được từ hai cửa sổ Chrome.
- Build TypeScript/Vite và ASP.NET Core, lint, kiểm tra format và kiểm tra backlog/schema đều qua trên Windows.
- Production chưa được truy cập. Tài khoản mẫu lấy từ User Secrets trên máy local. [Cấu hình và cách chạy](../README.md#chạy-bản-đầu-trên-máy-local)
