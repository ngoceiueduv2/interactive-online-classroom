# Windows local · Thử lớp 90 phút, HTTPS và khôi phục

Hai phiên Chrome trên cùng máy mở lớp tổng hợp qua HTTPS, chạy SignalR qua WSS, đồng bộ trang PDF và đọc lại tin nhắn sau tải lại. Cookie quản trị có cờ Secure. Kestrel dùng chứng thư tự ký trên loopback và Chrome thử nghiệm được cấu hình chấp nhận chứng thư này.

## Khôi phục bản Release

- `mariadb-dump --single-transaction` sao lưu MariaDB thử nghiệm. Khi khôi phục vào DB riêng, 15 bảng có số dòng khớp với nguồn.
- Lượt đầu chỉ khôi phục DB sang tiến trình có thư mục chạy khác. Danh sách lớp còn nhưng trang quản trị không giải mã được hai link đã cấp. Lượt có thư mục khóa Data Protection đã khôi phục đúng hai link ban đầu, xác nhận bằng SHA-256 của từng link.
- Gói `dotnet publish src/server/ILW.Api/ILW.Api.csproj -c Release --no-restore` chạy trên DB đã khôi phục ở chế độ Production. Lớp đọc lại tài liệu đã gắn và tin nhắn cũ qua WSS. Truy cập lớp qua HTTP trả 400.

## Buổi học và ghi hình liên tục 90 phút

Hai phiên Chrome 158 chạy trên Windows 11, Intel Core i5-12400, Intel UHD 730 và 31,7 GiB RAM. Lớp dùng PDF thử, cảnh chuyển động tổng hợp và hai tín hiệu âm khác nhau. Video được MediaRecorder ghi vào vùng lưu trữ cục bộ của Chrome trong bộ thử.

- Ghi đủ **90 phút**. File **166,8 MB**, **1.280 × 720** và có 5.250 lượt ghi dữ liệu. Đã đóng file, mở và phát lại đầu bản ghi, xác nhận đủ hai tín hiệu âm 370 Hz và 690 Hz.
- Thực hiện **119 lượt chọn trang** và xác nhận **40 nét vẽ** đã lưu trong DB. Tin nhắn thử đến đúng một lần trên máy bên kia trong lúc ghi.
- Hai phía nhận khoảng **270 nghìn gói audio mỗi bên**. Số gói nhận tăng ở mọi khoảng đo. Chrome báo 0 gói audio mất, RTT p95 **1 ms**, jitter p95 **1 ms** và camera nhận 640 × 360 với trung vị **15 fps** trên kết nối loopback.
- Tổng working set của các tiến trình Chrome ở mức trung vị **1.146 MiB**, đỉnh **1.367 MiB** trong lúc ghi. CPU trung vị tương đương **58,7% một lõi logic** và GPU 3D trung vị khoảng **6%**. Số liệu ban đầu khi chờ vào lớp là 651 MiB working set. [Dữ liệu tổng hợp](data/windows-soak-2026-12-03.json)
- Chạy **10 vòng vào/rời lớp** sau buổi thử. Sau mỗi lần rời, cả hai phía trở về **0 WebSocket lớp học, 0 kết nối WebRTC và 0 track thiết bị**. Lệnh cục bộ dùng `node .local/verify-ten-classroom-cycles.cjs`. Log đo và tệp kiểm chứng nằm trong `.local/g1-proof`.

Đợt này kiểm thử trên một máy Windows theo phạm vi đã thống nhất. Môi trường staging và ma trận thiết bị qua hai mạng độc lập vẫn cần cho cổng nghiệm thu phát hành. [Cách giữ khóa khi khôi phục](../docs/deployment.md) · [Hàng đợi](../planning/tasks.json)
