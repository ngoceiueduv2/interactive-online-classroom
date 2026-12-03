# Nghiệm thu KET Student Book trọn sách

**ILW-034 hoàn tất.** Lớp **KET – Sách trọn bộ** mở `ket-student-book/v11`. Bản này bao phủ 154 trang, đủ 14 Unit, bảy bài ôn tập, 32 mốc mục lục, 105 MP3 và 128 vị trí Play. Danh mục 774 mục gồm 345 bài chấm tự động, 63 bài nhận xét thủ công, 4 bài kết hợp hai cách, 309 hoạt động luyện có hướng dẫn và 53 mục tham chiếu. Có 349 nút **Kiểm tra** với 1.838 trường có đáp án và 211 trường có tiêu chí nhận xét. [Quản trị local](http://localhost:5108/admin) · [Danh sách đợt và bằng chứng](../docs/ket-production-plan.md)

## Bằng chứng

- Hai phiên Chrome 158 trên Windows qua MariaDB thử nghiệm chạy đủ 32 mốc mục lục và 154 lượt giải mã ảnh theo lựa chọn trang của giáo viên. Chrome lấy 154 ảnh trang theo lượt duyệt, với 0 yêu cầu PDF và 0 lỗi tải tài sản. Tất cả 105 MP3 đọc được thời lượng. Đã thử phát/dừng theo hai vai trò trong từng đợt.
- Trên lớp trọn sách, mở được 2.049 mục trong **Chấm bài**. Kịch bản kiểm thử dùng dữ liệu giả, kiểm tra lớp giữ bài riêng theo phiên bản và đường dẫn phục vụ nội dung trả 404 cho tên tệp phiếu chấm. Lượt duyệt 154 trang sau khi chỉnh vị trí hai nút có p95 175 ms trên máy local.
- `scripts/audit_lesson_pack.py` kiểm tra manifest và phiếu chấm riêng. Đã đối chiếu SHA-256 của 259 tệp ảnh và audio với v10. Đã đối chiếu 98 metadata ngoài đợt cuối và giữ nguyên 1.503 mục chấm cũ. Gói v11 rộng khoảng 372 MB trên đĩa.

Phiên bản được ghim riêng cho lớp thử mới. Tài liệu gốc, layout, ảnh rà và phiếu chấm dùng thư mục cục bộ. GitHub lưu quy trình và bằng chứng. [Quy trình đóng gói](../docs/book-package-workflow.md) · [Đợt ngữ pháp, viết và nói](034-ket-reference-and-banks.md)
