# Kiểm tra cấu hình sau khi cập nhật Plesk

## Quan sát trên website

- `/`, `/admin`, `/api/v1/brand` và `/health/live` trả HTTP 200. `/health/ready` trả HTTP 503. Tiến trình web đang chạy, và phép kiểm tra cấu hình, kết nối hoặc schema MariaDB chưa đạt.
- Khung Live Classes dùng hiện diện trong bộ nhớ tiến trình. Danh sách liên kết đã lưu thuộc query có xác thực `GET /api/v1/workspaces?page=1`. Cần đọc mã HTTP của request đó trong phiên quản trị để xác định lỗi tải danh sách hay một danh sách rỗng.
- Bản `*-site.zip` có Branding trước sửa đóng kèm `appsettings.Production.json` chỉ có `DataProtection` và một `web.config` mặc định. Giải nén thay thế một trong hai file đang giữ cấu hình có thể làm ứng dụng mất chuỗi kết nối và thiết lập Drive. Kiểm tra công khai chưa xác định được file cấu hình thực tế trên Plesk.
- “Kho Google Drive chưa bật” nghĩa là cấu hình có hiệu lực chưa bật Drive. Bản chạy local đã được nạp riêng origin và bốn tham số OAuth. Lỗi token bị thu hồi khi đã có cấu hình đầy đủ đi theo nhánh “cần cấp lại quyền”.

## Phục hồi và kiểm tra

1. Dùng bản sao cấu hình trước cập nhật để đối chiếu nơi đặt `ConnectionStrings:LearningDb` và OAuth. Phục hồi nguồn cấu hình mà app pool sử dụng và xác nhận database đích là database cũ chứa các lớp. Giữ thư mục khóa Data Protection hiện có.
2. Vào đúng database trong phpMyAdmin và đối chiếu kết quả chỉ đọc dưới đây. Số lớp > 0 cho thấy vẫn có bản ghi lớp ở database đang kiểm tra. Nếu kết nối đúng và schema còn thiếu, áp migration tương ứng sau khi sao lưu. Migration `010` thêm cột bật ghi cho từng lớp và hai bảng ghi hình. Production chạy migration qua lệnh bảo trì riêng.

   ```sql
   SELECT DATABASE() AS db_name, COUNT(*) AS workspace_count FROM workspaces;
   SHOW COLUMNS FROM workspaces LIKE 'cloud_recording_enabled';
   SELECT TABLE_NAME
   FROM information_schema.TABLES
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME IN ('exercise_check_events', 'class_recording_sessions', 'class_recording_segments');
   ```

3. Kiểm tra lại `/health/ready`. Khi trả 200, mở trang quản trị, xóa lọc danh sách và xác nhận các link cũ. Nếu danh sách vẫn bất thường, ghi lại mã HTTP và số lượng `rows` của request danh sách. Link mời và giá trị bí mật được giữ trong cấu hình của máy chủ.

## Gói cập nhật

Build mới tạo `*-update.zip` cho website Plesk hiện hữu. ZIP cập nhật loại `appsettings*.json`, `web.config` và `App_Data`. Bản cài mới không có cấu hình DB đóng gói sẽ để các thiết lập Production cho máy chủ. Cơ chế tìm `App_Data/ilw-keys` trong bản cài mới vẫn dùng được.

- Giải nén ZIP cập nhật đè lên thư mục có năm tệp đánh dấu. SHA-256 của ba cấu hình JSON, `web.config` và khóa Data Protection giữ nguyên. Bản cập nhật ghi được `ILW.Api.dll` và `wwwroot/index.html`.
- MariaDB thử nghiệm giữ một lớp đã lưu ở schema `001`–`009`. Trước migration `010`, `/health/ready` trả 503. Sau migration, endpoint trả 200. Truy vấn danh sách có xác thực trả cùng lớp ở cả hai lượt. Cần kiểm tra nguồn cấu hình và dữ liệu trên Plesk để xác định nguyên nhân chính xác của sự cố thật.

[Hướng dẫn triển khai IIS/Plesk](../deploy/english.mathbook.vn/README.md)
