# Rà soát repo và tài liệu

- Rà 15 tài liệu hướng dẫn, 39 báo cáo mốc và hàng đợi 43 task. README dẫn vào một danh mục theo công việc. Tài liệu KET mở bằng v11 và giữ lịch sử các phiên bản theo đợt trong kế hoạch chuyển đổi. Danh sách issue GitHub bỏ cột phụ thuộc trùng với hàng đợi. Sơ đồ kiến trúc dùng tên thư mục đang tồn tại. [Danh mục tài liệu](../docs/README.md)
- Tách quản lý phiên admin khỏi file khởi động API. Frontend dùng chung cách gửi yêu cầu ghi của trang quản trị và giữ ổn định hàm xử lý hết phiên để tránh tải lại dữ liệu khi chỉ thay đổi trạng thái UI. TypeScript kiểm tra cả biến cục bộ và tham số bỏ thừa.
- Thư mục migration là nguồn duy nhất cho danh sách SQL. Bản publish nhúng các tệp theo tên, chạy theo thứ tự số và báo lỗi nếu thiếu migration. Hai cấu trúc ZIP IIS dùng cùng cách đóng gói. Tên tệp riêng chứa cấu hình và thư mục khóa được Git bỏ qua.
- Kiểm kê trong `.local` phát hiện tám thư mục gói KET thử, gồm 1.892 tệp, trùng SHA-256 với bản đã xuất bản, tổng 1,58 GiB. Công cụ thực thi chặn thao tác xóa đệ quy nên danh sách được giữ trong `.local/ket-duplicate-audit.json`. Các bản phát hành, metadata soạn bài và dữ liệu local vẫn có trên đĩa.

## Kiểm thử

Kiểm tra cấu trúc, hợp đồng, PDF mẫu, năm bài kiểm thử Python, lint và định dạng đều đạt. Bản ZIP giải nén chạy được với MariaDB thử nghiệm. Cookie và hai link lớp được kiểm tra qua khởi động lại. Sau khi dùng bộ khóa khác, đăng nhập lại vẫn thấy và dùng được hai link lưu trực tiếp trong DB.

Áp dụng migration từ cùng một DLL hai lần trên database trống. Sau cả hai lượt, database có đúng 15 bảng.

Bộ Playwright chạy trên Chrome Windows đạt 31 ca và bỏ qua ca cần TURN của CI. Lượt đầu sai vì dữ liệu QA dùng tên hiển thị khác với tên mà fixture chuẩn yêu cầu. Đã sửa dữ liệu QA và chạy lại toàn bộ. Ca đổi trang PDF tổng hợp đo p95 65 ms.
