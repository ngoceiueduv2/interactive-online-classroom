# Nghiệm thu ghi nối tiếp và tự chốt khi đóng Chrome

Một lượt ghi liền mạch duy trì một tệp WebM trên Drive. Khi có đủ giáo viên và học sinh, Chrome ghi, lưu cục bộ theo mốc khoảng 15 giây và gửi dữ liệu trực tiếp đến Drive. **Rời phòng** chốt từ Chrome. Đóng trang gửi tín hiệu chốt rút ngắn thời gian chờ. Khi mất kết nối đột ngột, máy chủ chốt phần Drive đã xác nhận. Khi chuyển thiết bị, lượt ghi mới có thể nối vào cùng lịch sử buổi học.

[Quyết định, lý do, kịch bản và checklist review](../docs/drive-recording-finalization.md)

## Phạm vi nghiệm thu

- Chrome desktop với màn hình và dữ liệu tổng hợp. MariaDB cô lập được khởi tạo bằng schema hiện hành. Bộ kiểm thử Drive thật dùng chính thư mục gốc đã cấu hình, với ứng dụng khởi chạy từ ZIP giải nén.
- Các ca Drive kiểm tra quyền đóng tệp, giữ một tệp qua nhiều lần lưu, chốt khi đóng trình duyệt, chốt khi mất mạng và chuyển sang một hồ sơ Chrome khác. Bộ kiểm thử dùng thời gian chờ mất kết nối 30 giây. Bản đóng gói giữ mặc định 90 giây và khoảng chờ đóng trang 12 giây.
- Bản cập nhật gồm `web.config`, cấu hình kho Drive và ứng dụng. Schema tiếp tục dùng migration 010. Bước nghiệm thu ILW-062 trên IIS/Plesk gồm màn hình và mic thật, kiểm tra thời gian chốt khi ứng dụng bị recycle và xác nhận kho đích.

## Kết quả

| Môi trường | Kết quả xác nhận |
| --- | --- |
| Drive thật, ứng dụng từ ZIP qua HTTPS | Bốn ca đã qua, gồm một ca đóng tab được chạy lại riêng. Sau hai mốc lưu cục bộ, lịch sử vẫn có đúng một tệp. Khi Chrome đóng tab, máy chủ nhận trạng thái `closing`, chuyển tệp sang `ready` và Chrome học sinh phát được. |
| Drive thật, giả lập ngắt điện bằng cách ngắt mạng Chrome rồi đóng phiên | Máy chủ tự chốt, Chrome học sinh phát được từ phần Drive đã nhận. Một hồ sơ Chrome giáo viên mới vào lớp, ghi và rời phòng. Cả hai tệp đều sẵn sàng trong cùng lịch sử. |
| Drive giả lập | Bốn ca đã qua, gồm đóng tab, mất mạng, bật ghi khi lớp đang mở và khôi phục sau F5. Fixture có nhánh trả 503 sau khi nhận byte. Kiểm tra quyền truy cập chéo lớp, giới hạn kích thước và thu hồi quyền xem vẫn qua. |
| Tải tệp về máy dự phòng | Ba ca Chrome hồi quy đã qua, gồm theo dõi đúng vai trò, ứng xử với hợp đồng cũ và tệp phát được với âm thanh. |

Trong ca Drive thật chạy lại riêng, thao tác đóng tab và xem lại qua trong khoảng 66 giây tính cả việc vào lớp, hai mốc ghi, thời gian chờ chốt và mở trình phát. Đây là thời gian chạy cả ca, không phải độ trễ chốt riêng của Drive.

## Lệnh chạy

```powershell
npm --prefix src/client test -- --grep "continuous Drive recording|Drive checkpoint|enables automatic recording for an open class"
npm --prefix src/client test -- --grep "records a playable screen|keeps recording notifications scoped|old recording contract"
npm --prefix src/client run lint
npm --prefix src/client run format:check
python scripts/check_project.py
```

Khi chạy bộ kiểm thử, dùng Chrome desktop, tài khoản synthetic và thiết lập `ILW_TEST_DRIVE_MOCK` hoặc `ILW_TEST_LIVE_DRIVE` theo môi trường tương ứng. ZIP thử có SHA-256 `6B918555F3E6464DCF968D3468520914C0C2F3001317532B67CCA67F77D82E63`.
