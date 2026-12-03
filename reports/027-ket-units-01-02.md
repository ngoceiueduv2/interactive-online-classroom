# KET Unit 1–2 và ôn tập

**ILW-036.** Đã chuyển 14 trang nguồn p009–p022, tương ứng trang in 8–21. Gói `ket-units-01-02/v1` có 73 bài đã rà, 199 trường trả lời, 32 nút **Kiểm tra** và 16 vị trí phát của 14 track. Trong 199 trường, 177 trường có đáp án cố định và 22 trường có tiêu chí để giáo viên nhận xét. Cả 46 ID trường từ bản thử được giữ. Bản tích hợp `ket-student-book/v4` có 154 trang, 32 mục lục và 105 track. [Tiến độ trọn sách](../docs/ket-production-plan.md)

| Trang in | Chấm tự động | Tự động và giáo viên xem | Giáo viên xem bài đã lưu | Luyện cùng giáo viên | Trường |
|---:|---:|---:|---:|---:|---:|
| 8 | 1 | 0 | 0 | 3 | 3 |
| 9 | 5 | 0 | 0 | 2 | 32 |
| 10 | 1 | 0 | 0 | 3 | 11 |
| 11 | 2 | 0 | 0 | 2 | 13 |
| 12 | 4 | 0 | 0 | 4 | 17 |
| 13 | 2 | 0 | 1 | 3 | 7 |
| 14 | 0 | 0 | 0 | 4 | 0 |
| 15 | 3 | 1 | 0 | 1 | 18 |
| 16 | 1 | 2 | 1 | 3 | 22 |
| 17 | 1 | 0 | 0 | 1 | 6 |
| 18 | 4 | 0 | 0 | 3 | 21 |
| 19 | 0 | 0 | 2 | 5 | 7 |
| 20 | 2 | 0 | 0 | 2 | 18 |
| 21 | 3 | 0 | 1 | 0 | 24 |
| **Tổng** | **29** | **3** | **5** | **36** | **199** |

## Quyết định biên soạn

- Hai câu nghe, câu 3 của Track 11 và câu 3 của Track 12, có chênh lệch giữa ảnh đáp án và tư liệu hội thoại hoặc mô tả âm thanh. Học sinh vẫn chọn và lưu câu trả lời. Giáo viên xác nhận sau khi nghe lại; nút **Kiểm tra** tính các câu đã có đáp án nhất quán.
- Bài email, kể chuyện và mô tả tranh có ô lưu đáp án và tiêu chí nhận xét. Bài nói, gạch từ khóa, đặt trạng từ vào câu in sẵn và ô chữ dùng trao đổi, Bút hoặc Tô sáng. Bài nhìn tranh theo vai ở trang in 16 dùng các trang 149–150 của gói trọn sách.
- Dùng chữ cái trong các bài ghép hỏi đáp, ghép đồng hồ và ghép tranh để giữ câu, ảnh và thứ tự gốc. **Kiểm tra** dùng biểu tượng khi chiều rộng khoảng trống hẹp và hiện tỷ lệ đúng sau khi chấm. Ở trang 8, nút đi cùng bước nghe và kiểm tra in sẵn.
- Danh mục chi tiết `catalog.json`, tọa độ, ảnh đối chiếu và phiếu chấm nằm trong `.local/ket-units-01-02`. Danh mục lưu nguồn và cách dạy theo từng bài để làm mẫu cho đợt sau. Phiếu chấm đang phục vụ local nằm trong thư mục riêng của backend. [Chuẩn biên soạn](../docs/book-authoring-rules.md)

## Bản thử và kiểm thử

- Đã gắn hai gói cho lớp **KET – Unit 1–2 và ôn tập**. Chọn bản 14 trang để vào đúng phạm vi. Chọn `KET Student Book · Tiến độ Unit 1–2 · v4` để mở thêm trang tham chiếu và học tiếp trong sách. Mỗi phiên bản có dữ liệu bài làm riêng. [Quản trị local](http://localhost:5108/admin)
- `scripts/audit_lesson_pack.py` đạt trên cả hai gói. Đã đối chiếu SHA-256 của 259 ảnh trang và tệp âm thanh với v3. Gói riêng khoảng 39 MiB, tải theo trang và khi phát audio.
- `node .local/ket-units-01-02/verify.cjs` dùng hai context Chrome Windows 1440×900 và 1280×720 trên MariaDB thử nghiệm. Đã mở 14 trang ở 3 mức thu phóng, chấm mọi nhóm có **Kiểm tra**, thử sai rồi sửa, lưu và tải lại bài ở 4 trang, mở phiếu nhận xét của giáo viên và đổi sang gói v4. Chrome đọc đủ 14 MP3 và đồng bộ phát/dừng ở 9 trang có audio.
- `python -X utf8 .local/ket-units-01-02/audit-placement.py` đối chiếu 96 vị trí nút thực tế với hộp chữ OCR. Ảnh kiểm tra từng trang và số đo giữ trong thư mục biên soạn local. p95 chuyển trang từ thao tác của giáo viên đến khi ảnh phía học sinh giải mã xong là 162 ms, trên 14 lượt thử local.
- Đã chạy kiểm tra cấu trúc dự án, 5 ca Python, fixture, lint, định dạng, build và ca Playwright thu gọn nút chấm. Đợt tiếp theo là **ILW-037** với Unit 3–4 và ôn tập.
