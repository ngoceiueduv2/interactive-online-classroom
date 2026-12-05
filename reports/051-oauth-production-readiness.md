# Chuẩn bị MathBook English cho Google OAuth Production

ILW-056 hoàn thiện trang công khai và trạng thái kết nối Drive ở mức mã ứng dụng. Việc duyệt nội dung, công bố lên domain thật và xác minh trên Google Auth Platform là cổng phát hành riêng. [Trình tự phát hành](../docs/google-oauth-production.md)

## Thay đổi

- ASP.NET Core trả HTML công khai cho `/`, `/privacy` và `/terms`. Trang chủ có tên thương hiệu, mô tả dịch vụ và liên kết thông tin. Các trang dùng CSS cục bộ, có nội dung Việt–Anh và chạy khi JavaScript tắt.
- Cấu hình `Brand` phía máy chủ là nguồn tên, đơn vị vận hành, URL chính và email hỗ trợ. Màn hình thiếu link, màn hình chờ và khu vực quản trị hiển thị thông tin từ cùng cấu hình. Luồng vào lớp và tiêu đề tab mang tên lớp giữ hợp đồng UI hiện hành.
- Quyền riêng tư mô tả dữ liệu học tập, truyền WebRTC, tài khoản Drive riêng, phạm vi `drive.file`, giới hạn quyền xem 30 ngày, tác vụ xóa có thử lại, cách gửi yêu cầu xử lý dữ liệu và điều kiện Gemini. Thêm tuyên bố Limited Use và link tới chính sách Google. Logo là tùy chọn, và Branding cho ứng dụng External Production vẫn cần xác minh để hiển thị tên.
- Với `invalid_grant`, backend ghi mã lỗi đã chuẩn hóa, tạm lùi các lần thử đổi token và trả trạng thái cấp lại quyền cho admin đã xác thực. Kho ghi hình lỗi không làm thay đổi quyền vào phòng. Access token chỉ được giữ trong RAM.

## Kiểm thử

- Chrome kiểm tra ba URL khi tắt JavaScript, các liên kết và tiêu đề tại `/room` và `/admin`.
- Chrome và MariaDB cô lập kiểm tra lỗi OAuth giả lập. API quota trả trạng thái an toàn, admin thấy hướng xử lý và học sinh vẫn vào phòng được.
- Ca ghi hình Drive giả lập tiếp tục kiểm tra tải trực tiếp, khôi phục sau F5, phát lại qua Range và thu hồi.

Trước khi công bố, chủ dự án duyệt tên đơn vị vận hành, email hỗ trợ, nội dung dữ liệu và quy trình chấp thuận ghi hình. Sau khi ba URL truy cập được trên domain đã xác minh, chủ dự án kiểm tra Branding, Audience, Data Access và cấp quyền OAuth Production cho tài khoản Drive lưu trữ. [Hướng dẫn IIS hoặc Plesk](../deploy/english.mathbook.vn/README.md)
