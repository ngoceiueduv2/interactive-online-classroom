# Gói Plesk đầy đủ cho môi trường thử

Gói ZIP 1,31 GiB có `web.config`, ứng dụng Release .NET 10, giao diện, cấu hình đích MariaDB và Drive, cùng KET v13, Reading Explorer 1 v9, Fun for Movers v5 và Fun for Flyers v7. Bốn sách có 605 trang. Tệp ZIP, SQL và thông tin admin nằm trong thư mục phát hành riêng ngoài Git. Khi giải nén vào document root, giữ các thư mục nội dung của phiên bản đang gắn với lớp và thư mục khóa của website. [Hướng dẫn cho Plesk](../deploy/english.mathbook.vn/README.md)

Trên bản giải nén chạy HTTPS ở chế độ `Production` và MariaDB 11.4 cô lập, `/`, `/admin`, `/privacy`, `/terms`, `/health/live` và `/health/ready` trả 200. URL cấu hình và phiếu chấm riêng trả 404. Admin tạo từ cấu hình khởi động đăng nhập được. Tài khoản `minhngoc` tổng hợp có trước vẫn đăng nhập bằng mật khẩu cũ. Phép kiểm tra chỉ đọc danh sách admin trả cả hai tên.

Chrome kiểm tra 1.445 URL tài nguyên, gắn và mở bốn sách, nghe audio, dùng Tutor biên soạn và kiểm tra bài. Ca Playwright `Drive checkpoint` chạy trên Drive thật đạt trong 20,3 giây, gồm hai đoạn tải lên, phục hồi sau F5 và đọc Range qua lớp được cấp quyền.

File SQL gom các migration 001–010 theo thứ tự hiện hành. Đã chạy trên DB mới, DB có schema 009 và lần import lặp lại bằng MariaDB client. Dữ liệu tổng hợp của lớp, mã nhận link và tài khoản admin hiện có vẫn giữ nguyên. Shared host import file trong phpMyAdmin khi cần cập nhật schema. Website tạo admin thử sau khi DB sẵn sàng và tiến trình khởi động.

Kiểm tra công khai máy chủ đích ghi nhận `/health/live` trả 200 và `/health/ready` trả 503. Bản phát hành đã qua kiểm thử cô lập. Còn đối chiếu cấu hình Plesk, schema và dữ liệu lớp tại máy chủ trong ILW-062. [Hàng đợi](../planning/tasks.json) · [Cách kiểm tra lỗi readiness](052-safe-plesk-update.md)
