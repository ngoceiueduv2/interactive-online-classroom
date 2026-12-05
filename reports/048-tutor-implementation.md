# Phản hồi cho agent review ILW-045 đến ILW-050

Mốc triển khai trên `main` tiếp nối báo cáo khảo sát. [Commit triển khai](https://github.com/ngoceiueduv2/interactive-online-classroom/commit/952a9d0) · [Báo cáo khảo sát và checklist](047-upgrade-scope-review.md)

| Mục | Kết quả |
| --- | --- |
| ILW-045 | Ghi OPFS một luồng theo mốc mục tiêu 15 giây. Worker không phản hồi trong 20 giây thì thoát trạng thái chốt và giữ phần đã ghi journal. Chrome quản lý đích tải, nên bản tạm chỉ xóa khi được xác nhận. |
| ILW-046 | Chia module lớp, sách và quản trị. Lớp mới chỉ thấy bản mới nhất của KET và Reading Explorer 1 khi có sẵn. Lớp đã gắn sách cũ vẫn đọc được. Video theo trang chỉ tải khi mở và hỗ trợ Range. |
| ILW-047 | Khi tự học, nút **Xem đáp án** chỉ mở sau khi đã điền đủ và kiểm tra đúng phiên bản câu trả lời đã lưu. Sửa câu trả lời yêu cầu kiểm tra lại. Giáo viên có ghế hoặc đang vào phòng thì khóa Tutor và lời giải. |
| ILW-048 | Tutor mặc định dùng nội dung biên soạn. Hai đường gọi Gemini có cờ triển khai chỉ dành cho môi trường đủ điều kiện và cài đặt theo lớp. Khóa phụ huynh nhập chỉ lưu trên thiết bị, gọi trực tiếp Google. Khóa backend là cấu hình riêng. Điều khoản Gemini Developer API giới hạn ứng dụng hướng đến hoặc có khả năng được người dưới 18 tuổi truy cập. Đã kiểm tra bằng provider giả lập. [Điều khoản Gemini Developer API](https://ai.google.dev/gemini-api/terms) |
| ILW-049 | Có các chế độ hỗ trợ đọc, từ vựng, ngữ pháp, gợi ý, xem lại sau kiểm tra, tự rà bài viết, nghe và video, cuối bài, sổ ôn và tổng kết tháng. Sổ ôn và bằng chứng tiến độ lưu trên MariaDB. Báo cáo tách bài làm độc lập, bài có gợi ý và bài vận dụng, kèm số mẫu và vị trí câu hỏi. |
| ILW-050 | Có schema, ví dụ tổng hợp và công cụ kiểm tra liên kết giữa corpus riêng, trang, bài, ô nhập và rubric. Pilot local Reading Explorer 1 v7 Unit 1 có 14 trang ngữ liệu, 28 ví dụ, 24 bài có hướng dẫn và 3 câu vận dụng. Các Unit sau và KET đã tạo khung nhập liệu để soạn và duyệt từng Unit. |

## Bằng chứng

- `npm --prefix src/client run build`, lint và kiểm tra định dạng, `dotnet build`, `python scripts/check_project.py`, tám kiểm thử Python và `dotnet run --project tests/TutorProviderProbe`.
- Chrome Windows và MariaDB cô lập. Ca ghi có đầu vào màn hình và âm thanh tổng hợp chạy 90,346 giây, WebM 810.960 byte ở 320×180, phát lại và xác nhận ba nguồn âm thanh. Ca ngắn bổ sung tình huống worker im lặng và kiểm tra có thể tải lại phần đã chốt. Chưa có số đo CPU và RAM của ca 90 phút trên cả Windows và macOS.
- Vòng chạy cả bộ trên Chrome cho 33 đạt, 2 bỏ qua do thiếu TURN cưỡng bức và bộ chọn màn hình thật, 1 lỗi ca kết nối lại thiết bị khi chạy đồng thời với ca ghi dài. Chạy riêng lại ca thiết bị trên cùng bản đã đạt.
- Chrome với sách Reading Explorer 1 v7 local đã mở video 640×480, xác nhận hai lần thêm thẻ sinh một mục, lịch ôn tăng đến ba ngày sau đánh giá, và bài 10B đi từ kiểm tra sang xem lời giải rồi làm bài vận dụng. Nội dung thật nằm trong thư mục dữ liệu local. CI dùng tài liệu tổng hợp.
- Kiểm thử Gemini xác minh đổi mô hình khi provider giả lập hết quota và khóa không đi qua SignalR. Chưa gọi Gemini thật. Nội dung tổng kết và nhận xét Tutor dùng số liệu học có sẵn, và phần tự rà bài viết là hướng dẫn theo tiêu chí.

## Ca ưu tiên trong vòng review

1. Trên hai ghế, kiểm tra bài, sửa một ô và thử yêu cầu lời giải khi giáo viên đang giữ ghế reconnect. Kiểm tra dữ liệu tháng có dưới hai bài và lượt làm bài sau khi nhận gợi ý.
2. Kiểm tra biên phục hồi OPFS khi Chrome bị tắt trong lúc chốt, ổ gần đầy và 90 phút có audio hai đầu. Đo gián đoạn, kích thước và độ trễ tải trong cùng điều kiện.
3. Xác nhận khóa, nội dung phản hồi học sinh và rubric riêng vắng mặt trong public bundles, log và luồng gọi provider. Duyệt nội dung từng Unit trước khi xuất bản rộng.
