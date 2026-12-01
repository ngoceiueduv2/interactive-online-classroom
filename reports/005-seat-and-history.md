# G1 · Vào lại ghế và lịch sử theo link

Hai link phân vai tiếp tục dùng lâu dài. Chrome mới dùng đúng link vào được ngay khi SignalR ghi nhận kết nối cũ đã ngắt. Tab cũ vẫn có thể khôi phục media trong 25 giây nếu ghế còn trống. Lỗi trùng ghế thật, link không hợp lệ và lỗi truy cập dữ liệu có thông báo riêng. Đổi link ngay trên cùng tab rời ghế cũ và dùng đúng vai của link mới.

Admin mở **Xem lịch sử** trên từng lớp. Lịch sử chia thành buổi học và tin nhắn. Sau khi cả hai có mặt, hệ thống lưu các khoảng hiện diện chung vào MariaDB. Refresh nhanh tiếp tục cùng buổi và loại khoảng vắng khỏi thời lượng. Hai lần rời phòng chủ động kết thúc buổi. Các buổi trước khi có đo thời lượng vẫn có thể xem mốc thời gian.

- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` trên Windows Chrome và MariaDB cục bộ đạt 12/12. Bộ test kiểm tra chặn trùng ghế đang hoạt động, vào lại ngay từ cửa sổ độc lập, đổi link trong cùng tab, lượt vào một người, gộp lượt refresh, hai lần rời chủ động và quyền xem lịch sử.
- `dotnet build -c VerifySeat --no-restore src/server/ILW.Api/ILW.Api.csproj`, `npm run lint` và `npm run build` đều đạt.

- Đã dừng tiến trình ASP.NET Core đột ngột trên MariaDB test riêng, khởi động lại trên cùng cổng và mở lại lớp từ hai Chrome context mới. Lịch sử giữ cùng ID buổi, giữ thời lượng đã checkpoint và loại khoảng dừng. Già hóa riêng mốc thời gian của fixture hơn ba phút rồi lặp lại tạo đúng một buổi mới.
- GitHub Actions [First classroom](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46699543996) và [Project contracts](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46699544056) đạt cho bản đầu.

Vào lại sau khi mạng đứt mà thiếu sự kiện WebSocket đóng phụ thuộc thời gian phát hiện của SignalR.
