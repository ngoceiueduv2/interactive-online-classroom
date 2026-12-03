# Windows local · HTTPS, WSS và khôi phục lớp thử

Hai phiên Chrome trên cùng máy mở lớp tổng hợp qua HTTPS, chạy SignalR qua WSS, đồng bộ trang PDF và đọc lại tin nhắn sau tải lại. Cookie quản trị có cờ Secure. Kestrel dùng chứng thư tự ký trên loopback và Chrome thử nghiệm được cấu hình chấp nhận chứng thư này.

## Khôi phục bản Release

- `mariadb-dump --single-transaction` sao lưu MariaDB thử nghiệm. Khi khôi phục vào DB riêng, 15 bảng có số dòng khớp với nguồn.
- Lượt đầu chỉ khôi phục DB sang tiến trình có thư mục chạy khác. Danh sách lớp còn nhưng trang quản trị không giải mã được hai link đã cấp. Lượt có thư mục khóa Data Protection đã khôi phục đúng hai link ban đầu, xác nhận bằng SHA-256 của từng link.
- Gói `dotnet publish src/server/ILW.Api/ILW.Api.csproj -c Release --no-restore` chạy trên DB đã khôi phục ở chế độ Production. Lớp đọc lại tài liệu đã gắn và tin nhắn cũ qua WSS. Truy cập lớp qua HTTP trả 400.

Đợt này kiểm thử trên một máy Windows theo phạm vi đã thống nhất. Môi trường staging và ma trận thiết bị qua hai mạng độc lập vẫn cần cho cổng nghiệm thu phát hành. [Cách giữ khóa khi khôi phục](../docs/deployment.md) · [Hàng đợi](../planning/tasks.json)
