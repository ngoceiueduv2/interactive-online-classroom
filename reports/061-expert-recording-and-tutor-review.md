# Phản hồi review về ghi hình và Reading Explorer Tutor

Đối chiếu bản review với luồng hiện tại, đặc tả của Google và các quyết định đã thống nhất với chủ dự án. Thay đổi theo hai nhóm để có thể kiểm tra hồi quy ghi hình độc lập với Tutor.

## Ghi hình

| Đề xuất trong review | Quyết định và lý do |
| --- | --- |
| Tách ghi đĩa và âm thanh khỏi vòng đời phòng | Tách `ClassroomAudioMixer` và `OpfsRecordingSpooler`. Mixer giữ một audio track ổn định khi đổi mic hoặc đầu vào. Spooler sở hữu hàng ghi OPFS có giới hạn tám khối chờ và 16 MiB kể cả khối đang ghi. Tách đường kết thúc encoder khỏi xử lý sự kiện `onstop` để mỗi lượt chỉ tháo nguồn một lần. |
| Chuẩn hóa phiên tải Drive | Mỗi lượt ghi liền mạch dùng một WebM. Mốc OPFS giữ khoảng 15 giây. Khối trung gian luôn là bội số 256 KiB. Chọn số khối theo dữ liệu đã có để màn hình tĩnh có thể gửi sớm. Hỏi Drive bằng `bytes */*` trước khi tiếp tục từ offset và giữ nhánh chốt theo kích thước đã xác minh. Một ngưỡng cố định 2–4 MiB sẽ kéo dài thời gian tới bản sao đầu tiên với màn hình ít đổi. |
| Thêm hai byte EBML khi cứu hộ và đợi 12 giờ | Giữ lệnh chốt thân rỗng theo kích thước Drive đã nhận, đã được xác minh trên Drive thật với WebM bị cắt đuôi. Chốt tự động khoảng 90 giây sau lần báo hoạt động cuối. Đóng trang có tín hiệu riêng và khoảng chờ ngắn hơn. Các mốc hiện tại giúp học sinh xem lại trong cùng buổi. |
| Admin có quyền xử lý bản ghi bị kẹt | Thêm **Thử chốt tệp** trong lịch sử Admin. Chặn yêu cầu khi phòng còn cùng lượt ghi hoặc máy giáo viên mới báo hoạt động. Tiến trình nền tái sử dụng quyền kiểm tra, ticket và phép xác nhận hiện có. Lịch sử có tải thủ công qua quyền phát nội bộ. |
| Đổi nguồn mặc định sang tab, thay preview sang Google Drive | Luồng sản phẩm dùng **Toàn màn hình** để ghi nội dung ngoài tab nếu giáo viên dạy từ ứng dụng khác. Khi mất nguồn, UI nhắc dùng nút Ghi hình để tiếp tục sau khi lưu. Trình phát đi qua quyền lớp để hỗ trợ tài khoản học sinh không có quyền cá nhân trực tiếp ở Drive. |
| Dọn bản nháp và chống tải tự động | Cloud xóa nháp khi có xác nhận đúng kích thước và giữ nháp có đuôi dài hơn để tải thủ công. Chế độ xuất local khẩn cấp dùng cơ chế đã có và các bài kiểm tra tương thích riêng. |

Các phần đề xuất còn lại gồm tách tiếp vòng đời điều phối và khôi phục thành các lớp nhỏ hơn, khôi phục từ trang chủ, cảnh báo quota trước khi ghi, quản lý giữ nháp 48 giờ và thử profile Chrome macOS. Ngưỡng quota chỉ phản ánh dung lượng ước tính, không xác định được chế độ ẩn danh. Khi review thay đổi tiếp, tách từng ranh giới theo lỗi tái hiện được và chạy trọn các ca quyền, đĩa đầy, đóng Chrome và rớt Drive.

[Quyết định chốt và khôi phục hiện hành](../docs/drive-recording-finalization.md) · [Giao thức tải Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads)

## Reading Explorer và cấu hình model

