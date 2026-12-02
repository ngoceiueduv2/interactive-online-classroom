# Gói triển khai thử english.mathbook.vn

Gói gồm frontend Vite, API ASP.NET Core, PDF mẫu, cấu hình systemd và đoạn cấu hình Nginx cho HTTPS/WSS. Script triển khai dùng thư mục riêng `/opt/ilw-english` và trả về bản ứng dụng trước khi bản mới không qua kiểm tra. Cấu hình trỏ đến `mathbook_english1`, với mật khẩu điền trực tiếp trên server.

- `pwsh -NoProfile -File deploy/build-release.ps1` đạt. Gói chứa cả frontend và backend.
- `bash -n deploy/english.mathbook.vn/deploy.sh` đạt. Chạy hai lượt `migrate-db` trên MariaDB 11.4.12 thử nghiệm đều đạt. Tạo admin rồi chạy lại với mật khẩu khác vẫn đăng nhập được bằng mật khẩu ban đầu.
- Chạy DLL đã đóng gói ở chế độ Production trên loopback với scheme HTTPS mô phỏng. Readiness, frontend, manifest PDF mẫu và API đăng nhập đều trả HTTP 200.

Chưa chạy cài đặt systemd/Nginx và migration trên host thật. Cần xác nhận host dùng Linux, có ASP.NET Core Runtime 10, cổng 5078 còn trống, domain có TLS và tài khoản DB có quyền chạy migration khi được duyệt. Sau khi triển khai, `curl -fsS https://english.mathbook.vn/health/ready` phải trả HTTP 200. Kiểm thử hai link trên Chrome sẽ xác nhận proxy WebSocket và đường media giữa hai mạng. [Hướng dẫn triển khai](../deploy/english.mathbook.vn/README.md)
