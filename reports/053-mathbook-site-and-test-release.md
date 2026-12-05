# MathBook English và bản thử Plesk

ILW-057 hoàn thành phần giao diện và nghiệm thu gói thử tách biệt. Bước nghiệm thu IIS, dữ liệu cũ và tài khoản OAuth Production thuộc lượt kiểm tra trên host thật. [Lịch sử `main`](https://github.com/ngoceiueduv2/interactive-online-classroom/commits/main/) · [CI](https://github.com/ngoceiueduv2/interactive-online-classroom/actions)

## Trải nghiệm đã cập nhật

- Trang chủ mô tả lớp tiếng Anh 1–1, học trên sách tương tác, lưu tiến độ và ôn tập. Logo quyển sách mở kết hợp bong bóng thoại. Trang chủ, Quyền riêng tư và Điều khoản trả HTML đầy đủ từ ASP.NET Core. Ba trang có canonical, Open Graph, `robots.txt`, `sitemap.xml` và JSON-LD `WebSite`/`Organization` ở trang chủ. `/admin`, `/room`, API và URL tài liệu có `X-Robots-Tag: noindex`. [Dữ liệu tổ chức](https://developers.google.com/search/docs/appearance/structured-data/organization) · [Hướng dẫn tìm kiếm có AI](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- `/admin` phân biệt lớp đang học và lớp đã lưu. Bảng hiển thị lớp, giáo viên, học sinh, tài liệu chính và trạng thái link, cùng nhóm thao tác. Tìm kiếm và xóa lọc ở đầu bảng. Khu vực chính rộng 1.396 px trên viewport 1.600 px. Bốn trang thử ở 1.600 px và 390 px đều vừa chiều ngang. Bảng quản trị cuộn riêng khi chật.
- Quyền riêng tư và Điều khoản phản ánh luồng đăng nhập, dữ liệu lớp, bản tạm cục bộ, quyền ghi và phát lại, xóa bản ghi và cách yêu cầu thực hiện quyền dữ liệu. Bản tiếng Anh tóm tắt các phần trọng yếu. Chủ vận hành cần xác nhận tên pháp lý, thời hạn lưu hồ sơ học tập, đầu mối thực hiện quyền và quy trình chấp thuận ghi hình trước khi sử dụng cho học sinh thật. [Luật 91/2025/QH15](https://vanban.chinhphu.vn/?classid=1&docid=214590&pageid=27160&typegroup=) · [Nghị định 356/2025/NĐ-CP](https://vanban.chinhphu.vn/?docid=216387&pageid=27160) · [Chính sách dữ liệu Google API](https://developers.google.com/terms/api-services-user-data-policy)

## Bằng chứng phát hành

- `deploy/build-release.ps1 -ServerTestConfigPath <cấu hình thử riêng>` đã hoàn thành `npm ci`, build Vite, restore khóa phiên bản và `dotnet publish` Release. ZIP thử khoảng 5,64 MiB, chứa cấu hình kết nối thật và ở thư mục riêng ngoài Git. Gói cập nhật thường giữ các file cấu hình site, thư mục dữ liệu và khóa Data Protection. [Hướng dẫn Plesk](../deploy/english.mathbook.vn/README.md) · [Kết quả kiểm tra ghi đè và migration](052-safe-plesk-update.md)
- Giải nén ZIP thử vào thư mục độc lập, chạy HTTPS với môi trường `Production`, đổi đích DB sang MariaDB thử nghiệm. `/health/ready` trả 200. URL file cấu hình trả 404. Ba ca Playwright đạt trên Chrome gồm trang công khai khi tắt JavaScript, tạo hồ sơ và đọc lại hai link lớp sau tải lại, lưu bản ghi Google Drive thật rồi khôi phục upload sau F5 và phát qua HTTP 206. Kiểm tra được OAuth, quyền thư mục và quota bằng chính cấu hình Drive thử đóng trong ZIP. Dùng WebM và hồ sơ tổng hợp. [Ca kiểm thử](../src/client/tests/e2e/classroom.spec.ts)
- `npm --prefix src/client run lint`, `npm --prefix src/client run format:check`, `dotnet run --project tests/TutorProviderProbe/TutorProviderProbe.csproj`, kiểm tra cấu trúc dự án và tám ca Python đạt. Probe dùng provider Gemini giả lập để kiểm tra mặc định tắt, xử lý quota, xác thực request và hợp đồng phản hồi.
- GitHub Actions ở bản mã `943ffc6` đạt 36 ca lớp học, bỏ qua 3 ca điều kiện, rồi chạy đạt riêng cả hai ca Drive giả lập gồm checkpoint và cấp lại quyền. Kiểm tra cấu trúc dự án cũng đạt. [CI lớp học](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/47552099066) · [CI contracts](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/47552099101)
- Ba ca Playwright bổ sung trên bản giải nén đạt với nội dung tổng hợp. Các ca kiểm tra tải video khi mở, từ chối yêu cầu gợi ý khi giáo viên có ghế, và ràng buộc xem lời giải với phiên bản bài làm đã lưu. Sổ ôn và bằng chứng tiến độ tiếp tục dùng MariaDB.
- ZIP phát hành chỉ chứa tài liệu mẫu tổng hợp. Dùng thư mục nội dung local của bản giải nén để xác nhận danh mục chỉ hiện KET v11 và Reading Explorer 1 v7, đủ 330 trang theo manifest, hai sách gắn được vào cùng lớp, rubric trả 404 khi đọc bằng URL, và video Reading Explorer mở trong Chrome ở 640 px với luồng Range trả 206. Nội dung hai sách dùng khoảng 1.052 MiB. Quyền sử dụng và kiểm soát URL theo lớp cần được xác nhận trước khi đưa các gói sách lên Internet. [Quy trình chuẩn bị nội dung](../docs/book-package-workflow.md)
- Reading Explorer trang 10B đánh dấu nhóm trả lời thiếu và chấm 3/3 với chữ hoa, khoảng trắng dư, dấu phẩy và chấm phẩy. Bài viết mở ở trang 17 chuyển sang trạng thái chờ nhận xét thủ công.

## Trạng thái tính năng

| Phạm vi | Kết quả và phần còn lại |
| --- | --- |
| ILW-045, ILW-051–055 | Ghi OPFS, tải Drive, checkpoint, playback, duy trì và quản trị đã có code. Đường chính qua Drive thật đạt trên bản giải nén. Cần thử trên host với quyền màn hình và mic thật, kiểm tra lại phát lại và làm sạch dữ liệu. |
| ILW-046 | Trình đọc, gắn sách, tra mục lục và video theo trang đã có code. Hai bản hiện tại là KET v11 và Reading Explorer 1 v7. Các phiên bản cũ vẫn cần tệp tương ứng cho lớp đã gắn. |
| ILW-047–049 | Mở lời giải theo điều kiện khi tự học, khoá với giáo viên, sổ ôn và báo cáo tiến độ đã có. Gemini kiểm tra bằng fixture. Luồng học sinh dùng Tutor biên soạn vì điều khoản hiện hành giới hạn Gemini Developer API trong ứng dụng hướng đến người dưới 18 tuổi. [Điều khoản Gemini](https://aistudio.google.com/docs/terms#age-requirements) |
| ILW-050 | Schema, kiểm tra corpus và pilot Unit 1 Reading Explorer 1 đã có. Còn soạn, duyệt ngữ liệu Tutor các Unit sau và KET. [Chi tiết triển khai Tutor](048-tutor-implementation.md) |
| Nghiệm thu production | Kiểm tra công khai trên host đang trả `/health/live` 200 và `/health/ready` 503. Chưa kiểm tra cấu hình IIS, admin và DB thật qua phiên xác thực. Chưa hoàn thành ca 90 phút trên thiết bị thật và kiểm tra TURN từ host đích. |

## Tài sản giao diện

- `src/client/public/brand/mathbook-mark.png` 256 × 256, khoảng 32 KiB. Prompt ImageGen yêu cầu biểu tượng sách mở xanh đậm có trang phải tạo thành bong bóng thoại và một chấm vàng, nền trong suốt, không có chữ.
- `src/client/public/brand/study-session.webp` 1.200 × 900, khoảng 120 KiB. Prompt ImageGen yêu cầu ảnh lớp 1–1 của người học Việt Nam và một gia sư, bàn gỗ có sách vở, ánh sáng cửa sổ, màu kem và xanh đậm, bố cục 4:3, không có logo hoặc chữ đọc được.
