# Vào lớp và ghi hình khi kết nối gián đoạn

ILW-023 và ILW-024. Một lần bấm **Vào phòng** mở lớp và thử mic, camera độc lập. Tải lại tab đang học sẽ vào lại và giữ thiết bị đã tắt. Rời phòng sẽ trở về màn hình chờ bấm vào. Khi ghế còn kết nối, ứng dụng thử lại trong ba giây rồi hướng dẫn cách xử lý tab cũ.

Khi kết nối báo trạng thái gián đoạn, bản ghi tiếp tục lấy hình, mic và âm thanh còn phát trên máy. Bên kia thấy lại biểu tượng khi kết nối trở lại. **Dừng ghi**, **Rời phòng** và thao tác dừng chia sẻ nguồn trong Chrome vẫn đóng và lưu file.

Chrome Windows và MariaDB thử nghiệm. `npm test -- --reporter=line` sau thay đổi luồng vào lớp đạt 23 bài, bỏ qua một bài TURN cục bộ. `npm test -- --grep "records a playable screen|starts available inputs"` đạt hai bài sau thay đổi ghi hình. Bài ghi hình giữ kết nối báo trạng thái bị ngắt đến khi xác nhận file đã ghi thêm dữ liệu, sau đó kiểm tra biểu tượng xuất hiện lại. Bài cũng kiểm tra phát lại video, âm thanh và lỗi ghi file từ thiết bị tổng hợp.
