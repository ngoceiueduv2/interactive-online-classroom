# Đợt áp dụng đề xuất về lưu video và tự học

Đợt này ưu tiên đường ghi cục bộ, phát video bài học và một gợi ý tự học có kiểm tra quyền. Môi trường kiểm thử là Chrome 158 trên Windows và MariaDB 11.4.12, dùng các lớp và tài khoản thử nghiệm riêng.

Đối chiếu toàn bộ ILW-045 đến ILW-050 và phần cần kiểm tra tiếp nằm trong [báo cáo phản hồi review](047-upgrade-scope-review.md).

## Lưu bản ghi

- **Ghi hình** mở thẳng bộ chọn toàn màn hình của Chrome. Một worker ghi WebM vào OPFS và lưu mốc đã ghi sau từng đoạn. Chu kỳ yêu cầu 15 giây. Hàng đợi ứng dụng giới hạn 16 MiB và tám đoạn đang chờ.
- **Dừng ghi**, **Rời phòng** hoặc kết thúc quyền quay làm Chrome yêu cầu tải xuống tệp WebM theo tên lớp, người tham gia, thời điểm và vai trò. Mất kết nối tín hiệu vẫn giữ lượt ghi cục bộ. Khi bật tiếng hệ thống thì phối với mic. Nếu Chrome không cấp tiếng hệ thống thì phối mic, tiếng người học cùng và âm thanh bài học.
- Khi vào lại lớp sau crash, ứng dụng tự yêu cầu tải một bản tạm đang chờ của đúng lớp và vai trò. Cùng một bản chỉ tự yêu cầu lại nếu chưa ghi được dấu yêu cầu trước đó. Bản tạm còn trên thiết bị để tải lại hoặc xóa sau khi đã mở được tệp tải về.
- Chu kỳ 15 giây là mục tiêu của MediaRecorder. Chrome có thể giao đoạn muộn và trang web chỉ biết đã yêu cầu tải. Quyết định giữ bản tạm tránh mất bản ghi khi Chrome chặn tải, hỏi vị trí lưu hoặc người dùng hủy. [Luồng và giới hạn lưu](../docs/media-recording.md) · [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event) · [HTML download](https://developer.mozilla.org/en-US/docs/Web/API/HTMLAnchorElement/download)

## Video bài học và gợi ý tự học

- Bản local Reading Explorer 1 v7 có 176 trang, 882 trường, 225 cụm kiểm tra, 24 MP3 và 12 MP4. Dùng cửa sổ video nổi để xem và nhập ngay trên các trang bài tập. Hai trang liền nhau dùng chung clip giữ cùng trình phát. HTTP Range cho phép Chrome tải phần video cần thiết. [Hướng dẫn gắn v7](../docs/reading-explorer-1-plan.md)
- Bài 10B có một gợi ý song ngữ về phương pháp phân loại. Máy chủ trả gợi ý qua kết nối của học sinh đã vào phòng, khóa khi giáo viên có mặt hoặc đang trong khoảng giữ ghế kết nối lại. Triển khai này dùng nội dung soạn sẵn và giữ kế hoạch Tutor theo kịch bản trong tài liệu thiết kế. [Thiết kế Tutor](../docs/english-tutor-design.md)

## Các đề xuất được điều chỉnh

- Dùng tiếp journal mốc byte nối tiếp hiện có để các bản ghi từ phiên bản cũ còn đọc được. Bản tạm giữ đến khi người dùng xác nhận xóa. Thư mục tải thực tế theo cài đặt Chrome.
- Tách thành phần phát video, trích âm thanh và gợi ý theo luồng mới. ESLint kiểm tra Promise ở callback và truy vấn sẵn sàng xác minh lược đồ trên tập kết quả rỗng.
- Gemini Developer API giới hạn ứng dụng có thể được người dưới 18 tuổi truy cập. Gợi ý soạn sẵn dùng được cho nhóm học sinh này. Tích hợp AI sau cần dịch vụ phù hợp với đối tượng lớp. Phương án giữ khóa do phụ huynh cài trong trình duyệt vẫn là ranh giới của thiết kế dành cho môi trường đủ điều kiện. [Điều khoản Gemini API](https://ai.google.dev/gemini-api/terms)

## Kết quả kiểm thử

- **Ghi hình và quyền tự học.** Năm ca Playwright đạt trên hai ngữ cảnh Chrome. Xác minh tệp đã tải bằng cách phát lại khung hình và kiểm tra các âm tổng hợp. Ca ghi hình chạy đủ 90,4 giây với chu kỳ 15 giây, mẫu 320 × 180 nặng 810.960 byte. Mẫu đo xác nhận đường ghi và phát lại với nội dung tổng hợp. Độ rõ trên màn hình thật và mức sử dụng tài nguyên của buổi 90 phút cần số đo riêng.
- **Khôi phục.** Ca trình duyệt dùng `Page.crash`, vào lại đúng vai trò, phát bản tự lưu, tải lại bằng liên kết và xác nhận không tự yêu cầu lại cùng bản. Bộ ca cũng kiểm tra Dừng, Rời phòng, nguồn màn hình kết thúc, mất tín hiệu, lỗi ghi và tràn hàng chờ.
- **Bài học.** Cả 12 clip v7 phát được ở 640 × 480 và từng clip nhận phản hồi `206 Partial Content`. Ca hai ghế thử gợi ý khi học sinh ở một mình, khi giáo viên vào và khi ghế giáo viên đang được giữ. Bốn ca hồi quy PDF, ảnh, SVG, audio đồng bộ và kiểm tra bài đã đạt.
- **Chrome Headless Shell 159.** Ba ca ghi hình, phát video theo yêu cầu và từ chối gợi ý khi có giáo viên đều đạt.
- **Cổng dự án.** `dotnet build --no-restore`, Vite build, ESLint, Prettier, `scripts/check_project.py`, đối chiếu fixture PDF và bảy ca Python cho gói bài đều đạt. V7 và MP4 của sách được kiểm tra trong thư mục local. Fixture MP4 tổng hợp dành cho CI dài chưa tới một giây.
