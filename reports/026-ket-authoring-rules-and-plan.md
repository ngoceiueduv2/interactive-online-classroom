# Quy tắc biên soạn và kế hoạch KET

**ILW-035.** Đã quy định cách chọn tương tác, căn ô trong khoảng trống, giữ Play ở ký hiệu in và đặt **Kiểm tra** sát phần hướng dẫn. Viền lấy nét và dấu chấm điểm của ô điền nằm bên trong ô. Bản mẫu `ket-authoring-sample/v1` dùng 11 ô của Bài 3 trang in 10 và đặt nút **Kiểm tra** ngay sau dòng hướng dẫn cuối. Gói mẫu mở qua lớp **KET – mẫu biên soạn** trên [trang quản trị local](http://localhost:5108/admin). [Quy tắc biên soạn](../docs/book-authoring-rules.md)

`node .local/verify-ket-authoring-sample.cjs` dùng hai context Chrome trên Windows. Đã kiểm tra 11 ô và vị trí nút ở chế độ vừa trang, vừa chiều ngang và 200%, với chiều rộng trang phía học sinh lần lượt là 470, 931 và 1862 px. Viền lấy nét nằm trong ô, dùng Tab đến ô kế tiếp, chấm một đáp án đúng và một đáp án sai, sửa rồi chấm lại và tải lại để xác nhận bài đã lưu. Gói mẫu qua kiểm tra metadata, một track và phiếu chấm đủ 11 mục. Ảnh đối chiếu lưu cục bộ tại `.local/ket-authoring-review.png`.

Bộ kiểm thử Playwright với Chrome Windows và DB thử nghiệm có 30 ca đạt, một ca TURN bắt buộc được bỏ qua ở lần chạy local. Kiểm tra cấu trúc dự án, 5 ca Python, lint, định dạng và build client đều đạt.

**Theo dõi toàn sách.** Markdown theo dõi bảy đợt Unit và ôn tập, một đợt phần đầu và tham chiếu, cùng mốc nghiệm thu sách. Phạm vi đủ 154 trang nguồn. Đối chiếu bản xuất cho thấy 645 điểm mở tư liệu, được dùng để tìm tham chiếu khi rà từng bài. Đợt kế tiếp là Unit 1–2 và phần ôn tập ở ILW-036. [Kế hoạch và trạng thái](../docs/ket-production-plan.md) · [Hàng đợi task](../planning/tasks.json)
