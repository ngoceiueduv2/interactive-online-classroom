# Sách, bài nghe, chấm bài và quản trị lớp

- **ILW-025.** Admin gắn sách theo tên. Một cặp link dùng được cho nhiều tài liệu. Mỗi tài liệu giữ riêng bài làm, nhận xét và ghi chú. Chrome nhớ sách và trang đang mở. Khi chia sẻ, người đang làm bài vẫn thấy trang sách và có nút **Xem màn hình**.
- **ILW-026.** Giáo viên dùng **Cả lớp nghe** để phát và dừng bài nghe trên hai máy. **Chấm bài** đọc câu trả lời đã lưu, hiển thị kết quả và tiêu chí chấm tay. Giáo viên mở câu để nhận xét. [Cấu hình phiếu chấm KET](../docs/ket-pilot.md#chấm-bài-sau-khi-học-sinh-hoàn-tất)
- **ILW-027.** Chat giữ vị trí khi đang đọc lịch sử. Tin chưa gửi và vị trí trên sách được giữ qua tải lại. Sau nối mạng, app gửi lần lượt theo thứ tự cũ.
- **ILW-028.** Admin sao chép từng link từ hàng lớp và tạo hồ sơ bằng tên, vai trò. Báo cáo và CSV có chế độ theo lớp, giáo viên và học sinh. Hai hồ sơ trùng tên vẫn có số liệu riêng.

`npm test -- --reporter=line` trên Chrome Windows với `ILW_CHROME_CHANNEL=chrome` và `ILW_NATIVE_CAPTURE=1` đạt 27 bài. Một bài TURN được bỏ qua cục bộ. Bộ kiểm thử dùng hai tài liệu tổng hợp và xác nhận nghe cùng lớp, chấm bài, chat qua tải lại, mã hồ sơ riêng, hai link và CSV. Build, lint, format, schema và test Python đều đạt.

MariaDB 11.4.12 trên loopback. Migration 008 đã chạy trên cơ sở dữ liệu thử nghiệm cũ và cơ sở dữ liệu thử nghiệm mới. Trên bộ dữ liệu cũ, kiểm tra được 129 tài liệu ban đầu, 129 câu trả lời và 24 neo chat dùng đúng tài liệu gốc, cùng 0 câu trả lời không có tài liệu. Một tiến trình ASP.NET mới đọc lại đúng hai câu trả lời từ hai tài liệu trên cùng một link. Ca giả lập 20 giây qua ranh giới hai tháng cho kết quả 10 giây mỗi tháng, cả theo lớp và theo giáo viên.

Các phép thử dùng dữ liệu tổng hợp. Bản gửi `main` gồm migration cho lần triển khai được duyệt. [Mã trên main](https://github.com/ngoceiueduv2/interactive-online-classroom/commits/main/) · [Thử nghiệm vào lớp và ghi hình](021-join-and-recording.md)
