# ILW-017 — Sidebar chat, thiết bị và độ trễ chia sẻ

Ngày 2026-12-01. Chrome desktop trên Windows và MariaDB 11.4.12 local. [Task queue](../planning/tasks.json)

- Cột bên rộng 250–368 px trên desktop, khung chat nằm dưới hai ô người tham gia. Cửa sổ hẹp đưa cả cột xuống dưới khung chia sẻ. Hai bên gửi tin nhắn văn bản và xem lại qua các phiên. MariaDB commit trước khi báo gửi thành công.
- Sau khi bấm **Vào phòng**, mic và camera có quyền Chrome đã cấp được bật riêng từng thiết bị. Nối lại vẫn tôn trọng trạng thái tắt. Mic tiếp tục yêu cầu Chrome lọc nhiễu, khử vọng và tự chỉnh độ khuếch đại. Chưa đánh giá hiệu quả khử nhiễu trên thiết bị vật lý.
- Chia sẻ màn hình tăng từ 12 fps mục tiêu lên 24 fps khi đủ băng thông. Mức 1,2 Mbps và cơ chế ưu tiên âm thanh được giữ.

## Đo độ trễ cùng máy

Hai context Chrome, kết nối WebRTC local, mỗi cấu hình đo 20 lần trên cùng tab 1264×624 có nền chuyển động. Đo từ lúc đổi ô màu trên tab nguồn đến callback của khung hình đầu tiên có màu mới ở cửa sổ nhận. Bỏ bốn mẫu khởi động.

| Nhịp capture | Trung vị | p95 |
|---|---:|---:|
| 12 fps | 174 ms | 212 ms |
| 24 fps | 104 ms | 133 ms |

Kết quả trên tab tổng hợp. Chưa có số đo màn hình vật lý, CPU/GPU, WAN/TURN hoặc Google Meet trong cùng điều kiện.

## Kiểm thử

- `npm --prefix src/client test -- --reporter=line` với Chrome và native tab capture — 9 bài qua trong 15,3 giây. Kiểm tra quyền độc lập, trạng thái tắt qua nối lại, chat live, chống trùng, tách workspace, lịch sử sau khi rời rồi vào lại, và các luồng media trước đó.
- Build .NET và frontend, lint, kiểm tra format và kiểm tra backlog/schema đều qua. Migration đã kiểm trên database thử nghiệm.
- Kiểm thử bổ sung xác nhận tải hơn 50 tin theo trang và tự gửi lại đúng một lần sau khi tải lại tab còn tin chờ. Sidebar rộng 320 px ở cửa sổ 1280×720. Hai workflow GitHub đã qua. [First classroom](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46693119047) · [Project contracts](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46693118838)
