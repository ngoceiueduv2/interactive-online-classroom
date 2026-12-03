# G1 · Kiểm thử lại WebRTC và thiết bị

Đã kiểm tra luồng Chrome trên Windows và TURN thử nghiệm trên CI. Hàng đợi vẫn còn sáu task. ILW-009, ILW-010 và ILW-015 còn xác nhận trên thiết bị và mạng độc lập. ILW-012, ILW-013 và ILW-014 chờ các phụ thuộc trước. [Hàng đợi](../planning/tasks.json)

| Điều kiện | Kết quả đã đo |
|---|---|
| Chrome 158 Windows, hai context trên máy thử | `ILW_CHROME_CHANNEL=chrome ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` có 30 ca đạt, 1 ca TURN bỏ qua. Đã chạy ca picker tab thật và ca đổi vai chia sẻ bằng nguồn hình tổng hợp. |
| Kiểm tra riêng việc bật mic và camera khi vào | Lượt chạy đầy đủ đầu có một lần camera giáo viên không bật trong thời hạn kiểm tra. Chạy riêng ca này 12 lần đều đạt. Lượt chạy đầy đủ tiếp theo cũng đạt. Chưa xác định nguyên nhân của lần lỗi đầu. |
| coturn trong CI | Hai phía chọn `relay/relay`, RTT 1 ms. Video thực nhận 640 × 360 và 320 × 200 ở hai vai trò. Cấu hình thử với thông tin TURN không hợp lệ hoàn tất ICE với 0 ứng viên relay. |
| TURN thêm độ trễ | Ở RTT 879–880 ms, chia sẻ giảm từ mức gửi 24 xuống 8 fps rồi tạm dừng video. Mẫu ghi nhận 0 gói audio mất, jitter audio 0–1 ms và số gói audio tiếp tục tăng ở hai phía. Gỡ độ trễ cho phép gửi lại hình, mức gửi tối đa trở lại 24 fps. |
| Gói phụ thuộc | `npm audit --audit-level=moderate` trả 0 cảnh báo. `dotnet package list --project src/server/ILW.Api/ILW.Api.csproj --vulnerable --include-transitive` trả 0 gói bị cảnh báo hiện tại. |

CI có 30 ca đạt và bỏ qua ca picker Windows. Workflow kiểm tra hợp đồng đạt. [First classroom](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/47054954684) · [Project contracts](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/47054954654)

## Độ trễ chia sẻ trên cùng máy

Hai phiên Chrome Windows nhận video WebRTC 1.280 × 720 từ cảnh chuyển động tổng hợp. Đo từ lúc đổi màu trên nguồn đến khung hình màu mới ở máy nhận, với cùng giới hạn 1,2 Mbps. Mỗi mức có 80 mẫu sau khởi động, theo thứ tự 12, 24, 24 rồi 12 fps. Âm thanh tiếp tục nhận thêm gói trong các lượt đo.

| Nhịp nguồn | Trung vị | p95 |
|---|---:|---:|
| 12 fps | 113 ms | 160 ms |
| 24 fps | 76 ms | 127 ms |

Dữ liệu gốc nằm trong `.local/g1-proof/motion-reference.log`. Kết quả thuộc cảnh tổng hợp trên cùng máy, trong lúc bài ghi dài chạy song song.

## Ma trận còn mở

- Hai thiết bị Chrome qua hai đường mạng độc lập. Xác nhận cặp ICE hai chiều ở chế độ tự chọn và bắt buộc TURN, mic/camera vật lý, mức rõ giọng khi mạng yếu và trình chọn toàn màn hình trên Windows và macOS.
- Script đo trên mỗi thiết bị đã chạy thử giữa hai tiến trình Chrome với mic tổng hợp trên loopback. Cả hai phía chọn `host/host` và nhận thêm gói audio. Trong một số lượt, Chrome phát sự kiện kết thúc track camera tổng hợp sau khi track đã gắn vào kết nối. Script ghi số liệu WebRTC theo vai trò mà không ghi link ghế. [Cách chạy trên hai thiết bị](../docs/media-recording.md#p2p--turn)
- ILW-012 còn kiểm thử staging có HTTPS/WSS và diễn tập chuyển phiên bản, migration và khôi phục trên môi trường được phép. Máy hiện tại có một kết nối Wi-Fi hoạt động. Cổng thử local dùng dữ liệu tổng hợp. [Điều kiện nghiệm thu](../docs/quality-and-testing.md)
