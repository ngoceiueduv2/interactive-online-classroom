# Review độc lập: học bài, ghi hình và lưu Drive

- Mốc: review kiến trúc độc lập tại commit `1899d97`. Bỏ qua `src/pedagogy-demo`.
- Trạng thái: **đã review, chưa sửa code**. Báo cáo gồm phát hiện, giải pháp đề xuất và thứ tự sửa.
- Phương pháp: đọc tài liệu, đọc code client và server. Bốn góc nhìn độc lập: ghi hình phía trình duyệt, ghi hình phía máy chủ/Drive, WebRTC và mạng chậm, học bài và người dùng không rành kỹ thuật. Các phát hiện quan trọng đã được đối chiếu lại trực tiếp với dòng code.

## Kết luận ngắn

Phần nền tảng chắc chắn:
- Dữ liệu bài làm được ghi vào MariaDB trước khi báo đã lưu.
- Video đi thẳng từ Chrome lên Drive, máy chủ không phải trung chuyển.
- Quyền xem bản ghi được kiểm tra chặt.
- Đàm phán WebRTC đúng.

Tuy vậy, **ghi hình lên Drive chưa đủ tin cậy trên mạng thật**. Nguyên nhân là chính sách chốt tệp và cơ chế tạm dừng, không phải lỗi lẻ tẻ:

1. Máy chủ chốt tệp Drive theo số byte Drive đã nhận. Máy chủ không biết máy giáo viên còn giữ bao nhiêu dữ liệu chưa gửi. Khi đã chốt, Drive không cho nối thêm, nên bản trên Drive **bị cụt vĩnh viễn**. Lượt chạy 50 phút đầu tiên với Drive thật đã xảy ra đúng như vậy: máy ghi 294.873.149 byte, Drive chỉ chốt 81 MiB ([062](062-recording-resilience-v2.md), dòng 37). Lượt chạy lại "đạt" dùng Drive giả lập trên cùng máy, mạng không bị giới hạn, nên không thể tái hiện lỗi này.
2. Bộ điều tiết tải lên thường gửi chậm hơn tốc độ ghi trên Wi-Fi đông người hoặc 4G. Phần chờ gửi tăng dần trong buổi, sau đó rơi vào lỗi số 1 khi giáo viên đóng tab.
3. Chỉ cần SignalR chập chờn vài giây ở bất kỳ phía nào, bản ghi đã **tạm dừng**, dù cuộc gọi P2P vẫn thông. Nếu tự nối lại thất bại sau khoảng 27 giây, bản ghi dừng cho tới khi có người bấm "Kết nối lại".
4. Có những nhánh **xóa bản ghi đã có trên Drive**: vượt 800 MB mỗi buổi, hoặc lượt ghi chưa chốt quá 4 giờ, kể cả khi OAuth chỉ tạm hỏng.

Các lần sửa trước chủ yếu vá triệu chứng như nhịp gửi, mã 308 hay heartbeat. Cần đổi **nguyên tắc**: _chưa đủ dữ liệu thì không chốt, không xóa dữ liệu đã ghi, ghi hình không phụ thuộc kết nối điều khiển_.

## Kiểm thử đã chạy trong lượt review

| Lệnh | Kết quả |
|---|---|
| `npm --prefix src/client run typecheck` | Qua (exit 0) |
| `npm --prefix src/client run lint` | Qua (exit 0) |
| `dotnet build src/server/ILW.Api/ILW.Api.csproj --no-restore` | Qua, 0 warning, 0 error |
| Playwright e2e, ghi hình trên máy thật, uplink giới hạn | **Chưa chạy**: cần MariaDB thử nghiệm, Drive giả lập hoặc thật và hai máy. Mọi kết luận về băng thông dưới đây là tính toán từ code và số đo 295 MB/50 phút, chưa phải số đo mới. |

## A. Ghi hình và Google Drive

