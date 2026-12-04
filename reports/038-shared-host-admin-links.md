# Shared host · Đăng nhập và link lớp thử

Cookie quản trị được giữ sau khi đóng trình duyệt. Mỗi lần dùng API quản trị gia hạn thêm 365 ngày. Các lớp tạo mới lưu trực tiếp hai token trong MariaDB và dùng SHA-256 của token để xác thực lượt vào. Bản IIS lưu khóa cookie trong `App_Data/ilw-keys`. Schema và các lớp thử đã có được giữ nguyên.

Đã giải nén gói website trên Windows và chạy với MariaDB thử nghiệm. Sau khi khởi động lại, cookie cũ vẫn hoạt động và hai URL giữ nguyên. Khi dùng bộ khóa khác, đăng nhập lại và đọc được đúng hai URL từ DB. Cả hai token vẫn được chấp nhận. Chrome và Playwright kiểm tra thời hạn cookie, gia hạn, đăng xuất và sao chép link sau tải lại.

Cập nhật bằng gói `*-site.zip`, giữ thư mục khóa và tạo lớp thử mới để nhận cặp link theo định dạng hiện tại. [Hướng dẫn IIS](../deploy/english.mathbook.vn/README.md)
