# KET Unit 11–12 và ôn tập

**ILW-041.** Đã rà 83 bài ở trang in 78–91 và một mục hướng dẫn nối sang trang kế tiếp. Gói `ket-units-11-12/v1` có 214 trường, gồm 180 trường chấm theo đáp án và 34 trường để giáo viên nhận xét. Có 36 nút **Kiểm tra** và 15 vị trí Play của 13 MP3. Bản tích hợp `ket-student-book/v9` có 1.279 trường và 225 bài kiểm tra tại chỗ. [Kế hoạch](../docs/ket-production-plan.md)

- Bảng nghe về phương tiện đi học chấm cả các phương tiện đã chọn và số phút của từng người. Bài phân nhóm đại từ chấp nhận các thứ tự hợp lệ. Bài đọc bắt đầu ở trang 78 có nút chấm ngay cạnh các câu trên trang 79.
- Bài viết điều kiện, câu hỏi về trải nghiệm, bài sửa cách diễn đạt và truyện 65 từ dùng tiêu chí theo đúng kỹ năng. Các phần luyện phát âm, đọc lại hội thoại và ô chữ dùng Play, Bút hoặc phản hồi trực tiếp. [Quy tắc bố trí](../docs/book-authoring-rules.md)

## Kiểm thử và lớp thử

- Cả hai gói qua kiểm tra cấu trúc và đủ phiếu chấm. Đối chiếu 259 ảnh và MP3, 140 metadata ngoài đợt và 1.065 mục chấm của v8.
- Hai phiên Chrome Windows cùng MariaDB local mở 14 trang ở ba mức thu phóng, chấm 36 bài và đối chiếu 108 vị trí nút với OCR. Đã thử đúng, sai và sửa lại, gồm lựa chọn nhiều đáp án, cùng bài cần giáo viên xem ở bảy trang sau khi tải lại.
- Phát/dừng đồng bộ cả 13 track, trong đó hai track có hai vị trí Play. Hai vai trò chuyển được sang v9, đồng bộ mục lục và mở 1.279 mục chấm. Thời gian đổi trang p95 là 206 ms trong lần chạy local.
- Lớp **KET – Unit 11–12 và ôn tập** đã gắn cả hai gói. Đợt ILW-042 kế tiếp gồm Unit 13–14, trang in 92–105. [Quản trị local](http://localhost:5108/admin)