| Đề xuất trong review | Quyết định và lý do |
| --- | --- |
| Tutor cạnh trang sách | Đưa Tutor tự học vào cột bên cạnh trang, có thể đóng để trả lại chiều rộng. Hiện tên Unit, phần đọc, câu đang chọn, các thao tác ngắn và nút mở trang nguồn. Chiều rộng nhỏ dùng ngăn phủ. Gợi ý cũ thu lại khi Tutor mở để hai giao diện không chồng lên nút Hỏi. |
| Ngữ cảnh xuyên trang | Backend chọn đúng phần Reading A/B theo manifest và bổ sung tóm lược đã biên soạn, mục tiêu trang và gợi mở đúng bài đang chọn. Prompt phân biệt ý chính, chi tiết, quy chiếu, từ trong ngữ cảnh và suy luận. Trình đọc cho mở lại trang nguồn để đối chiếu. |
| Kiểm tra key, chọn model và chuyển khi lỗi hạn mức | Dùng `models.list` với header `x-goog-api-key`, lọc `generateContent` theo cấu hình triển khai và lưu lựa chọn trên máy. Mặc định ưu tiên Gemini 4 Hydrogen, Gemini 3.8 Flash và Gemini 3.5 Flash-Lite khi môi trường đủ điều kiện. Mỗi lượt tự động có thể dùng model kế tiếp, model vừa lỗi được hoãn thử lại 60 giây. Hiển thị model thực tế đã trả lời. |
| Gửi toàn văn, ảnh trang và nội dung bài làm cho Gemini | Corpus v9 hiện cung cấp tóm lược đã biên soạn. Chưa có tập đoạn A/B/C được duyệt theo từng trang hoặc quyền gửi ảnh và văn bản thương mại ra ngoài đã được xác nhận trong dự án. Payload tiếp tục dùng ngữ cảnh đã biên soạn, quyền tự học và điều kiện triển khai hiện hành. |

Các phần đề xuất còn lại gồm hội thoại tự do nhiều lượt, giọng nói, trích dẫn neo vùng đoạn chính xác, câu hỏi tiếp theo do model sinh và duyệt dữ liệu đầy đủ theo Unit. Nhận dạng giọng nói và gửi ảnh/trang nguyên bản là luồng dữ liệu mới. Cổng phát hành Gemini của dự án vẫn yêu cầu môi trường đủ điều kiện. Tutor biên soạn dùng được trong chế độ tự học của lớp.

[Thiết kế Tutor hiện hành](../docs/english-tutor-design.md) · [Danh mục model](https://aistudio.google.com/docs/models) · [Gemini models.list](https://aistudio.google.com/api-reference/models) · [Điều khoản Gemini](https://aistudio.google.com/docs/terms#age-requirements)

## Cổng kiểm thử

Các ca ghi hình và Tutor nằm trong hai bộ riêng. Bộ ghi hình giữ ca phát WebM có âm thanh, lỗi worker, rớt mạng, đổi máy, giới hạn kích thước, quyền xem và điều khiển Admin. Bộ Tutor giữ ca chặn theo hiện diện giáo viên, kiểm tra bài đã lưu và chuyển model, cùng ca mở ngữ cảnh từ package Reading Explorer 1 v9 riêng.

| Môi trường | Bằng chứng |
| --- | --- |
| Drive giả lập | Sáu ca Chrome qua, gồm khôi phục sau F5, mất mạng, đóng tab, bật ghi và thử chốt từ Admin. Ca ngắt riêng đường tải được chạy lại với ba mốc OPFS liên tiếp trong lúc phòng vẫn đang hoạt động. Các PUT tiếp theo đúng bội số 256 KiB. Tổng byte tệp đã chốt khớp tổng gửi cuối. |
| Drive thật, MariaDB cô lập | Một ca giả lập tắt máy qua. Học sinh xem được video thật từ phần Drive đã nhận. Hồ sơ Chrome giáo viên thứ hai ghi tiếp một tệp khác trong cùng lịch sử. |
| Recorder local và quyền tự học | Ba ca hồi quy recorder qua. Ca âm thanh và worker bị treo qua khi chạy riêng sau một lần Chromium đóng test sớm. Hai ca kiểm tra bài tự học và chặn gọi trực tiếp khi giáo viên đang có mặt hoặc còn giữ ghế đều qua. |
| Tutor trên Chrome | Cấu hình key chỉ gọi danh mục, giữ key trong trình duyệt và chuyển model khi gặp 429. Trên package riêng Reading Explorer 1 v9, Chrome chọn câu đã xác định, mở ngăn đọc và gửi đúng tóm lược Reading 1A đến endpoint Gemini giả lập. Nút nguồn mở lại trang tương ứng. |
| Build và hợp đồng | Vite/TypeScript, ESLint, Prettier, .NET, TutorProviderProbe và check_project.py qua. Bản build .NET có 0 warning và 0 error. |

```powershell
npm --prefix src/client run build
npm --prefix src/client run lint
npm --prefix src/client run format:check
dotnet build src/server/ILW.Api/ILW.Api.csproj
dotnet run --project tests/TutorProviderProbe/TutorProviderProbe.csproj
python scripts/check_project.py
npm --prefix src/client test -- tutor-reading-explorer
npm --prefix src/client test -- recording-resilience
```
