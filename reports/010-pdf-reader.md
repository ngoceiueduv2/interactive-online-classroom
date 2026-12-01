# G2 · Đọc PDF trong lớp

Quản trị viên gắn gói đã xuất bản từ **Quản lý link → Gắn tài liệu PDF**. Hai vai trò vào lớp bằng link hiện tại sẽ thấy trình đọc tự mở. Chia sẻ màn hình ưu tiên khung chính trong thời gian đang chia sẻ. Lớp chưa gắn bài vẫn mở ở chế độ chia sẻ màn hình.

- Chrome Windows với hai lần đo 100 lượt lật trang và đổi zoom ở DPR 2. p95 59–60 ms trên ba PDF mẫu. Một lần đo báo 1,32 giây chạy tác vụ trên luồng chính và JS heap cuối 6,6 MiB. Bộ đếm heap không gồm worker, GPU và bộ nhớ bitmap.
- Có 11 yêu cầu tài liệu bao gồm hai lần lỗi được chủ động đưa vào. Sau khi cache đã nóng, cả 100 lượt tiếp theo không thêm yêu cầu. Trang cũ vẫn hiện nếu trang mới lỗi. Kiểm thử gói năm trang xác nhận chỉ tải trước hai trang và hủy hai yêu cầu đang treo khi ẩn trình đọc.
- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` chạy trên Chrome Windows và MariaDB test. 18 ca đạt, một ca TURN được bỏ qua ở lần chạy local. `npm run lint`, `npm run build` và `dotnet build -c VerifyPdf --no-restore` đạt.

Kết quả p95 dùng gói tổng hợp nhỏ. Các số liệu sách lớn, Mac và mạng khác còn thuộc đợt nghiệm thu.
