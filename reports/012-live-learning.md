# G3 · Đồng bộ bài học khi đang dạy

Giáo viên dẫn học sinh đến trang và câu hỏi. Học sinh có thể xem trang khác, rồi chọn theo lại. Nếu đang gõ tiếng Việt, trình đọc chờ kết thúc phiên nhập trước khi chuyển trang. Giáo viên thấy trang học sinh đang mở và các bản nháp đang nhập. Con trỏ và nét đang vẽ biến mất khi hết hiệu lực. Trang PDF đang mở vẫn sử dụng được trong lúc nối lại.

- Hai Chrome context thử chuyển câu hỏi, nhập IME trong lúc giáo viên lật trang, xem độc lập, chia sẻ con trỏ, ngắt mạng trong lúc sửa bài, bỏ qua một lệnh lưu và tải lại. Lệnh được lưu đúng một lần sau khi nối lại. Hai vai trò vẽ đồng thời và mỗi nét chỉ có một bản lưu. Con trỏ xuất hiện phía bên kia sau 4 ms trong lần đo qua máy cục bộ.
- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` trên Chrome Windows và MariaDB cục bộ có 20 ca đạt và một ca dùng TURN dành cho CI. `npm run lint`, `npm run build` và build ASP.NET Core đều đạt.
- Hai lượt CI trước đó vẫn giữ audio qua TURN nhưng chưa khôi phục video đúng hạn sau khi bỏ độ trễ giả lập. Đợt này cho phép thử lại ở 8 FPS dựa trên RTT và mẫu mất gói audio mới khi video đã tạm dừng. CI xác nhận hai chiều audio tiếp tục qua relay ở RTT khoảng 880 ms và video khôi phục mức 24 FPS sau khoảng 20 giây kể từ khi bỏ độ trễ. [CI của ILW-007](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46790898077)