| # | Mức | Phát hiện (bằng chứng) | Ảnh hưởng tới người dùng | Giải pháp |
|---|---|---|---|---|
| A1 | Nghiêm trọng | Heartbeat và tín hiệu đóng trang chỉ gửi `confirmed`, tức byte Drive đã nhận ([DriveChunkUploader.ts](../src/client/src/features/recording/DriveChunkUploader.ts#L318-L348)). Tiến trình nền chốt đúng offset Drive sau 12 giây (đóng tab) hoặc 90 giây (không có heartbeat) ([RecordingLibrary.cs](../src/server/ILW.Api/RecordingLibrary.cs#L256-L300)). Trong lúc gửi nốt sau giờ học, `sync()` không gửi heartbeat, nên máy chủ có thể chốt ngay giữa lúc đang gửi. | Video trên Drive thiếu phần cuối buổi, có thể thiếu hàng chục phút. Học sinh xem bản cụt. Phần còn lại chỉ tải được thủ công từ đúng máy và đúng hồ sơ Chrome của giáo viên. | Client gửi thêm `localBytes` và cờ "đã đóng journal" trong heartbeat và close, và gửi heartbeat cả lúc gửi nốt. Máy chủ chỉ chốt ngay khi Drive ≥ `localBytes`. Nếu còn thiếu thì chờ máy giáo viên gửi tiếp, có hạn cấu hình được, rồi mới chốt phần đã có và gắn nhãn "thiếu phần cuối". Cần một cột mới (`local_bytes`), phải được chủ dự án duyệt migration. |
| A2 | Nghiêm trọng | Chế độ Drive không cảnh báo khi đóng trang: `confirmLeaving` chỉ đăng ký cho chế độ local ([LocalRecorder.ts](../src/client/src/features/recording/LocalRecorder.ts#L440)). Sau "Rời phòng", trang chỉ hiện dòng chữ nhỏ "Đang đồng bộ…", không có phần trăm và thời gian còn lại. | Giáo viên không rành kỹ thuật thường đóng tab ngay sau buổi học, gặp đúng lỗi A1. | Bật cảnh báo trước khi rời trang khi còn dữ liệu chưa lên Drive. Sau giờ học hiện bảng lớn: "Đang lưu bản ghi lên Drive 62% · còn khoảng 3 phút · đừng đóng trang", xong thì chuyển sang "Đã lưu xong, có thể đóng". Khi mở lại link giáo viên, tự gửi tiếp ngay, không cần bấm Vào phòng. |
| A3 | Nghiêm trọng | `paired` lấy từ presence máy chủ (`teacherOnline && studentOnline`) ([Classroom.ts](../src/client/src/features/classroom/Classroom.ts#L678-L689)). SignalR mất kết nối ở bất kỳ phía nào thì `setPaired(false)` → `MediaRecorder.pause()` ([LocalRecorder.ts](../src/client/src/features/recording/LocalRecorder.ts#L248-L311)). Lịch tự nối lại `[0,1,2,4,8,12]` giây rồi bỏ cuộc, sau đó phải bấm "Kết nối lại". | Buổi học vẫn diễn ra qua P2P nhưng bản ghi bỏ trống từ vài giây tới không giới hạn, và giáo viên thường không để ý. | Sau khi đã bắt đầu, chỉ tạm dừng khi học sinh vắng thật: quá 25–60 giây **và** media không còn kết nối. Không bao giờ dừng vì SignalR của chính giáo viên. Tự nối lại vô hạn với backoff tối đa 10–30 giây, và nối lại ngay khi có sự kiện `online` hoặc tab hiện lại. |
| A4 | Cao | Bộ điều tiết dùng khoảng nghỉ cố định: 400 ms (tốt), 4 giây (thiếu số liệu, đang chia sẻ màn hình hoặc RTT 180–300 ms), dừng từ 12 giây (mất gói ≥ 3% theo một mẫu RTCP) ([RecordingUploadPacer.ts](../src/client/src/features/recording/RecordingUploadPacer.ts)). Tốc độ ghi đo được khoảng 98 KB/s, tức 295 MB/50 phút. Ở trạng thái 4 giây, trần lý thuyết khoảng 128 KB/s; với độ trễ thật của Drive còn khoảng 64–93 KB/s ở uplink 1–5 Mbps, tức chậm hơn tốc độ ghi. Mỗi PUT 512 KiB làm đầy uplink, kéo RTT lên và tự đẩy bộ điều tiết sang trạng thái chậm. | Trên 4G hoặc Wi-Fi đông người, sau 50–90 phút có thể còn 70–330 MB chưa gửi, gây ra A1 và A2. | Điều tiết theo **tốc độ** (token bucket) với mục tiêu khoảng 1,3 lần tốc độ ghi thực đo. Dùng số liệu làm mượt (EWMA ≥ 10 giây) và bỏ mẫu RTT đo trong lúc PUT của chính mình đang chạy. Chỉ dừng khi nghẽn kéo dài, và không dừng quá 30 giây liên tục. |
| A5 | Cao | Sau giờ học, PUT 8 MiB với giới hạn 30 giây ([DriveChunkUploader.ts](../src/client/src/features/recording/DriveChunkUploader.ts#L23), [L283-L295](../src/client/src/features/recording/DriveChunkUploader.ts#L283-L295)) cần uplink > 2,2 Mbps. Mạng chậm hơn sẽ bị hủy lặp lại. | Gửi nốt rất chậm hoặc không xong, gây ra A1. | Chọn kích thước khối theo băng thông đo được, mục tiêu khoảng 10 giây mỗi PUT. Thời gian chờ tỉ lệ với kích thước khối. |
| A6 | Cao | Máy chủ **xóa tệp đã có trên Drive** trong ba trường hợp. (1) Tổng một buổi vượt 800 MB, kể cả buổi gộp do nối lại trong 10 phút ([RecordingLibrary.cs](../src/server/ILW.Api/RecordingLibrary.cs#L182-L194)). (2) Lượt ghi chưa chốt quá 4 giờ bị dọn kèm xóa tệp ([RecordingLibrary.cs](../src/server/ILW.Api/RecordingLibrary.cs#L393-L425)). Nếu OAuth hỏng hơn 4 giờ (OAuth ở chế độ Testing hết hạn sau 7 ngày), tệp đã chốt trên Drive vẫn bị xóa khi OAuth phục hồi. (3) Tệp vượt giới hạn tệp. | Mất bản ghi đã quay xong. | Không xóa dữ liệu đã ghi vì giới hạn hay thời gian. Kiểm tra giới hạn khi cấp phiên tải; vượt thì vẫn công bố và gắn cờ. Dọn sau 4 giờ chỉ áp dụng cho phiên hết hạn hoặc offset 0. Khi thiếu OAuth thì để trạng thái "chờ cấp quyền". |
| A7 | Cao | Tiến trình nền chỉ bắt một số loại exception ([RecordingEndpoints.cs](../src/server/ILW.Api/RecordingEndpoints.cs#L297-L303)). `InvalidDataException`, `InvalidOperationException` hay `KeyNotFoundException` phát sinh từ Drive store có thể dừng cả host (mặc định của .NET là StopHost). | Mọi lớp đang học bị ngắt. Có thể khởi động lại liên tục nếu cùng một bản ghi lỗi. | Bọc try/catch cho từng bản ghi, thêm catch-all có log loại lỗi, chuyển bản ghi lỗi sang trạng thái riêng. |
| A8 | Trung bình | Một tệp tối đa 600 MB ([RecordingPolicy.cs](../src/server/ILW.Api/RecordingPolicy.cs#L14)), tương đương khoảng 105 phút. Khi chạm mức, bộ ghi tự dừng mà không ghi tiếp ([LocalRecorder.ts](../src/client/src/features/recording/LocalRecorder.ts#L735-L738)). | Buổi dài mất đoạn cuối, giáo viên không biết. | Ở khoảng 90% giới hạn, tự sang tệp mới trên cùng nguồn màn hình (MediaRecorder mới, phiên tải mới). Cơ chế nhiều phần đã có sẵn. |
| A9 | Trung bình | Trên IIS/Plesk, tiến trình nền chỉ chạy khi app pool còn sống. Lúc gửi nốt từ Chrome lên Drive không có request nào tới máy chủ. | Tệp có thể chậm chốt hoặc chậm dọn. | Đặt idle timeout = 0 / AlwaysRunning, hoặc ping `/health/live` mỗi 1–5 phút. |
| A10 | Trung bình | WebM do MediaRecorder tạo không có Duration và Cues (chỉ mục tua). Báo cáo [049](049-google-drive-recording.md) đã nêu "tua hạn chế" nhưng chưa xử lý. | Học sinh khó tua bản ghi 50–90 phút. *Cần kiểm chứng trên tệp thật.* | Sau khi chốt, chạy job remux không mã hóa lại (ffmpeg `-c copy`, hoặc bộ ghi Cues EBML viết bằng .NET) rồi thay tệp. |
| A11 | Trung bình | Nút Ghi hình bị khóa trong lúc ghi; muốn dừng chỉ có thanh "Dừng chia sẻ" của Chrome hoặc Rời phòng. Dòng trạng thái mang tính kỹ thuật ("Máy x MB · Drive đã nhận y MB · n đoạn đang chờ…") và chưa có bản tiếng Anh. | Giáo viên khó hiểu tình trạng bản ghi. | Một chấm REC kèm đồng hồ và một dòng sức khỏe ba màu: xanh "Đang lưu an toàn", vàng "Đang giữ trên máy, sẽ gửi sau", đỏ "Cần xử lý: …". Chi tiết byte để trong tooltip và Admin. Thêm "Dừng ghi" có xác nhận. |
| A12 | Trung bình | Admin "Thử chốt tệp" chỉ cần 20 giây không có heartbeat, nên có thể cắt cụt lượt đang gửi nốt. Admin không thấy phần còn trên máy giáo viên. Nhiều tác vụ Drive chờ chung một khóa toàn cục `starts`. | Admin vô tình làm cụt bản ghi. Google chậm thì mọi lớp chậm cấp phiên tải. | Hiện byte trên máy và byte trên Drive, yêu cầu xác nhận khi lệch. Bỏ khóa toàn cục và dựa vào khóa chính trong DB. |

## B. Kết nối và mạng chậm

| # | Mức | Phát hiện | Giải pháp |
|---|---|---|---|
| B1 | Cao | Máy chủ ping 5 giây và timeout 20 giây; client để mặc định ping 15 giây ([Program.cs](../src/server/ILW.Api/Program.cs#L49-L50), [Classroom.ts](../src/client/src/features/classroom/Classroom.ts#L99-L106)). Chỉ còn 5 giây dư, nên chập mạng ngắn là bị ngắt. | Client `withKeepAliveInterval(5000)` và `withServerTimeout(20000)`. Máy chủ để timeout ≥ 3 lần chu kỳ ping. |
| B2 | Cao | Cùng trình duyệt nối lại (cùng `resumeKey`) vẫn bị báo "seat already in use" cho tới khi kết nối cũ hết hạn sau khoảng 20 giây ([Rooms.cs](../src/server/ILW.Api/Rooms.cs#L64-L69)). | Khi `resumeKey` khớp, cho kết nối mới tiếp quản ghế ngay và giữ media epoch. |
| B3 | Cao | Chập kết nối ở bất kỳ phía nào cũng hủy chia sẻ màn hình (`if (keepSeat) room.Share = null`, [Rooms.cs](../src/server/ILW.Api/Rooms.cs#L117)). Muốn chia sẻ lại phải chọn màn hình lại. | Giữ quyền chia sẻ trong 25 giây ân hạn, và giữ track khi PeerConnection còn kết nối. |
| B4 | Cao | Không dùng `restartIce()`. Mỗi sự cố đều đợi 5,5 giây rồi dựng lại cả PeerConnection, nên đổi Wi-Fi sang 4G mất tiếng khoảng 9–13 giây. | Giáo viên gọi `restartIce()` khi trạng thái "disconnected" kéo dài hơn 2 giây hoặc ngay khi "failed". Dựng lại epoch chỉ là phương án dự phòng. |
| B5 | Cao | Một `SemaphoreSlim` cho mọi phòng, giữ cả lúc gọi DB và `SendAsync` ([Rooms.cs](../src/server/ILW.Api/Rooms.cs#L33)). | Khóa theo phòng. Gọi DB và gửi tin ngoài vùng khóa. |
| B6 | Trung bình | Âm thanh chưa đặt `priority`/`networkPriority: "high"` và chưa bật Opus RED. Khi thiếu TURN thì phòng lặp vô hạn "đang nối lại" mà không có cảnh báo cho Admin. Phát âm thanh sau khi tải lại trang có thể bị chặn autoplay mà không có nút bật. | Đặt ưu tiên cho audio, cân nhắc RED. Kiểm tra cấu hình TURN khi khởi động và hiện cờ trên Admin. Bắt lỗi `play()` và hiện "Bấm để bật âm thanh". |
| B7 | Trung bình | Bản xem trước nét vẽ gửi lại 80 điểm cuối mỗi 50 ms, khoảng 300 kbps uplink, và không dừng khi mạng xấu ([VectorLayer.tsx](../src/client/src/features/document/VectorLayer.tsx#L152-L164)). Con trỏ gửi 20 lần/giây ngay cả khi không có ai trong phòng. | Chỉ gửi điểm mới. Tạm dừng khi media bị giới hạn hoặc người kia vắng. |

## C. Học bài

| # | Mức | Phát hiện | Giải pháp |
|---|---|---|---|
| C1 | Cao | Khi IndexedDB lỗi một lần hoặc hàng chờ đủ 200 thay đổi, mọi thay đổi sau đó bị bỏ. Ô nhập vẫn hiện chữ vừa gõ. Nút "Gửi lại" xóa cờ lỗi mà không gửi lại phần đã bỏ, rồi nhãn quay về "Đã lưu" ([LearningWorkspace.ts](../src/client/src/features/document/LearningWorkspace.ts#L215-L281), [L320-L332](../src/client/src/features/document/LearningWorkspace.ts#L320-L332)). | Giữ thay đổi bị từ chối trong bộ nhớ ở trạng thái "Chưa lưu" và gửi lại thật. Tách trạng thái "hàng chờ đầy". Chỉ xóa lỗi sau khi đã ghi được. |
| C2 | Cao | Lỗi máy chủ không tự gửi lại. Một thao tác hỏng vĩnh viễn (sai vai trò, gói sách bị thay) chặn mọi thao tác sau và nút "Gửi lại" không bao giờ thành công. | Lỗi tạm thời: tự gửi lại với backoff và khi có `online`. Lỗi vĩnh viễn: máy chủ trả trạng thái `rejected`, client chuyển sang "Không lưu được – Bỏ / Sao chép" để không chặn hàng chờ. |
| C3 | Cao | Lỗi micrô khi vào lớp gần như không hiển thị: chỉ có trong popover, một thông báo chung cho mọi nguyên nhân ([Classroom.ts](../src/client/src/features/classroom/Classroom.ts#L461-L463)). | Banner cố định "Chưa bật được micrô" với hướng dẫn theo từng loại lỗi (bị chặn, không có thiết bị, đang bị Zoom/Meet dùng) và nút lớn "Thử lại". Báo cho phía bên kia. |
| C4 | Trung bình | Thay đổi của sách khác vẫn nằm trong hàng chờ khi đã đổi sách. Rời phòng không cảnh báo. Tải trang không có timeout và trang sau có thể chặn trang trước. Nghe chung lệch khi đồng hồ máy học sinh sai. Học sinh thấy mục khóa Gemini API. | Gửi mọi phạm vi của workspace. Xác nhận trước khi rời phòng nếu còn bài chưa lưu. Timeout 20 giây và tự thử lại. Dùng độ lệch giữa đồng hồ máy chủ và máy học sinh. Ẩn khóa Gemini với học sinh. |
| C5 | Trung bình | Mỗi phím gõ, nét vẽ hoặc con trỏ từ xa làm render lại cả trang. `Classroom.ts` gánh quá nhiều việc. Trang hiện tại được lưu ở 5–6 nơi. Chưa có unit test cho outbox và chưa có integration test cho `LearningStore`. | Vẽ con trỏ và nét qua ref như AudioMeter. Thêm unit test cho outbox và integration test với MariaDB tạm. |

Điểm làm tốt: máy chủ khóa dòng, chống trùng theo mã thao tác, kiểm tra revision và commit trước khi xác nhận. Outbox nằm trong IndexedDB. Tải trước tối đa hai trang và dừng khi mạng xấu. Giáo viên kéo học sinh theo trang có xử lý IME. Có giới hạn kích thước và tần suất tin nhắn.

## D. Thiết kế đích cho người dùng không rành kỹ thuật

1. **Một nút, một trạng thái.** Giáo viên bấm "Vào lớp". Nếu lớp bật ghi, một thẻ minh họa giải thích trước khi Chrome hỏi: "Chọn **Toàn bộ màn hình** → bấm **Chia sẻ**". Trong lớp chỉ có chấm REC, đồng hồ và một dòng sức khỏe ba màu.
2. **Không bao giờ mất bản ghi.** Ghi liên tục từ lúc bắt đầu tới khi dừng hoặc rời phòng. Chập mạng không làm dừng ghi. Chưa lên đủ Drive thì không chốt và không xóa. Đóng tab sớm thì có cảnh báo, và lần mở link sau sẽ tự gửi tiếp.
3. **Ưu tiên tiếng nói mà vẫn theo kịp.** Tải lên theo tốc độ mục tiêu, khoảng 1,3 lần tốc độ ghi, chỉ nhường khi nghẽn kéo dài. Cân nhắc giảm bitrate ghi từ 700 kbps xuống 450–500 kbps ở 10–15 fps cho nội dung sách và slide, giảm khoảng 35% dung lượng và phần chờ gửi. Cần đo độ rõ chữ trước khi chốt.
4. **Pilot "Ghi tab lớp học"** (`preferCurrentTab`): Chrome chỉ hỏi một lần "Cho phép", tự có tiếng của tab (giọng học sinh, audio bài học) trộn với mic, không có hình lặp vô tận và không lộ thông báo riêng tư trên màn hình. Giữ "Toàn màn hình" cho giáo viên dạy bằng ứng dụng khác. Cần thử trên máy thật trước khi đổi mặc định.
5. **Drive tự vận hành.** Admin có nút "Kết nối Google Drive" và kiểm tra hằng ngày với banner cảnh báo. OAuth chuyển sang Production. App pool luôn chạy.

## Thứ tự sửa đề xuất

| Giai đoạn | Nội dung | Điều kiện nghiệm thu |
|---|---|---|
| 1. Chặn mất dữ liệu | A1, A2, A3, A6, A7, C1 | Uplink thật bị giới hạn 1 và 2 Mbps, buổi 50 phút: rời phòng rồi đóng tab ngay, mở lại link thì tệp Drive đủ byte. Ngắt mạng 60 giây giữa buổi: bản ghi không có khoảng trống quá thời gian ngắt. OAuth tắt 5 giờ: không mất tệp nào. |
| 2. Ổn định kết nối | B1, B2, B3, B4, B5, C2, C3 | Đổi Wi-Fi sang 4G: mất tiếng ≤ 3 giây, không mất chia sẻ màn hình, không phải bấm "Kết nối lại". |
| 3. Theo kịp tải lên | A4, A5, A8, B7 | Uplink 2 Mbps cả buổi: phần chờ gửi không tăng liên tục. Gửi nốt sau giờ học ≤ 2 phút. |
| 4. Trải nghiệm | A10, A11, B6, C4, D1, D4, D5 | Một giáo viên chưa từng dùng tự vào lớp, ghi hình và xem lại mà không cần hướng dẫn. |

## Cần chủ dự án quyết định

- Duyệt migration thêm cột `local_bytes` (và trạng thái "thiếu phần cuối"). Nếu chưa duyệt, có thể dùng tạm `byte_count` cho số byte trên máy, kém rõ ràng hơn.
- Thời gian tối đa chờ máy giáo viên gửi nốt trước khi chốt phần đã có. Đề xuất 24 giờ; phiên tải của Drive còn hiệu lực khoảng một tuần.
- Cấu hình Plesk/IIS luôn chạy hoặc dịch vụ ping ngoài, và chuyển OAuth sang Production.
- Có thử chế độ "Ghi tab lớp học" và giảm bitrate ghi hay không.
