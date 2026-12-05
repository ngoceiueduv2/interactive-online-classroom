# Kiểm thử Drive thật và gói thử nghiệm IIS

Đã thử bằng tài khoản Drive giới hạn quyền `drive.file`, một thư mục con tổng hợp và một DB MariaDB riêng trên máy Windows. Cấu hình OAuth được mã hóa bằng Windows DPAPI theo tài khoản hiện tại trong `%LOCALAPPDATA%/ILW/Secrets/recording-google-drive.dpapi`. Bí mật được nạp vào tiến trình thử nghiệm. [Windows DPAPI và PowerShell](https://learn.microsoft.com/powershell/module/microsoft.powershell.security/convertfrom-securestring)

## Kết quả với Google Drive

- Đổi refresh token thành công. Thư mục cấu hình cho phép tạo thư mục con và API trả dữ liệu quota.
- Chrome gửi khối đầu 8 MiB trực tiếp lên Google và nhận `308`. Sau F5, ứng dụng lấy lại offset, chốt phần đã lưu trong OPFS rồi gom với đoạn ghi tiếp theo thành cùng một buổi.
- Xác nhận có hai phần đã lưu, đọc WebM qua `206 Partial Content`, phát được đoạn thứ hai trên Chrome, chặn link lớp khác, và thu hồi quyền xem. Tác vụ bảo trì xóa hai tệp của buổi đã thu hồi trên Drive.
- Ca đầu phát hiện giáo viên rời trước khi Google mở xong phiên tải thì ticket bị từ chối, dù yêu cầu đến lúc giáo viên còn trong lớp. Bản sửa tiếp tục xử lý yêu cầu đã được xác thực. Yêu cầu cấp ticket mới vẫn cần ghế giáo viên đang hoạt động. Chạy lại ca Drive thật đã đạt.
- Màn hình thử là canvas tổng hợp của Chrome. Ca có màn hình vật lý, mic thật, đường truyền của máy chủ và giới hạn hosting vẫn cần xác nhận trên môi trường thử nghiệm đích.

## Gói cài thử

`deploy/build-release.ps1 -IgnoreLocalSettings` tạo hai ZIP IIS và website. Kiểm tra nội dung cả hai ZIP xác nhận cấu hình OAuth thật và tệp cài đặt cục bộ vắng mặt. Đã chạy `Deploy-Iis.ps1 -Action Prepare` với cấu hình tổng hợp. File `web.config` tạo ra có origin HTTPS, cờ ghi hình và các biến OAuth thử đúng vị trí.

Bản publish chạy chế độ Production tại HTTPS loopback. `/health/live`, `/health/ready`, `/admin` và API quota Drive trả HTTP 200. Cookie quản trị được đặt Secure và HttpOnly. Ca Chrome tải, phục hồi sau F5 và xem lại qua Range đạt trên bản publish HTTPS trong 16,7 giây. Đợt này chuẩn bị gói và nghiệm thu cục bộ. Việc triển khai website, áp migration và bật lớp thử trên máy chủ đích cần dùng cấu hình tại máy đó. [Hướng dẫn IIS hoặc Plesk](../deploy/english.mathbook.vn/README.md)
