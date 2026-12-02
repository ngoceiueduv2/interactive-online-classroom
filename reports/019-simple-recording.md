# ILW-011 · Ghi cả bài học với ít thao tác hơn

Nút **Ghi hình** có chữ ngay trên thanh điều khiển. Người ghi chọn thư mục lần đầu. Nếu Chrome vẫn cấp quyền ghi, những lần sau nút mở thẳng bước Allow cho tab lớp. Có thể đổi thư mục từ nút cạnh Record. Hướng dẫn phía trên thanh điều khiển nêu rõ quyền Allow và bước Tiếp tục nếu Chrome cần một thao tác nữa.

Bản ghi chứa nội dung đang hiển thị trong tab lớp, tiếng mic, tiếng đối phương và audio phát trong trình đọc PDF của người ghi. App tạo file theo từng lượt ghi, sau khi xác minh tab. Bên kia vẫn chỉ thấy trạng thái ghi.

- `ILW_NATIVE_CAPTURE=1 ILW_RECORDING_SAMPLE=1 npm test -- --reporter=line` trên Windows với MariaDB thử nghiệm. 23 ca đạt, một ca TURN đặt riêng cho CI. Hai phiên Chrome thử ghi đồng thời, khóa file, hủy, lỗi đĩa và tiếp tục sau khi Chrome cần thêm thao tác.
- Chrome thu tab thật 90,248 giây ở 1280 × 720 và tạo file 1.250.696 byte trong ca tổng hợp. Kiểm tra phát lại xác nhận ba nguồn tiếng riêng. Trình chọn thư mục của hệ điều hành được mô phỏng bằng thư mục OPFS thật. Chrome lưu và đọc lại handle qua IndexedDB. Sau khi tải lại tab, ca thử bắt đầu bản ghi tiếp theo mà không gọi lại trình chọn thư mục.
- [Bản local](http://localhost:5078/admin) phục vụ frontend mới. [Quyền truy cập tệp của Chrome](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access) · [Quyền ghi tab](https://www.w3.org/TR/screen-capture/#dom-mediadevices-getdisplaymedia)
