# KET hoàn chỉnh để đọc và nghe, kèm kiểm tra bài tập

**ILW-032.** Đối chiếu 128 ký hiệu tai nghe trên trang sách với 105 MP3. Hai nút 03 ở trang in 9 dùng chung track và trạng thái phát. Bài 1 cho chọn trực tiếp phần từ để gạch chân, Bài 3 khoanh số, Bài 4 điền số, Bài 5 và 7 chọn hình. Đường dưới ô nhập đậm hơn và có viền khi lấy nét. Dấu ✓ xanh và × đỏ hiện trên trường đã trả lời sau khi bấm **Kiểm tra**, dựa vào dữ liệu đã lưu. Thay câu trả lời làm mất kết quả cũ của bài. Đã sửa tình trạng ô nhập của trang trước còn xuất hiện sau khi đổi trang.

**ILW-033.** [Lớp thử local](http://localhost:5108/admin) mang tên **KET – kiểm tra cả sách**. Bản ảnh có 154 trang, 14 Unit, 7 mục ôn tập và 32 điểm mục lục. Bản PDF mở trực tiếp trang in 8–10. Cả hai dùng 46 trường có phiếu chấm và 7 nút kiểm tra trên ba trang đã đối chiếu. Phiên bản sách trước giữ bài làm theo gói đã gắn. [Quy trình nhập sách](../docs/book-package-workflow.md) · [Dữ liệu KET](../docs/ket-pilot.md)

**Kiểm thử.** `node .local/verify-ket-full-book.cjs` dùng hai context Chrome Windows. Đã mở đủ 154 trang ảnh trong một lượt khoảng 10,1 giây trên máy local. Học sinh theo giáo viên khi nhảy tới Unit 2, 8, 14, Speaking bank và Extra resources. Kiểm tra được Play/Pause ở hai nút 03, ô đúng/sai ở Bài 1, kết quả số ở Bài 4 và việc đổi trang loại bỏ ô cũ. `audit_lesson_pack.py` xác nhận hai gói hợp lệ, gồm mục lục, số clip và 46 mục phiếu chấm. Đã đối chiếu SHA-256 cho cả 154 JPEG và 105 MP3 với nguồn.

`npm test -- --reporter=line` đạt 30 bài và bỏ qua ca TURN cưỡng bức trên Windows local. `scripts/check_project.py`, 5 bài Python, build frontend, publish backend, lint và format đều đạt. Ca chuyển trang PDF tổng hợp đo p95 67 ms. Các thử nghiệm media dùng micro và camera tổng hợp, còn ca nghe KET dùng MP3 nguyên gốc.

**Độ phủ.** 151 trang còn lại dùng để đọc, nghe nếu trang có track, vẽ và trao đổi. ILW-034 mở rộng ô tương tác theo từng Unit bằng cách đối chiếu ảnh đáp án từ nguồn. Chỉ mục văn bản nguồn rỗng. Bản chấm này dùng phiếu chấm có cấu trúc, gồm đáp án cố định và tiêu chí chấm tay. Quy trình cho phép agent soạn metadata offline rồi kiểm định bằng schema và lớp thử trước khi phát hành gói mới.
