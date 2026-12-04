# Khôi phục bản ghi sau gián đoạn và khóa link trên shared host

Ngày 04/12/2026. Bản đóng gói `english-mathbook-20261204-131601-bb3b0b8f-ket-v11-site.zip` chứa mã tại `7c558b5`, API, frontend và bộ KET v11.

## Khóa và bật lại link

Trên host, chủ dự án ghi nhận yêu cầu `PATCH /api/v1/workspaces/{id}/links` trả **403 Forbidden**. Plesk có thể chặn một số phương thức qua IIS hoặc ModSecurity. Mã 403 riêng lẻ chưa xác định lớp nào trả lỗi. Trang quản trị nay gửi `POST` cùng trạng thái muốn đặt, còn API duy trì `PATCH` cho bản cũ. Các ràng buộc đăng nhập, giới hạn yêu cầu và MariaDB không đổi. Khi nhận lỗi, giao diện hiển thị lỗi theo HTTP và giữ trạng thái cũ để người dùng thử lại. [Hướng dẫn Plesk](https://support.plesk.com/hc/en-us/articles/12376918830743-How-to-enable-the-use-GET-HEAD-POST-PUT-DELETE-PATCH-requests-on-a-Plesk-for-Windows-Server) · [Commit](https://github.com/ngoceiueduv2/interactive-online-classroom/commit/497c85e)

Bài thử Chrome xác nhận quản trị dùng POST. Khi mô phỏng 429, giao diện báo chờ và thử lại được. Tạm khóa chặn hai lượt vào mới, giữ người đang học trong phòng và không đổi URL. Bật lại cho vào bằng link cũ.

## Kết quả đọc log IIS

- Cả `stdout_20261204121735_80132.log` và `stdout_20261204123348_37460.log` có cảnh báo `Using an in-memory repository. Keys will not be persisted to storage.` Tệp đầu có `Unprotect ticket failed` và yêu cầu `GET /api/v1/session` trả 401. Phiên được cấp trước lúc khởi động lại có thể không mở được vì tiến trình đang dùng khóa tạm.
- Hai tệp không ghi nhận `PATCH /api/v1/workspaces/{id}/links` hoặc 403. Dòng 405 là POST vào trang gốc. Các dòng 400 qua HTTP và thăm dò đường dẫn WordPress không giải thích lỗi khóa link.
- API dùng thư mục có sẵn `App_Data/ilw-keys` cạnh DLL khi thiếu cấu hình đường dẫn khóa. Điều này giữ phiên kể cả khi tên môi trường khác Production. Đường dẫn do host cấu hình vẫn có ưu tiên. Plesk cần giữ thư mục qua các lần upload và cho tiến trình IIS quyền ghi. Sau thay đổi, đăng nhập lại một lần để cấp phiên dùng khóa mới. [Hướng dẫn IIS/Plesk](../deploy/english.mathbook.vn/README.md) · [Commit](https://github.com/ngoceiueduv2/interactive-online-classroom/commit/7c558b5)

## Khôi phục bản ghi WebM

Chrome chỉ hoàn tất tệp Save As khi đóng writer. Trong lúc quay, worker ghi từng đoạn WebM vào vùng tệp riêng của site, đẩy đoạn xuống đĩa rồi cập nhật sổ offset đã ghi. App vẫn ghi vào đích người dùng đã chọn và giữ bản nháp đến khi đóng đích thành công. Hai bản nằm trên đĩa trong khi ghi. RAM giữ hàng đợi có giới hạn và bộ đệm của đoạn đang xử lý.

Cùng site và cùng hồ sơ Chrome, mở lại link lớp để thấy **Khôi phục bản ghi dở**. Hộp lưu xuất WebM đến offset cuối đã ghi nhận. File thiếu đoạn mới nhất nếu Chrome chưa giao hoặc đĩa chưa lưu xong. Trình phát có thể thiếu thời lượng hoặc khả năng tua ở bản gián đoạn. Xóa dữ liệu site, dùng hồ sơ khác hoặc lỗi thiết bị lưu trữ có thể làm mất bản nháp. [Hợp đồng ghi hình](../docs/media-recording.md) · [Commit](https://github.com/ngoceiueduv2/interactive-online-classroom/commit/a823a88)

## Bằng chứng

- Playwright dùng MediaRecorder thật và màn hình tổng hợp. Sau ít nhất ba lượt ghi, CDP làm renderer Chrome dừng đột ngột. Mở lại lớp, xuất bản nháp, xác nhận phát được hình 320 × 180 và âm thanh mic, sau đó bản vừa xuất biến mất khỏi danh sách khôi phục.
- Thử bổ sung trên Chrome Windows với một hồ sơ riêng lưu trên đĩa. Sau ít nhất bốn lượt ghi, kết thúc cưỡng bức toàn bộ tiến trình Chrome thử nghiệm rồi mở lại cùng hồ sơ. Export tạo tệp **34.275 byte**, trình phát đọc được hình **320 × 180** và chạy qua mốc **2 giây**. Phép thử này dùng hộp chọn tệp giả lập trên OPFS. Chưa tắt nguồn vật lý hay thử mất điện thực.
- Toàn bộ Playwright trên Chrome Windows đạt **31 ca**, bỏ qua một ca TURN do không bật relay cho máy thử.
- Chạy gói .NET trên máy local với môi trường `Staging` và database thử nghiệm. Sau khi đăng nhập, `App_Data/ilw-keys` có tệp khóa. Restart tiến trình rồi gửi lại cookie cũ, `/api/v1/session` trả **200**. Hai lệnh POST khóa lặp và một lệnh PATCH bật lại đều trả **204**.
- TypeScript/Vite build, lint, kiểm tra Prettier, publish .NET và kiểm tra hợp đồng dự án đều đạt. Kiểm thử trực tiếp trên Plesk vẫn cần sau khi chủ dự án upload.
