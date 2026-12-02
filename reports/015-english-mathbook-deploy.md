# Gói triển khai thử english.mathbook.vn trên Windows Server

Gói ZIP chứa frontend Vite, API ASP.NET Core .NET 10 và PDF mẫu. Dùng IIS in-process. Script giữ cấu hình DB trong tệp riêng trên server, tạo bản ứng dụng mới theo từng lần phát hành và quay lại đường dẫn IIS cũ nếu kiểm tra HTTPS lỗi.

- `pwsh -NoProfile -File deploy/build-release.ps1` đạt. Giải nén ZIP và chạy `Deploy-Iis.ps1 -Action Prepare` trên Windows. Xác nhận `web.config` dùng ANCM in-process và bảo toàn các ký tự đặc biệt khi ghi cấu hình.
- `Deploy-Iis.ps1 -Action Migrate` đạt trên MariaDB 11.4.12 thử nghiệm. Chạy DLL đã chuẩn bị ở chế độ Production trên Windows với scheme HTTPS mô phỏng. Readiness, admin, PDF mẫu và mã bản phát hành trả HTTP 200. File Data Protection được lưu ngoài thư mục phát hành và mã hóa bằng DPAPI.
- Chưa chạy thao tác cài IIS, đổi đường dẫn và rollback trên server thật. Khi triển khai, HTTPS phải trả 200 cho `/health/ready`; thử hai link trong Chrome để kiểm tra WebSocket và chia sẻ màn hình. [Hướng dẫn triển khai](../deploy/english.mathbook.vn/README.md)
