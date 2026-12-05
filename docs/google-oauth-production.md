# Google OAuth Production cho MathBook English

Phạm vi OAuth của ứng dụng là tài khoản Google do đơn vị vận hành dùng để lưu bản ghi. Giáo viên, học sinh và phụ huynh vào bằng liên kết lớp học.

## Branding và phạm vi quyền

| Trường | Cấu hình đề xuất |
| --- | --- |
| App name | MathBook English |
| User support email | ngoceiuedu@gmail.com |
| App logo | Dùng [logo MathBook English dạng PNG vuông](../src/client/public/brand/mathbook-mark.png) sau khi chủ dự án duyệt. |
| Home page | `https://english.mathbook.vn/` |
| Privacy Policy | `https://english.mathbook.vn/privacy` |
| Terms of Service | `https://english.mathbook.vn/terms` |
| Authorized domains | `mathbook.vn`. Xác nhận tài khoản quản lý dự án có quyền xác minh domain trong Search Console. |
| Data Access | `https://www.googleapis.com/auth/drive.file`. Giữ quyền theo tệp cho thư mục lưu trữ được chỉ định và bản ghi. |

Google yêu cầu trang chủ công khai có mô tả sản phẩm và link đến chính sách quyền riêng tư trên cùng domain. Terms of Service và logo là tùy chọn của Google. Ứng dụng External ở Production cần xác minh Branding để hiển thị tên hoặc logo trên màn hình đồng ý. Trạng thái công bố ứng dụng trong Audience và trạng thái công bố bản Branding là hai mục trong Console. Quyền `drive.file` thuộc nhóm non-sensitive. Quyền này có thể áp dụng cho tệp do ứng dụng tạo và tệp được người dùng chia sẻ với ứng dụng. [Branding](https://support.google.com/cloud/answer/15549049?hl=en) · [Xác minh thương hiệu](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification) · [Phạm vi Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)

## Thứ tự đưa lên môi trường thật

1. Chủ dự án duyệt tên đơn vị vận hành, email hỗ trợ, nội dung song ngữ và cách thông báo, chấp thuận ghi hình với người học hoặc phụ huynh. Đặt tên đơn vị tại `Brand:OperatorName` khi tên pháp lý khác tên thương hiệu. Các thông báo phải mô tả đúng dữ liệu lớp, ai xem được bản ghi, thời hạn quyền xem và quy trình xóa dữ liệu. [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) · [Google Workspace user data and developer policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)
2. Đưa phiên bản có ba trang công khai lên domain đã xác minh, với ghi hình Drive chưa bật cho lớp. Kiểm tra `GET /`, `GET /privacy` và `GET /terms` trả 200 trên HTTPS khi chưa đăng nhập và tắt JavaScript. Kiểm tra riêng `/admin` và các liên kết mời mở ở `/room`.
3. Điền Branding, Audience và Data Access trong Google Auth Platform của dự án Production. Theo Verification Center để xác minh và xuất bản bản Branding theo trạng thái Console. Dùng tài khoản lưu trữ chuyên dụng để cấp quyền sau khi môi trường Production sẵn sàng. [Hướng dẫn môi trường Production](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance?hl=en)
4. Dùng OAuth client loại Desktop với `scripts/setup_google_drive_oauth.py` của dự án. Công cụ xin quyền offline và tạo thư mục riêng từ phiên được tài khoản lưu trữ cấp quyền. Với OAuth Playground, quy trình dùng Web OAuth client riêng và callback của Playground. Khi đổi tài khoản hoặc dự án OAuth, kiểm tra quyền thư mục với token mới trước khi tái sử dụng `RootFolderId`. [OAuth Desktop](https://developers.google.com/identity/protocols/oauth2/native-app) · [OAuth Playground](https://developers.google.com/oauthplayground/)
5. Cấu hình `Recording:GoogleDrive` trên máy chủ bằng `ClientId`, `ClientSecret`, `RefreshToken` và `RootFolderId`. Access token được backend đổi và giữ trong RAM tới gần hết hạn. Token có `drive.file` cấp khi External ở Testing có thời hạn 7 ngày. Token Production vẫn có thể bị thu hồi hoặc mất hiệu lực. Khi admin thấy yêu cầu cấp lại quyền, cập nhật token từ đúng tài khoản và OAuth client qua cấu hình bí mật, rồi xác nhận quota và truy cập thư mục hoạt động. [Vòng đời refresh token](https://developers.google.com/identity/protocols/oauth2#expiration)
6. Chạy migration đã duyệt và thử một lớp tổng hợp với Chrome, màn hình và mic thật trên host đích. Kiểm tra tải trực tiếp, F5, xem lại qua Range và thu hồi quyền. Bật từng lớp được phép sau khi nghiệm thu.

[Hướng dẫn cấu hình IIS hoặc Plesk](../deploy/english.mathbook.vn/README.md) · [Bằng chứng thử Drive thật](../reports/050-google-drive-live-qa.md)
