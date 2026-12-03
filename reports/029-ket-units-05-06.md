# KET Unit 5–6 và ôn tập

**ILW-038.** Đã rà 80 bài ở trang in 36–49, tương ứng p037–p050. Gói `ket-units-05-06/v1` có 210 trường, gồm 188 trường chấm theo đáp án và 22 trường để giáo viên nhận xét. Gói có 37 nút **Kiểm tra** và 14 vị trí Play cho 11 track. Bản trọn sách `ket-student-book/v6` tích hợp 636 trường và 111 bài kiểm tra tại chỗ từ sáu Unit đầu và ba phần ôn tập. [Kế hoạch chuyển đổi](../docs/ket-production-plan.md)

| Trang in | Chấm tự động | Giáo viên xem bài đã lưu | Luyện cùng giáo viên | Trường |
|---:|---:|---:|---:|---:|
| 36 | 2 | 0 | 2 | 7 |
| 37 | 2 | 0 | 2 | 11 |
| 38 | 2 | 0 | 4 | 5 |
| 39 | 5 | 0 | 2 | 14 |
| 40 | 3 | 0 | 3 | 17 |
| 41 | 1 | 2 | 4 | 13 |
| 42 | 0 | 0 | 4 | 0 |
| 43 | 4 | 0 | 4 | 15 |
| 44 | 1 | 2 | 2 | 18 |
| 45 | 2 | 0 | 1 | 10 |
| 46 | 4 | 0 | 4 | 24 |
| 47 | 4 | 2 | 3 | 21 |
| 48 | 4 | 1 | 0 | 39 |
| 49 | 3 | 0 | 1 | 16 |
| **Tổng** | **37** | **7** | **36** | **210** |

## Quyết định biên soạn

- Bài ghép ảnh dùng chữ cái in sẵn. Bảng phân nhóm thể thao và môn học chấp nhận các thứ tự của cùng tập từ, đồng thời phát hiện từ lặp. Bài ôn trang 48 giữ các ô và dấu phẩy in sẵn để giáo viên xem từng nhóm.
- Bài email, tin nhắn và câu trả lời theo quy định ở nhà hoặc trường dùng ô lưu kèm tiêu chí. Câu đọc nhanh trang 47 hỏi về mẹ trong khi tin nhắn mở đầu gửi bố. Học sinh trao đổi theo người nhận trong đoạn chat.
- Bài phát âm, đánh dấu từ khóa và ô chữ dùng Bút hoặc Tô sáng với hướng dẫn của giáo viên. Bài đố trang in 42 đối chiếu với trang 149 trong gói trọn sách.
- Danh mục `catalog.json` lưu nguồn và cách làm cho từng bài. Tọa độ, phiếu chấm và ảnh kiểm tra nằm trong `.local/ket-units-05-06`. Phiếu chấm phục vụ lớp nằm trong thư mục riêng của backend. [Chuẩn biên soạn](../docs/book-authoring-rules.md)

## Kiểm thử

- `scripts/audit_lesson_pack.py` đã kiểm tra cả hai gói cùng phiếu chấm. Gói 14 trang có dung lượng 36,3 MB. Bản trọn sách có dung lượng 371,8 MB, 32 mốc mục lục và tải theo trang. So với v5, SHA-256 của 154 ảnh và 105 MP3 trùng khớp. Đã đối chiếu cả 140 metadata ngoài đợt và 426 mục chấm đã xuất bản.
- Hai phiên Chrome Windows với backend và MariaDB local mở đủ 14 trang ở **Vừa trang**, **Vừa chiều ngang** và **200%**. Kiểm tra 37 nút bằng đáp án đã lưu, thử lại năm câu từ sai sang đúng, xác minh bài phân nhóm phát hiện mục trùng, giữ ô bỏ trống và giữ bài viết ở bốn trang sau khi tải lại. Giáo viên mở được tiêu chí bài viết và bảng 636 mục của v6.
- Đã giải mã đủ 11 track, kiểm tra đồng bộ ở tám trang có audio và kiểm tra hai vị trí Play dùng chung track tại ba trang. OCR trên ảnh Chrome đã đối chiếu 111 vị trí nút **Kiểm tra** ở ba mức thu phóng. Thời gian đổi trang p95 là 138 ms trong lần chạy local.
- Các ca kiểm thử đóng gói bằng dữ liệu tổng hợp qua đủ năm bài và ba PDF mẫu hợp lệ.

## Lớp thử

Mở lớp **KET – Unit 5–6 và ôn tập**. Lớp có gói 14 trang và bản tích hợp **KET Student Book · Tiến độ Unit 1–6 · v6** trong **Tài liệu của lớp**. Đợt tiếp theo là ILW-039, trang in 50–63. Đã trích 75 điểm mở tư liệu và lập chỉ mục 86 ảnh tham chiếu cho đợt này. [Quản trị local](http://localhost:5108/admin)
