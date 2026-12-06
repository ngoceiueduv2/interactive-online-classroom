# Ghi hình Drive theo đoạn 15 giây

Báo cáo này lưu kết quả của bản thử theo từng đoạn. Thiết kế hiện tại ghi nối tiếp theo [quyết định chốt và khôi phục](../docs/drive-recording-finalization.md).

Giáo viên chọn **Toàn màn hình** khi vào lớp. Khi đủ hai người, hệ thống tự ghi và đóng một tệp WebM độc lập sau mỗi 15 giây ghi. Nút luôn mang tên **Ghi hình** hoặc **Record** và khóa sau khi đã chọn màn hình. Nếu bỏ qua hộp chọn ban đầu, giáo viên có thể bấm lại trong lớp. Quản trị viên vẫn có thể bật ghi cho lớp đang mở.

Chrome gửi video thẳng lên Drive. Bảng quản trị hiện số đoạn đã lưu; trong phòng giáo viên cũng thấy số đoạn đang chờ xác nhận. Drive đã xác nhận và MariaDB đã đánh dấu sẵn sàng thì đoạn đó hiện trong lịch sử và phát được khi máy giáo viên đã tắt. Phần đang ghi hoặc chưa lên Drive phụ thuộc vào dữ liệu còn trên Chrome của giáo viên. Khi đường truyền yếu, ứng dụng có thể hoãn tải để ưu tiên âm thanh. Trình phát tự mở đoạn tiếp theo.

## Kiểm thử

- Chạy bản ZIP đã giải nén trên HTTPS với MariaDB cô lập và Drive thật. Ba ca Chrome đã qua. Xác nhận bật ghi từ quản trị khi lớp đang mở, khôi phục checkpoint sau F5 và kiểm tra đúng thư mục Drive gốc. Ca tắt Chrome xác nhận hai đoạn dài từ 14 đến 17 giây đã có trong lịch sử. Chrome phía học sinh phát WebM và tự chuyển đoạn sau khi phiên Chrome giáo viên đã đóng. Dùng màn hình và dữ liệu tổng hợp.
- Chạy lại ba ca Chrome với Drive giả lập. Cả ba qua, gồm nhánh Drive trả 503 sau khi đã nhận dữ liệu và ứng dụng tiếp tục từ offset Drive xác nhận.
- Ba ca Chrome cho đường tải tệp local dự phòng đều qua, gồm tệp phát được với âm thanh và thông báo ghi đúng vai trò.
- Ca quay định kỳ và xem lại chạy trong 44,9 giây. Con số gồm hai chu kỳ ghi, chuyển dữ liệu, tải trình phát và phát hết đoạn đầu ở tốc độ 2×.
- Bản cập nhật dùng schema hiện tại, có `web.config` ở gốc ZIP và giữ cấu hình kho Drive do chủ dự án cung cấp. Dùng để cập nhật website hiện có. Màn hình và mic vật lý trên máy giáo viên và IIS/Plesk phải được xác nhận trên host đích theo ILW-062.

Lệnh kiểm thử hồi quy với máy chủ thử tương ứng đã chạy và các biến môi trường của bộ kiểm thử đã thiết lập.

```powershell
npm --prefix src/client test -- --grep "Drive checkpoint|enables automatic recording for an open class|playable fifteen-second Drive segment"
npm --prefix src/client test -- --grep "records a playable screen|keeps recording notifications scoped|old recording contract"
npm --prefix src/client run lint
npm --prefix src/client run format:check
python scripts/check_project.py
```

[Commit ghi hình 15 giây](https://github.com/ngoceiueduv2/interactive-online-classroom/commit/dde7e17) · [Pipeline kiểm thử](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/47627037572)
