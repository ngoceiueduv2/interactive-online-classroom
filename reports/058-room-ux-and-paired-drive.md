# Giao diện lớp học và ghi Drive theo hai ghế

Thanh điều khiển trong lớp có một biểu tượng Cài đặt. Hộp thoại chứa Gemini API Key của học sinh và các buổi học gần đây. Tutor biên soạn vẫn ở cạnh sách. Khi lớp đủ điều kiện dùng Gemini trên trình duyệt, nút Thiết lập Tutor AI mở cùng hộp thoại. Khi giáo viên hiện diện hoặc đang giữ ghế để kết nối lại, hộp thoại giải thích điều kiện tự học. Form nhập khóa và yêu cầu Tutor AI được khóa trong trạng thái đó. [Thiết kế Tutor](../docs/english-tutor-design.md)

Tin nhắn trình bày theo tên người gửi và giờ, gom những lời liên tiếp của cùng người. Nút nhỏ ở cuối lời nhắn dẫn tới vị trí đã gắn. Trang và câu có trong tooltip của nút. Thanh soạn tin cố định ở cuối sidebar. Khi học cùng giáo viên, học sinh vẫn có thể lật trang, cuộn và thu phóng cục bộ. Mục lục và bộ chọn sách khóa theo ghế giáo viên. Hệ thống tiếp tục nhận điều hướng từ giáo viên. Màn hình Join có hành động chính rộng, giới thiệu bằng một đoạn ngắn, và footer cùng hàng trên viewport 390 px. Đo trên Chrome ở 1.440 px, vùng cuộn tin nhắn chiếm 79% chiều cao sidebar trong ca kiểm tra tắt camera.

Bảng lớp trong quản trị dùng cùng nguồn hiện diện với khu tổng quan. Mỗi hàng có chỉ báo Đang học, Giáo viên đang chờ, Đang tự học hoặc Đã dừng. Đồng hồ cộng thời gian hai ghế học cùng nhau, đã tách khỏi trạng thái bật hay khóa link. Khi yêu cầu hiện diện lỗi, giao diện hiển thị Chưa rõ.

Với lớp đã bật ghi, cú bấm vào phòng trên Chrome của giáo viên mở hộp chọn Toàn màn hình. MediaRecorder chờ đủ hai người rồi mới chạy. Khi một ghế rời, bộ ghi tạm dừng và tự tiếp tục với nguồn đã được chọn khi hai người kết nối lại. Nút Dừng và lưu chốt tệp khi giáo viên còn trong lớp. Thời lượng ghi bỏ thời gian tạm dừng. Sau tải lại trang, Chrome yêu cầu thao tác mới để chọn lại màn hình. [Kế hoạch Drive](../docs/cloud-recording-plan.md) · [Quyền chọn màn hình của trình duyệt](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia#security)

## Đích Drive và kiểm thử

- Chủ dự án xác nhận thư mục gốc cố định sau khi lượt thử trước dùng nhầm thư mục. Gói cập nhật dùng thư mục đã xác nhận trong `Recording.GoogleDrive.RootFolderId`. Google trả HTTP 200 và xác nhận quyền thêm tệp với OAuth của gói. Nút Kiểm tra thư mục ghi cho biết thư mục hiệu lực của máy chủ. Bộ nhớ đệm chia theo cả thư mục gốc và tháng. Thao tác bật ghi ở giao diện quản trị dùng POST để tương thích bộ lọc phương thức trên shared host. IIS, khóa dữ liệu, sách đã cài và database trên host được giữ qua gói cập nhật. Schema dùng bản hiện hành.
- Ca Playwright với ZIP cuối đã giải nén, MariaDB riêng, HTTPS loopback và đúng gốc Drive đạt. Ca này xác nhận POST bật ghi, giáo viên vào trước chưa ghi, tự ghi khi học sinh vào, tạm dừng khi học sinh rời, tự tiếp tục khi trở lại, hai đoạn sau F5, phát theo Range, thu hồi quyền xem và trạng thái kết thúc trong bảng quản trị. Dùng canvas và danh tính tổng hợp. Hai ca Drive giả lập kiểm tra tải lại và token hết quyền cũng đạt trên bản này.
- Bộ Chrome chính đạt 36 ca trong 1,8 phút. GitHub Actions ở bản giao diện và ghi hai ghế đã đạt, gồm WebRTC qua TURN và các ca phụ thuộc Drive giả lập. Ca Gemini dùng phản hồi giả lập để xác minh khóa lưu trên thiết bị và xóa được. Phần chạy bản mới trên host thật với màn hình và mic vật lý còn thuộc ILW-062. [CI lớp học](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/47620246429) · [Hàng đợi kiểm tra](../planning/tasks.json)

## Bật ghi trong lớp đang mở

Trạng thái quản trị phân biệt lớp chưa bật ghi, lớp chờ đủ hai ghế và lớp đang chờ máy giáo viên bắt đầu ghi. Quản trị bật trực tiếp trên dòng lớp. Máy giáo viên nhận trạng thái mới và có thể chọn màn hình tại chỗ. Gói Plesk thử bật mặc định cho lớp mới, giữ các lựa chọn đã lưu của lớp hiện hữu và đóng kèm `web.config` của đúng bản build.

Bản ZIP giải nén đạt hai ca Chrome trong 24,5 giây. Ca đầu xác nhận bật sẵn cho lớp mới, bật rồi tắt ghi trong lớp đang có hai người và kiểm tra ứng dụng gọi hộp chọn màn hình. Ca sau lưu hai đoạn trên Drive thật, khôi phục sau F5 và phát qua Range. Dùng tài khoản và nguồn hình tổng hợp trong MariaDB thử riêng. Schema dùng migration hiện hành.
