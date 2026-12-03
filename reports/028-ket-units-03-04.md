# KET Unit 3–4 và ôn tập

**ILW-037.** Đã rà 84 bài ở trang in 22–35, tương ứng p023–p036. Gói `ket-units-03-04/v1` có 227 trường trả lời, 42 nút **Kiểm tra** và 15 vị trí Play tại 15 track. Trong đó 211 trường có đáp án cố định, 16 trường có tiêu chí để giáo viên nhận xét. Bản trọn sách `ket-student-book/v5` có 426 trường từ bốn Unit đầu và hai phần ôn tập. [Kế hoạch chuyển đổi](../docs/ket-production-plan.md)

| Trang in | Chấm tự động | Tự động và giáo viên xem | Giáo viên xem bài đã lưu | Luyện cùng giáo viên | Trường |
|---:|---:|---:|---:|---:|---:|
| 22 | 0 | 0 | 1 | 3 | 4 |
| 23 | 3 | 1 | 0 | 2 | 23 |
| 24 | 4 | 0 | 0 | 3 | 14 |
| 25 | 4 | 0 | 0 | 3 | 26 |
| 26 | 2 | 0 | 0 | 6 | 12 |
| 27 | 2 | 0 | 0 | 5 | 6 |
| 28 | 1 | 0 | 0 | 3 | 11 |
| 29 | 4 | 0 | 0 | 3 | 15 |
| 30 | 1 | 0 | 1 | 1 | 6 |
| 31 | 1 | 0 | 1 | 2 | 12 |
| 32 | 5 | 0 | 0 | 4 | 17 |
| 33 | 2 | 0 | 2 | 2 | 13 |
| 34 | 7 | 0 | 0 | 0 | 35 |
| 35 | 5 | 0 | 0 | 0 | 33 |
| **Tổng** | **41** | **1** | **5** | **37** | **227** |

## Quyết định biên soạn

- Câu 1 của bài đọc trang 23 có hai mốc trong đoạn văn, lúc nhân vật bắt đầu giúp nấu và lúc tự làm bữa đầu tiên. Học sinh chọn và lưu như các câu khác. Giáo viên xem câu này trong phần nhận xét. Nút **Kiểm tra** chấm bốn câu có đáp án rõ.
- Track 22 nhắc đến trứng trong khi thực đơn in trang 26 không có mục này. Các ô bám theo những món có trên thực đơn. Mục ngũ cốc chấp nhận cả hai thứ tự của hai chữ cái.
- Bài ngữ âm trang 32 và bảng nghe trang 33 dùng ô chọn nhiều. Ảnh lời thoại của Track 28 thiếu phần cuối. Các lựa chọn được đối chiếu với trang in và ảnh đáp án đầy đủ. Mỗi cột của bài phân nhóm chấp nhận đúng tập từ ở mọi thứ tự.
- Các câu có yêu cầu sửa dấu câu và chữ hoa, viết mở, dự đoán từ hoặc mô tả tranh lưu để giáo viên nhận xét. Bài gạch từ, nối tính từ trái nghĩa, hỏi đáp và mô tả miệng dùng Bút, Tô sáng, chat gắn trang hoặc trao đổi theo danh mục bài.
- Danh mục `catalog.json` ghi nguồn và cách làm cho từng bài. Tọa độ, phiếu chấm và ảnh kiểm tra nằm trong `.local/ket-units-03-04`. Phiếu chấm phục vụ lớp ở thư mục riêng của backend. [Chuẩn biên soạn](../docs/book-authoring-rules.md)

## Bản thử và kiểm thử

- Lớp **KET – Unit 3–4 và ôn tập** đã gắn cả hai phiên bản. Gói riêng khoảng 35 MiB, gồm các trang và track tải theo nhu cầu. Các lớp đã gắn v4 tiếp tục dùng phiên bản đó. [Quản trị local](http://localhost:5108/admin)
- `scripts/audit_lesson_pack.py` đạt trên cả hai gói. Trong v5, 140 trang ngoài phạm vi giữ nguyên bố trí, 199 mục phiếu chấm cũ giữ nguyên nội dung và 259 tệp ảnh, audio trùng SHA-256 với v4.
- `node .local/ket-units-03-04/verify.cjs` kiểm đủ 14 trang ở ba mức thu phóng trên hai context Chrome Windows, với khung nhìn 1440×900 và 1280×720. Đã thử 42 nhóm chấm, chọn thiếu rồi chọn đủ, sửa đáp án, lưu và tải lại bài viết ở bốn trang, đổi nhãn Việt/Anh ở vị trí nút hẹp, xem tiêu chí chấm tay và nhảy mục lục trong gói v5. Chrome đọc đủ 15 MP3 và đồng bộ phát/dừng ở tám trang có audio.
- `python -X utf8 .local/ket-units-03-04/audit-placement.py` đối chiếu 126 vị trí nút trên trình duyệt với hộp chữ nhận dạng tại ba mức thu phóng. p95 của 14 lần chuyển trang từ thao tác giáo viên đến lúc ảnh phía học sinh giải mã xong là 672 ms trong lượt local. Ảnh và số đo lưu tại thư mục biên soạn.
- Kiểm tra cấu trúc dự án, fixture và 5 ca Python đạt. Đợt kế tiếp là **ILW-038**, Unit 5–6 và ôn tập. Đã lập chỉ mục 69 điểm tư liệu và xác nhận đủ 79 ảnh tham chiếu tương ứng.
