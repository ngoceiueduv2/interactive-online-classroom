# ILW-011 · Nút ghi hình cá nhân

Nút Record nằm trong thanh điều khiển lớp. Lần bấm đầu mở chọn file và tiếp tục đến trình chọn tab của Chrome. Nếu trình duyệt yêu cầu thao tác mới, cùng nút đó mở trình chọn tab với file đã chọn. Khi ghi, nút chuyển thành Stop. Bên kia chỉ thấy chấm đỏ cạnh tên người ghi, với tên người ghi trong tooltip và nhãn trợ năng.

- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` trên Chrome Windows và MariaDB 11.4.12 cục bộ đạt 22 ca. Một ca TURN dành cho môi trường có relay. Frontend lint/build và ASP.NET Core build đều đạt.
- `ILW_NATIVE_CAPTURE=1 ILW_RECORDING_SAMPLE=1 npm test -- --reporter=line --grep 'records a playable|recording notifications'` đạt cả hai ca. Chrome thu tab thật trong 90,254 giây ở 1280×720, tạo file 853.470 byte. Phát lại xác nhận cả hai nguồn tiếng thử. Hộp lưu file được mô phỏng qua OPFS để kiểm tra thao tác mở hộp, hủy và lỗi đĩa.
- Ca hai ghế xác minh thông báo chỉ xuất hiện khi bắt đầu, biến mất khi dừng hoặc chủ bản ghi rời lớp. Nếu bên còn lại rời, người đang ghi vẫn ghi tiếp. Khi bên kia vào lại, biểu tượng xuất hiện theo trạng thái hiện tại. Ca giao thức xác minh ghế còn lại gửi mã bản ghi cũng không tắt được trạng thái của người ghi.

[Quy trình ghi hình](../docs/media-recording.md) · [Hàng đợi chức năng](../planning/tasks.json)
