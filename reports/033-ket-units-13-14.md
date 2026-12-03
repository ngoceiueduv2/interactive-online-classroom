# KET Unit 13–14 và ôn tập

**ILW-042.** Đã rà 87 bài ở trang in 92–105. Gói `ket-units-13-14/v1` có 224 trường, gồm 204 trường chấm theo đáp án và 20 trường để giáo viên nhận xét. Gói có 39 nút **Kiểm tra** và 17 vị trí Play cho 14 MP3. Bản tích hợp `ket-student-book/v10` có 1.503 trường và 264 bài kiểm tra tại chỗ trong đủ 14 Unit và bảy phần ôn tập. [Kế hoạch](../docs/ket-production-plan.md)

- Bài nghe gắn với phỏng vấn, hội thoại và câu hỏi thi nói ngay trên trang. Bài phát âm dùng cả nút Play và Bút. Bài email mời đi thuyền và chuyển câu sang bị động dùng tiêu chí giáo viên, để học sinh có thể chọn cách diễn đạt phù hợp.
- Dòng viết lại ở trang 104 dùng “film” theo đề in, có thể chấp nhận “movie”. Câu hỏi ở trang 101 chấp nhận “yet” khi hỏi trung tính và “already” khi người hỏi ngạc nhiên. [Quy tắc bố trí](../docs/book-authoring-rules.md)

## Kiểm thử và lớp thử

- Hai gói qua kiểm tra cấu trúc và phiếu chấm. Đã đối chiếu SHA-256 của 259 ảnh và MP3, 140 metadata ngoài đợt và 1.279 mục chấm từ v9.
- Hai phiên Chrome Windows cùng MariaDB local mở đủ 14 trang ở ba mức thu phóng và kiểm tra cả 39 nút chấm. Đã đối chiếu 117 vị trí nút với OCR. Đã thử câu đúng, sai và sửa lại, đồng thời kiểm tra lưu bài cho giáo viên ở năm trang sau khi tải lại.
- Phát/dừng đồng bộ đủ 14 track. Ba track có hai vị trí Play. Hai vai trò chuyển được sang v10 và đồng bộ mục lục 32 mốc. Giáo viên mở được 1.503 mục chấm. Thời gian đổi trang p95 là 249 ms trong lần chạy local.
- Lớp **KET – Unit 13–14 và ôn tập** đã gắn cả hai gói. Đợt ILW-043 tiếp tục 56 trang đầu sách, ngữ pháp, phrasal verbs, bảng động từ, Writing bank, Speaking bank và tư liệu bổ sung. [Quản trị local](http://localhost:5108/admin)
