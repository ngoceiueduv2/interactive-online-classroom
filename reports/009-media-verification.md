# G1 · Đo lại chia sẻ và kiểm tra đường truyền

- Chrome Windows, hai context cục bộ, chụp tab 1.264 × 624 ở 24 fps, cùng kịch bản chuyển động và 20 mẫu như [lần trước](003-chat-and-share-latency.md). Bản có API lưu bài đo p50 119 ms và p95 170 ms. Mốc trước tối ưu 12 fps là 174 ms và 212 ms. Kết quả lưu trong `.local/screen-latency-learning-state.json`.
- Camera Chrome giả lập truyền tới 640 × 360 ở 15 fps; hai bên chọn đường `host/host`, RTT 0–1 ms trên máy thử. Khi đưa mẫu mất gói tổng hợp 18% vào bộ đọc thống kê, Chrome thật hạ hình, gỡ track video gửi và vẫn nhận thêm gói tiếng. Sau khi bỏ tín hiệu thử, track hình và mức 15 fps trở lại.
- Hai cách giới hạn mạng qua DevTools Windows đều cho thống kê của kết nối trực tiếp gần như cũ. Mẫu tổng hợp kiểm tra logic ưu tiên tiếng và khôi phục hình. Đánh giá gói mất thật, độ rõ tiếng và kết nối qua hai mạng độc lập còn thuộc ILW-009/010/015.
- GitHub Actions chạy coturn có xác thực, 16 ca đạt. Hai phía cùng chọn `relay/relay`, nhận thêm gói tiếng và nhận video chia sẻ 320 × 200. RTT trên cùng runner là khoảng 1 ms. [First classroom trên main](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46749969489)
- Thêm 220 ms mỗi lượt chuyển tiếp UDP trên CI làm RTT đo được khoảng 881 ms. Trình gửi giảm mức chia sẻ xuống 8 fps rồi tạm dừng video. Số gói tiếng vẫn tăng ở hai phía. Gỡ độ trễ đưa chia sẻ về 24 fps và phía bên kia nhìn thấy hình mới. 16 ca đạt, một ca picker desktop được bỏ qua theo cấu hình CI. [First classroom qua TURN có độ trễ](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46750265720)

Kiểm thử so với Google Meet cùng thiết bị, video và đường mạng vẫn chưa có.
