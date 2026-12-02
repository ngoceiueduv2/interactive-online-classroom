# G3 · Chat gắn trang, ghi chú và nhận xét

- Tin nhắn gửi khi đang xem PDF lưu trang thực tế đang hiển thị và câu hỏi hiện tại, nếu có. Mở lại từ tin nhắn chỉ đổi màn hình của người bấm. Học sinh có thể bật lại chế độ theo giáo viên. Nếu đang chia sẻ màn hình, luồng chia sẻ vẫn chạy. Lịch sử trong admin hiện mã trang và câu hỏi cho tin nhắn có ngữ cảnh.
- Hai vai trò cùng đọc ghi chú và chỉ sửa hoặc xóa ghi chú của mình. Giáo viên lưu nhận xét và trạng thái theo câu. Học sinh thấy kết quả sau khi lưu và vẫn giữ nguyên bài làm.
- `npm test -- --reporter=line --grep 'restores chat|pins one lesson'` đạt 2 ca trên Chrome Windows và MariaDB 11.4.12. Hai cửa sổ thử Enter trong IME, gửi văn bản chứa thẻ HTML, gửi lại cùng ID, mở đúng câu trong lúc chia sẻ, ghi chú và phản hồi sau khi rời rồi mở lại lớp. Hub từ chối câu hỏi ở sai trang và cùng ID với ngữ cảnh khác. API admin trả đúng ngữ cảnh.
- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` có 21 ca đạt và một ca dành cho máy có TURN. Trong đợt này, trình đọc đo p95 68 ms trên 100 lần lật trang với gói PDF mẫu, con trỏ xuất hiện ở phía còn lại sau 4 ms qua máy cục bộ. Build ứng dụng và kiểm tra mã đạt.

Migration 007 thêm hai cột tùy chọn vào kho chat. Tin nhắn cũ và lớp học chưa gắn PDF tiếp tục gửi và đọc chat bình thường.
