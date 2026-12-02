# Chia sẻ và ghi hình toàn màn hình

ILW-015 và ILW-011. Cả hai nút ưu tiên mục **Toàn màn hình** trong Chrome. Khi chọn cửa sổ hoặc tab, ứng dụng dừng các track nhận được và hướng dẫn chọn lại. Chrome quản lý các mục trong hộp chọn. [Thay đổi trên GitHub](https://github.com/ngoceiueduv2/interactive-online-classroom/compare/feat/ILW-011-simpler-recording...feat/ILW-015-monitor-capture) · [Đặc tả Screen Capture](https://www.w3.org/TR/screen-capture/#dom-mediadevices-getdisplaymedia)

Chia sẻ gửi hình từ màn hình đã chọn qua WebRTC và giữ mic riêng. Ghi hình đưa track của màn hình được chọn trực tiếp vào MediaRecorder và lưu file trên máy. Khi Chrome cấp âm thanh hệ thống, bản ghi trộn âm thanh đó với mic. Khi thiếu track hệ thống, bản ghi trộn mic, tiếng người còn lại và audio đang phát trong sách. Hai người có thể ghi độc lập và thấy biểu tượng của người còn lại.

Trên Windows, `npm test` với `ILW_CHROME_CHANNEL=chrome` và `ILW_NATIVE_CAPTURE=1` chạy trên Chrome 158 cùng MariaDB thử nghiệm. 23 bài đạt, 1 bài TURN được bỏ qua khi chạy cục bộ. Chrome xác nhận ứng dụng từ chối tab thật. Các bài kiểm thử media dùng màn hình tổng hợp để kiểm tra truyền video hai chiều qua WebRTC, ghi song song, lưu khi nguồn dừng và phát lại đúng màu màn hình đã chọn. Bài phát lại kiểm tra tần số của mic, âm thanh hệ thống và nguồn âm thanh lớp dùng khi thiếu track hệ thống.

Với `ILW_RECORDING_SAMPLE=1` và `npm test -- --grep "records a playable screen"`, Chrome ghi và phát lại được mẫu tổng hợp 320 × 180 trong 90,2 giây. File có 812.311 byte. Cảnh thử dùng màu cố định và âm tổng hợp.

`npm run build`, `npm run lint`, `npm run format:check`, các kiểm tra schema và PDF tổng hợp, và `git diff --check` đều đạt. `localhost:5078` trả mã 200 tại `/health/ready` và đã phục vụ bản giao diện mới.

Còn cần đo trên hai màn hình vật lý và thiết bị âm thanh thực, kiểm tra macOS và chạy thử ghi liên tục 90 phút trước khi chốt bằng chứng phát hành.
