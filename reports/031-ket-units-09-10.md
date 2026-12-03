# KET Unit 9–10 và ôn tập

**ILW-040.** Đã rà 81 bài ở trang in 64–77, tương ứng p065–p078. Gói `ket-units-09-10/v1` có 195 trường, gồm 183 trường chấm theo đáp án và 12 trường để giáo viên nhận xét. Gói có 36 nút **Kiểm tra** và 11 vị trí Play cho 10 MP3. Bản tích hợp `ket-student-book/v8` có 1.065 trường và 189 bài kiểm tra tại chỗ ở mười Unit đầu. [Kế hoạch](../docs/ket-production-plan.md)

- Bài nghe dùng ảnh, áp phích hoặc bản đồ gốc. Các trường nhiệt độ nằm cạnh từng thành phố và nhận dạng số có hoặc không có đơn vị. Với bài thảo luận và truyện theo tranh, giáo viên xem nội dung, trình tự và cách dùng thì. Ô chữ dùng Bút để giữ lưới và các chữ giao nhau.
- Bài ghép hai quy tắc `going to` ở trang 72 chấm theo quy tắc in trên trang và phần giải thích của bài tiếp theo. Ảnh đáp án Bài 2 đảo hai chữ. Trường điền tính từ ở các trang 68 và 76 giữ chữ cái đầu đã in; học sinh nhập phần còn thiếu. [Quy tắc bố trí](../docs/book-authoring-rules.md)

## Kiểm thử và lớp thử

- Kiểm tra schema và đủ phiếu chấm ở cả hai gói. Đối chiếu SHA-256 của 259 ảnh/MP3, 140 metadata ngoài đợt và giữ đủ 870 mục chấm của v7. Gói 14 trang có dung lượng 42 MB.
- Hai phiên Chrome Windows, backend và MariaDB local mở 14 trang ở ba mức thu phóng. Kiểm tra 36 nút chấm và đối chiếu 108 vị trí nút với OCR. Đã thử đúng, sai và sửa đáp án, kiểm tra lưu qua tải lại cho bốn trang có bài cần giáo viên xem, phát/dừng đồng bộ đủ 10 track, trong đó một track có hai vị trí Play. Mở từ bản nhỏ sang v8, đồng bộ mục lục 32 điểm và bảng chấm 1.065 mục. Thời gian đổi trang p95 là 258 ms trong lần chạy local.
- Lớp **KET – Unit 9–10 và ôn tập** đã được gắn cả hai gói. Đợt tiếp theo là Unit 11–12, trang in 78–91. [Quản trị local](http://localhost:5108/admin)
