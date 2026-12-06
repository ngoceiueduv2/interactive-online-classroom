# Kế hoạch ghi hình lên Google Drive

ILW-051 đến ILW-055 bao gồm cấu hình, ghi hình, khôi phục, xem lại và vận hành trên môi trường thử cô lập. Bản đóng gói HTTPS đã chạy với Drive thật và dữ liệu tổng hợp. ILW-062 giữ cổng nghiệm thu trên host đích gồm cấu hình IIS/Plesk, đúng MariaDB, tài khoản Drive đích, màn hình và mic vật lý trước khi bật ghi cho lớp thật. [Bằng chứng và trạng thái](../reports/056-open-tasks-and-books.md)

| Mốc | Thực hiện và nghiệm thu |
| --- | --- |
| ILW-051 | Giữ luồng tải WebM vào Downloads sau cờ cấu hình. Thêm broker OAuth `drive.file`, migration, cấu hình kho và bộ kiểm thử Drive giả lập. |
| ILW-052 | Khi lớp đã được bật, cú bấm vào phòng của giáo viên mở hộp chọn toàn màn hình. Ứng dụng chờ đủ hai ghế mới ghi. Thiếu một ghế thì tạm dừng và tự tiếp tục khi kết nối lại. Ghi theo chu kỳ OPFS hiện tại và tải từng khối 8 MiB từ trình duyệt đến Drive. Học sinh thấy trạng thái ghi. Hủy chọn nguồn hoặc lỗi lưu vẫn cho phép dạy. |
| ILW-053 | Giữ dữ liệu OPFS đến khi máy chủ xác minh tệp. Khi mở lại đúng lớp bằng cùng hồ sơ trình duyệt, thử tiếp từ số byte Drive xác nhận. Gom các đoạn phát độc lập trong cửa sổ 10 phút và trình phát lần lượt. |
| ILW-054 | Xem lịch sử 30 ngày với quyền theo lớp và theo hạn. Chuyển tiếp Range có giới hạn bộ nhớ, thu hồi quyền xem ngay khi hết hạn và thử xóa tệp bằng tiến trình nền. |
| ILW-055 | Hiện trạng thái từng buổi trong bảng lớp và đồng hồ thời gian hai người học cùng nhau. Khu tổng quan hiển thị lớp đang có người và trạng thái kho Drive. Khi cập nhật hiện diện lỗi, bảng hiển thị chưa rõ. |

## Ảnh hưởng và cách xử lý

- **Quyền riêng tư.** Kích hoạt theo kho đã cấu hình và lớp được quản trị viên cho phép. Hiện nhãn ở bước vào phòng và trạng thái ghi đang diễn ra ở cả hai ghế. Chrome yêu cầu giáo viên chọn nguồn sau thao tác thực. Sau F5, phải bấm bật ghi lại để lấy nguồn mới. OPFS chỉ khôi phục phần đã chốt, và khoảng trống giữa các đoạn vẫn có thể xuất hiện khi xem lại.
- **Phiên tải.** URL resumable là quyền ghi ngắn hạn của một tệp. Giữ bí mật như token. Google OAuth và quyền xem file nằm ở backend. CORS hỗ trợ trình duyệt và không thể thay thế xác thực. Broker kiểm chứng ghế giáo viên đang kết nối, giới hạn số đoạn và đối chiếu metadata của Drive trước khi phát hành bản ghi. Vì độ dài cuối chưa biết trong lúc ghi, giới hạn file được kiểm ở client và hậu kiểm ở kho. [Google Drive resumable upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
- **Băng thông.** Luồng tải đi thẳng từ máy giáo viên đến Drive. Luồng xem lại qua cùng origin nên tốn băng thông của host. Thử Chrome, proxy IIS, Range, thời gian bắt đầu phát, tải đồng thời và tác động lên audio WebRTC trước khi bật cho lớp thật.
- **Lưu giữ.** Chrome có thể dọn dữ liệu trang hoặc mất phần ghi chưa flush. `beforeunload` chỉ có thể nhắc, và việc khôi phục phụ thuộc đúng thiết bị và hồ sơ Chrome. Hết hạn xem xử lý tại ứng dụng ngay cả khi Google tạm thời chưa xóa được. Trạng thái xóa giữ lại đủ để lần bảo trì sau thử lại.
- **Vận hành.** `Recording.EnableOnNewWorkspaces=true` bật ghi sẵn cho lớp mới khi kho Drive hoạt động. Với lớp đang mở chưa bật, quản trị viên có thể bấm **Bật ghi tự động** ngay trong danh sách hiện diện. Máy giáo viên nhận thay đổi qua kết nối lớp và chọn màn hình ngay tại chỗ. Dùng tài khoản lưu trữ chuyên dụng và giữ `Recording.GoogleDrive.RootFolderId` làm gốc cố định. Nút **Kiểm tra thư mục ghi** kiểm tra quyền thêm tệp của OAuth và mở đúng thư mục mà máy chủ đang đọc. Mỗi tháng tạo hoặc tái sử dụng một thư mục con bên dưới đúng gốc. Refresh token của ứng dụng OAuth External ở chế độ Testing có thể hết hạn sau 7 ngày. [OAuth Google](https://developers.google.com/identity/protocols/oauth2)
