# Kiểm thử trước phát hành · 02/12/2026

Bản `d248e6a` đã qua kiểm thử trên Chrome Windows và MariaDB 11.4.12 cục bộ, cùng Chromium và coturn trong GitHub Actions. Hai bộ kiểm thử dùng dữ liệu tổng hợp. Trang quản trị local đã chạy bản mới với migration 007 và `/health/ready` trả 200.

| Hạng mục | Kết quả |
|---|---|
| Tương tác hai Chrome context | `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` có 21 ca đạt và một ca dành cho TURN. |
| CI | Trên pull request số 19, kiểm tra hợp đồng dự án đạt. First Classroom có 21 ca đạt và bỏ qua ca dùng giao diện bắt tab của Chrome Windows. Độ trễ chọn trang p95 là 135 ms trong lần chạy CI, so với 68 ms ở lần chạy local. |
| TURN | Hai phía chọn cặp relay có xác thực. Một lượt giả lập đo RTT 882–889 ms. Gói audio tiếp tục tăng ở cả hai phía khi video tạm dừng. Khoảng 20 giây sau khi gỡ độ trễ, video chia sẻ hoạt động với mức 24 FPS. |
| Ghi cục bộ | `ILW_NATIVE_CAPTURE=1 ILW_RECORDING_SAMPLE=1 npm test -- --grep "records a playable classroom"` đạt. Chrome thu tab thật 90,134 giây, video 1280×720, file thử 805.688 byte, phát lại có cả hai nguồn tiếng tổng hợp. Ca này cũng thử từ chối, hủy và lỗi ghi đĩa. |
| Lặp lại việc vào lớp | `node .local/verify-ten-classroom-cycles.cjs` chạy 10 vòng trên cùng hai link bằng Chrome Windows và thiết bị tổng hợp. Sau mỗi lần rời, cả hai bên đều có 0 WebSocket lớp học, 0 kết nối WebRTC và 0 track thiết bị đang mở. |
| Sao lưu và khôi phục | `mariadb-dump --single-transaction` trên DB thử nghiệm rồi nạp vào DB local riêng. Số dòng của lớp, chat, chat gắn PDF, bài làm, nhận xét, ghi chú và khoảng thời gian học khớp. API từ gói `dotnet publish -c Release` trên DB đã khôi phục đọc được neo chat `p001/q1`. |
| Bảo mật gói và HTTP | `npm audit` và `dotnet package list --vulnerable --include-transitive` trả 0 gói bị cảnh báo tại lúc chạy. Smoke test ở chế độ Production trả 400 cho trang đi thẳng qua HTTP. Mô phỏng proxy loopback chuyển scheme HTTPS nhận 200 và cookie admin có cờ Secure. |

[CI kiểm tra hợp đồng](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46791435864) · [CI lớp học và TURN](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46791435917)

Các task ILW-009, ILW-010 và ILW-015 còn ma trận Chrome với mic/camera vật lý trên Windows và macOS qua hai mạng độc lập, kiểm tra đường P2P và relay. ILW-012 còn buổi học 90 phút có số đo tài nguyên, lặp lại việc vào/rời phòng sau buổi học và đợt kiểm chứng migration/rollback trên staging. Chạy gói local với proxy mô phỏng chưa xác nhận đường HTTPS/WSS hoặc khả năng phục hồi ở staging. ILW-013 và ILW-014 tiếp tục sau cổng ILW-012. [Kế hoạch nghiệm thu](../docs/quality-and-testing.md)
