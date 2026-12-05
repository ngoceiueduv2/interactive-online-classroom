# Ghi hình Google Drive và bàn giao review

Mốc ILW-051 đến ILW-055 trên `main`. Phần triển khai sử dụng Drive giả lập và MariaDB cô lập trước khi nhận OAuth thật. [Commit luồng ghi lên Drive](https://github.com/ngoceiueduv2/interactive-online-classroom/commit/b06b8a8) · [Kế hoạch và phân tích tác động](../docs/cloud-recording-plan.md)

| Mốc | Phần đã thực hiện |
| --- | --- |
| ILW-051 | Bộ cấp URL resumable theo đúng ghế giáo viên đang hoạt động. OAuth `drive.file` và thông tin tệp Drive giữ trên máy chủ. Migration `010` và kiểm tra readiness. Có công cụ lấy OAuth Desktop. Cấu hình xuất WebM vào Downloads giữ làm phương án dự phòng. |
| ILW-052 | Một cú bấm vào phòng ở lớp được bật mở bộ chọn màn hình của Chrome, đồng thời kết nối lớp. Hủy chọn vẫn tiếp tục vào lớp. Dùng bộ trộn mic, tiếng học sinh và audio/video bài học khi nguồn hệ thống không có tiếng. Lưu OPFS theo mốc 15 giây và tải khối 8 MiB trực tiếp từ trình duyệt. |
| ILW-053 | Sau F5, khôi phục đến mốc OPFS đã chốt và hỏi số byte Drive đã nhận. Giáo viên bấm bật ghi lại khi cần chọn nguồn mới. Các đoạn có hoạt động cách nhau tối đa 10 phút được xếp chung một buổi, hiển thị từng phần và tự chuyển khi phát hết phần hiện tại. |
| ILW-054 | Lịch sử tối đa 30 ngày ở màn hình chờ, trong lớp và lịch sử quản trị. Quyền phát lại theo đúng lớp qua Range. Quản trị có thể thu hồi sớm. Tiến trình nền thử xóa tệp hết hạn và tệp tải dở quá 4 giờ, giữ trạng thái để thử lại khi Drive lỗi. |
| ILW-055 | Trang quản trị hiện lớp đang hoạt động, hai ghế, thời gian hiện diện và thời gian có mặt cùng nhau, trang sách gần nhất, tiến độ ghi quan sát được và quota tài khoản Drive. |

## Các quyết định cần review

- Bật theo từng lớp sau khi cấu hình kho nhằm hiển thị đúng việc thu hình cho cả hai bên. Sự đồng ý chọn màn hình vẫn do Chrome hỏi. F5 có thể làm mất phần chưa được Chrome phát hoặc chưa được journal chốt.
- URL resumable cấp quyền ghi một tệp. CORS hỗ trợ trình duyệt, quyền cấp vé vẫn được backend kiểm tra. Khi Drive không đưa header `Range` ra CORS, backend hỏi checkpoint bằng request rỗng. Video tải lên đi từ Chrome đến Drive. Video xem lại sử dụng băng thông của dịch vụ ASP.NET Core.
- Trình duyệt giới hạn đoạn ở 600 MiB. Backend dùng kích thước thực của Drive để giữ giới hạn 600 MiB mỗi đoạn và 800 MiB cả buổi, kể cả khi hai đoạn báo hoàn tất đồng thời. Vì độ dài cuối chưa biết lúc cấp vé, Drive có thể nhận dữ liệu nhiều hơn trước khi hậu kiểm hoặc dọn tệp tải dở.
- Khi WebRTC báo đường truyền bị hạn chế, việc tải nền dừng giữa các khối. Nếu tải lỗi, các lần thử lùi dần và hỏi checkpoint trước khi tiếp tục. OPFS được dọn sau khi backend xác nhận tệp hoặc khi giáo viên xác nhận xóa bản dở trên thiết bị.
- Một phần đã khôi phục có thể phát với thông tin thời lượng hoặc chỉ mục tua hạn chế, tùy WebM Chrome tạo. Đo chất lượng thực tế trước khi bật cho lớp có dữ liệu học sinh.

## Kiểm thử và phần cần nghiệm thu

- Chrome trên Windows với MariaDB cô lập và Drive giả lập. Ca mất phản hồi sau khối đầu xác minh hồ sơ trình duyệt khôi phục hàng đợi, máy chủ lấy lại offset, hai phần hiện trong một buổi, giáo viên không có sự kiện tải file cục bộ, và luồng Range đọc được đầu WebM. Đã kiểm tra ghế học sinh, ghế chưa vào lớp và link lớp khác bị từ chối trong các thao tác tương ứng.
- Mô phỏng metadata 601 MiB và hai đoạn 401 MiB báo hoàn tất đồng thời. Kho từ chối tệp vượt 600 MiB, nhận một đoạn 401 MiB và xóa đoạn thứ hai vì tổng vượt 800 MiB. Dùng một buổi tổng hợp trong DB cô lập để kiểm tra hết hạn. Tiến trình bảo trì xóa hai tệp của buổi, chuyển các đoạn sang trạng thái đã dọn và gỡ định danh tệp khỏi DB. Kiểm tra readiness trả HTTP 200.
- Đã chạy qua giao diện Live Classes, kiểm tra đồng hồ tăng, quota từ Drive giả lập và lớp biến mất khỏi danh sách khi hai ghế đã rời. Ca hủy bộ chọn màn hình vẫn vào phòng và có nút bật ghi lại.
- Dùng `npm --prefix src/client test -- --grep "Drive checkpoint"` với `ILW_TEST_DRIVE_MOCK=1`, hai cổng loopback và thông số CI trong workflow. Mẫu Drive nằm ở `tests/mock_recording_drive.py`. Bài kiểm tra bộ tính năng cũ bật lại cờ xuất file cục bộ.
- Chưa thử OAuth, quyền thư mục, CORS upload và lưu giữ trên Drive thật, Chrome có màn hình vật lý, hoặc tải phát lại qua IIS. Chưa chạy migration trên DB vận hành. Chi tiết cấu hình và OAuth [ở tài liệu triển khai](../deploy/english.mathbook.vn/README.md).
