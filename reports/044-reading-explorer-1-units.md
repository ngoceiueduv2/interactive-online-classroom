# Reading Explorer 1 · Nghiệm thu từng Unit và bản v5

Đã rà lần lượt Unit 1–12, đóng gói và thử từng Unit trước khi ghép vào `reading-explorer-1/v5`. Bản trọn sách có **176 trang, 54 mốc mục lục, 24 MP3, 882 trường và 177 nút Kiểm tra**. So với v4, v5 thêm 258 trường và 52 nút Kiểm tra, phủ 109 trang có tương tác. [Kế hoạch và cách gắn](../docs/reading-explorer-1-plan.md) · [Bản nền v4](043-reading-explorer-1.md)

| Unit | Phiên bản gói riêng | Trang | Trường | Nút Kiểm tra |
|---|---|---:|---:|---:|
| 1 | v1 | 14 | 75 | 18 |
| 2 | v2 | 14 | 71 | 13 |
| 3 | v2 | 14 | 73 | 15 |
| 4 | v2 | 14 | 76 | 15 |
| 5 | v1 | 14 | 77 | 16 |
| 6 | v2 | 14 | 78 | 16 |
| 7 | v1 | 14 | 70 | 16 |
| 8 | v2 | 12 | 67 | 12 |
| 9 | v2 | 14 | 72 | 13 |
| 10 | v1 | 14 | 83 | 17 |
| 11 | v2 | 14 | 71 | 14 |
| 12 | v1 | 14 | 69 | 12 |

## Cách làm bài

- Phiếu chấm riêng có 763 trường đáp án cố định và 95 trường cho giáo viên đánh giá. Học sinh có thể đánh dấu 12 phần Vocabulary Review để tự theo dõi.
- Danh mục ghi 33 hoạt động dùng Bút hoặc ghi chú trên phần in, 48 hoạt động thảo luận và 3 mục xem video rồi quay về bài đã làm. Các đoạn video MP4 phát từ thư mục nguồn.

## Kết quả kiểm thử

- Cả 12 Unit đạt kiểm tra schema và phiếu chấm. Hai phiên Chrome 158 trên Windows qua MariaDB thử nghiệm đã mở từng trang của từng Unit, đếm trường hiện trên trang, thử hai track, dùng Tab, chấm một bài với đáp án đúng, sai, trống, sửa câu rồi mở lại. Mỗi đợt có ảnh Chrome ở ba mức thu phóng và ảnh đối chiếu hình học của các trang sửa. Mic và camera dùng thiết bị giả.
- Bản v5 qua kiểm tra gói và phiếu chấm. 176 JPEG và 24 MP3 trùng từng byte với v4. Gói v5 nặng 174,10 MB. Mười trang đầu sách và tham chiếu được giữ trong mục lục và lượt duyệt.
- `node .local/reading-explorer-1/run-qa.cjs 5` chạy đạt. Trình đọc mở 176 trang, đồng bộ 54 mốc mục lục, đọc thời lượng của 24 MP3 và gặp 0 lỗi tải tài sản. Ba ảnh gồm trang đang mở và hai trang kế được tải lúc mở đầu. Lượt duyệt toàn sách mất 7,1 giây, độ trễ nhảy mục lục p95 là 117 ms trên máy local. Bài chọn nhiều đã được thử với tập đáp án thiếu và tập đáp án đầy đủ.
- Bằng chứng nằm tại `.local/reading-explorer-1/units/<NN>/`, `audit-v5.json` và `runtime/browser-results-v5.json` trong thư mục sách local. Bài làm thử dùng dữ liệu tổng hợp.
