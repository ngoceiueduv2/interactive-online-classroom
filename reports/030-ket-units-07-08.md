# KET Unit 7–8 và ôn tập

**ILW-039.** Đã rà 90 bài ở trang in 50–63, tương ứng p051–p064. Gói `ket-units-07-08/v1` có 234 trường, gồm 215 trường chấm theo đáp án và 19 trường để giáo viên nhận xét. Có 42 nút **Kiểm tra** và 14 vị trí Play cho 11 track. Bản trọn sách `ket-student-book/v7` có 870 trường và 153 nút **Kiểm tra** ở tám Unit đầu và bốn phần ôn tập. [Kế hoạch](../docs/ket-production-plan.md)

| Trang in | Chấm tự động | Giáo viên xem bài đã lưu | Luyện cùng giáo viên | Trường |
|---:|---:|---:|---:|---:|
| 50 | 2 | 0 | 5 | 3 |
| 51 | 2 | 0 | 3 | 11 |
| 52 | 5 | 1 | 3 | 32 |
| 53 | 2 | 0 | 3 | 14 |
| 54 | 3 | 0 | 3 | 13 |
| 55 | 3 | 1 | 4 | 7 |
| 56 | 0 | 0 | 2 | 0 |
| 57 | 3 | 1 | 3 | 24 |
| 58 | 4 | 0 | 5 | 14 |
| 59 | 2 | 0 | 6 | 14 |
| 60 | 3 | 0 | 4 | 12 |
| 61 | 3 | 0 | 3 | 19 |
| 62 | 5 | 1 | 0 | 42 |
| 63 | 5 | 0 | 0 | 29 |
| **Tổng** | **42** | **4** | **44** | **234** |

## Quyết định biên soạn

- Các bài điền khuyết, chọn hình, chọn nhiều mục và chọn cụm gạch chân giữ nguyên yêu cầu của trang. Bài phát âm đuôi ed dùng ba cột chung cho hai bài nghe. Hai từ trong cùng một cột ở Bài 11 có thể nhập theo cả hai thứ tự.
- Bài nghe đầu ở trang 57 lưu chữ cái vào hai dòng trống. Giáo viên đối chiếu thứ tự linh hoạt và chữ bị lặp. Lượt nghe tiếp theo chấm vật mỗi người thực sự mua. Câu 6 ở trang 61 chỉ cần phần động từ trước chữ “to” đã in sẵn.
- Bài đố về thói quen Internet ở trang 56 đối chiếu cách tính điểm ở trang 149 của bản trọn sách. Bài email ở trang 55 dùng chat gắn trang do trang in dành phần lớn diện tích cho tranh và đề. Giáo viên có thể nhận xét các bài viết câu trực tiếp ở những trang có vùng nhập.
- Danh mục, tài liệu tham chiếu và phiếu chấm thật nằm dưới `.local`. Bản phục vụ trình duyệt chỉ chứa nội dung bài học. [Quy tắc bố trí](../docs/book-authoring-rules.md)

## Kiểm thử và lớp thử

- Kiểm tra schema và phiếu chấm của cả hai gói. Đã đối chiếu SHA-256 của 259 tệp ảnh và MP3, 140 metadata ngoài đợt và 636 mục chấm từ v6.
- Hai phiên Chrome Windows kết nối backend và MariaDB local, mở 14 trang ở ba mức thu phóng, kiểm tra đủ 42 nút chấm và đối chiếu 126 vị trí nút với OCR của trang in. Đã thử đáp án sai, sửa lại và lưu bài cho giáo viên ở bốn trang sau khi tải lại.
- Chrome giải mã đủ 11 MP3 và kiểm tra phát/dừng đồng bộ cả 11 track. Ba track có hai nút Play chung trạng thái. Chuyển giữa gói 14 trang và bản trọn sách, đồng bộ mục lục 32 điểm và mở bảng chấm 870 mục. Thời gian đổi trang p95 là 166 ms trong lần chạy local.
- Lớp **KET – Unit 7–8 và ôn tập** đã được gắn hai gói. Mở mục **Tài liệu của lớp** để chuyển sang bản trọn sách. Đợt kế tiếp ILW-040 gồm trang in 64–77. [Quản trị local](http://localhost:5108/admin)
