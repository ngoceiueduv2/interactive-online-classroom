# ILW-011 · Hai bên ghi hình độc lập

Đối chiếu tiến trình cục bộ cho thấy backend cổng 5078 vẫn chạy bản ghi hình cũ có bước xin duyệt, trong khi frontend mới gọi lệnh bắt đầu ghi trực tiếp. Client mới kiểm tra khả năng ghi độc lập từ trạng thái phòng trước khi mở trình chọn file. Nếu máy chủ còn cũ, nút Record báo lý do ngay tại nút.

- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` chạy trên Windows và MariaDB 11.4.12 thử nghiệm, 23 ca đạt và 1 ca TURN dành cho CI. Hai tiến trình Chrome thu tab thật cùng lúc trong khi một bên chia sẻ video tổng hợp. Dừng một bản không làm gián đoạn bản bên kia hoặc luồng chia sẻ. Mốc điều hướng của hai tab giữ nguyên.
- File có tên gợi ý riêng theo ghế và lần ghi. Kiểm thử từ chối mở lượt ghi thứ hai vào cùng file OPFS. Trình chọn file OS được mô phỏng cho kiểm thử. Ca tương thích mô phỏng máy chủ cũ bằng cách bỏ trường khả năng ghi độc lập và xác nhận nút báo đúng lý do.
- Bản thử KET cổng 5099 đã chạy cùng phiên bản backend và frontend. Readiness và manifest tài liệu trả HTTP 200.

[Quy trình ghi hình](../docs/media-recording.md) · [Hộp quyền chia sẻ và hình lặp trong Chrome](https://developer.chrome.com/docs/web-platform/screen-sharing-controls)
