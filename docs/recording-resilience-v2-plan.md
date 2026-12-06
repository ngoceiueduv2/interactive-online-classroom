# Kế hoạch nâng cấp ghi hình V2

## Mục tiêu và phạm vi

Giảm phần bản ghi có thể mất khi Chrome hoặc máy giáo viên dừng đột ngột. Giữ giọng nói và độ rõ của màn hình chia sẻ khi Chrome đang tải bản ghi lên Drive. Giáo viên cần nhìn thấy ngay nguồn đang quay, phần đã lưu trên máy, phần Drive đã nhận và thao tác khôi phục phù hợp. Phạm vi đợt này là ghi hình, WebRTC stats phục vụ điều tiết và trạng thái ghi trong lớp và Admin.

Kế hoạch dựa trên phụ lục review V2, code tại `7b37429` và bằng chứng kiểm thử đã có. Từng bước bên dưới là công việc dự kiến. [Quyết định chốt bản ghi hiện hành](drive-recording-finalization.md) · [Báo cáo review trước](../reports/061-expert-recording-and-tutor-review.md)

## Đối chiếu với hiện trạng

| Hạng mục | Hiện trạng và hướng nâng cấp |
| --- | --- |
| Nhịp đĩa và báo hoạt động | `LocalRecorder.ts` dùng cùng hằng số 15 giây cho `MediaRecorder.start` và báo hoạt động Drive. Tách hai nhịp. Ghi OPFS với mục tiêu 2 giây và báo hoạt động khoảng 15 giây. |
| Tải lên Drive | `DriveChunkUploader.ts` gửi các khối là bội 256 KiB, tối đa 8 MiB, và đọc offset khi tiếp tục. Giảm kích thước PUT thông thường xuống 512 KiB và điều tiết từng lần gửi. Tiếp tục ghi nối vào một tệp WebM cho mỗi lượt ghi liền mạch. |
| Nhường băng thông | `Peer.ts` đã lấy stats định kỳ và báo mức nghẽn chung qua `constrained`. Tái sử dụng mẫu đo này cho uploader. Giữ bộ điều khiển chất lượng cuộc gọi hiện hành trong đợt đầu để đo riêng tác động của thay đổi tải lên. |
| Nguồn quay | `monitorCapture.ts` dùng chung cho ghi và chia sẻ, kiểm tra nguồn toàn màn hình sau khi Chrome trả stream. Tiếp tục dùng **Toàn màn hình** làm mặc định. Chế độ chỉ quay tab và tái sử dụng nguồn chia sẻ cần thử riêng vì liên quan tới quyền chọn nguồn và vòng đời track. |
| Lỗi khởi tạo Drive | Chrome đã có OPFS và retry. Cần chỉ rõ nhóm lỗi, kiểm tra giữ được nháp khi ticket chưa từng được cấp và bảo đảm người dạy thấy trạng thái phù hợp. Tái sử dụng tiến trình chốt, quyền xem của lớp và Admin đang có. |

## Bước 0 — Đo đường cơ sở và khóa hồi quy

- Dùng hai Chrome desktop, cùng máy, tài liệu tổng hợp, giọng nói tổng hợp và cấu hình mạng cho ba lượt đo. Chia sẻ màn hình riêng, chia sẻ và ghi trên bản hiện tại, rồi chia sẻ và ghi trên bản ứng viên.
- Tái sử dụng `scripts/probe_classroom_media.mjs`, các ca trong `recording-resilience.spec.ts` và Drive giả lập. Định hình nghẽn ở đường uplink dùng chung của giáo viên để cả HTTP tải Drive lẫn WebRTC cùng chịu tác động. Throttle HTTP riêng phù hợp để thử lỗi tải lên.
- Ghi nhận p50/p95 RTT, mất gói và jitter âm thanh, thời gian gián đoạn tiếng, độ phân giải và FPS thực nhận của Shared Screen, thời gian chữ PDF mất nét, CPU, bộ nhớ, thời gian flush và dung lượng còn chờ. Thử uplink 0,5 / 1 / 2 / 5 / 10 Mbps, RTT nền và mất gói khác nhau. Chạy cả đường trực tiếp và TURN có xác thực.
- Giữ lại các ca đã qua về một tệp liên tục, tắt tab, mất nguồn đột ngột, F5, đổi máy, bảo vệ lượt còn hoạt động và xem lại đúng quyền. Mỗi bước phải qua ca liên quan trước khi ghép bước tiếp theo.

## Bước 1 — Tách nhịp đĩa, nhịp gửi và báo hoạt động

1. Đổi mốc `MediaRecorder` Cloud sang **2.000 ms**. Giữ OPFS Worker ghi và flush dữ liệu trước khi ghi mốc journal. Tách bộ đếm byte đã flush khỏi byte còn đợi ghi. Kiểm tra lại giới hạn hàng đợi cả theo số phần lẫn theo byte. Thực hiện ca chậm đĩa và đầy quota trước khi điều chỉnh giới hạn.
2. Nguồn ghi giữ mục tiêu **15 fps, VP8/Opus, 700 kbps video và 64 kbps audio** để phép đo thay đổi ít biến. Dùng 1280 × 720 làm mức tham chiếu và thử giới hạn tối đa 1920 × 1080 trên **track ghi riêng**, nếu Chrome hỗ trợ và chữ vẫn rõ. Đặt ràng buộc kích thước sau khi có nguồn. Ở bitrate danh nghĩa, video và tiếng vào khoảng 191 kB mỗi 2 giây hoặc 344 MB mỗi giờ. Đo số byte và thời gian I/O thực, vì encoder, cảnh tĩnh và đĩa tạo ra kết quả khác nhau.
3. Uploader đọc vùng OPFS đã chốt, gửi **mỗi lần một PUT**. Dùng 512 KiB làm kích thước thông thường và là trần khi đang học. Thử gửi 256 KiB khi đã đủ một khối và phần đầu hoặc phần chờ tồn quá 8 giây trong lúc mạng cho phép. Với màn hình rất tĩnh, cách này giúp Drive sớm có phần có thể cứu. Giữ ngoại lệ khối cuối kích thước lẻ và đường chốt bằng chính số byte Drive đã nhận.
4. Đặt bộ hẹn gửi tiếp sau phản hồi, sau báo mạng phục hồi hoặc khi hết khoảng nghỉ. Báo hoạt động độc lập khoảng 15 giây, kể cả khi upload đang nhường mạng. Sau lỗi mạng hoặc phản hồi bỏ ngỏ, hỏi lại offset Drive bằng `bytes */*` và chỉ tiến mốc theo xác nhận của Drive. Hàng đồng bộ cuối buổi dùng cùng quy tắc offset và cùng phiên tải.
5. Đo ba mốc riêng gồm lần cuối Chrome phát dữ liệu, lần cuối OPFS xác nhận và lần cuối Drive xác nhận. **Hai giây là mục tiêu gần nhất của bản nháp**, còn lượng mất khi sập nguồn phụ thuộc Chrome, hàng ghi, độ bền lưu trữ và tiến độ tải. Ca sập Chrome phải báo lượng thực sự phát lại được theo từng nguồn.

[Nhịp dataavailable và giới hạn thời gian](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event) · [Quy tắc PUT và tiếp tục Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads#http_-_multiple_requests)

## Bước 2 — Điều tiết Drive theo WebRTC

Tạo logic quyết định riêng ở tầng ghi hình và đưa vào `DriveChunkUploader` tại điểm chọn PUT tiếp theo. `Peer.ts` cung cấp ảnh chụp số liệu từ lần lấy mẫu hiện có. Dùng cặp ICE đã chọn để lấy RTT. Lấy mất gói đầu gửi từ `remote-inbound-rtp` tương ứng với audio và video đi ra, và chỉ tính báo cáo mới trong cửa sổ khoảng 3–5 giây. Dùng tốc độ uplink ước tính làm tín hiệu bổ sung. Tách số liệu thiếu hoặc cũ thành trạng thái thận trọng. Khi không còn cuộc gọi hoạt động, dùng nhịp hậu kỳ riêng cho bản chờ gửi.

| Trạng thái thử ban đầu | Hành vi |
| --- | --- |
| Xanh | RTT dưới 180 ms và mất gói dưới 2% với mẫu đủ mới. Gửi khi đủ khối, nghỉ ít nhất 400 ms giữa hai PUT. |
| Vàng hoặc thiếu số liệu | RTT khoảng 180–300 ms, mất gói từ 2% đến dưới 3%, hoặc tín hiệu uplink thấp khi đang chia sẻ. Bắt đầu thử khoảng nghỉ 3–5 giây và đo hàng chờ thực tế. |
| Đỏ | RTT trên 300 ms, mất gói từ 3%, hoặc trạng thái bảo vệ media đang bật. Hoãn PUT mới khoảng 12 giây rồi đánh giá lại. PUT đang chạy tự kết thúc hoặc timeout và được đối chiếu offset trước khi tiếp tục. OPFS vẫn ghi theo nhịp đĩa. |

Các ngưỡng trên là cấu hình thử nghiệm. Dùng nhiều mẫu tốt liên tiếp để mở lại ghi cloud và ưu tiên trạng thái nghiêm trọng nếu tín hiệu xung đột. Kiểm tra cả độ tăng RTT so với nền để tránh dừng upload kéo dài trên đường TURN vốn có RTT cao. 512 KiB truyền trên uplink 1 Mbps cần khoảng 4,2 giây trước overhead. Khoảng nghỉ làm tốc độ gửi thấp hơn nữa và hàng tồn có thể tăng suốt buổi. Vì vậy, hiển thị dung lượng chờ rõ ràng và đo cả thời gian chốt cuối buổi. Giữ lịch sử quyền lớp để đọc video đã chốt. [WebRTC Stats](https://www.w3.org/TR/webrtc-stats/)

## Bước 3 — Chuẩn hóa lỗi nguồn, âm thanh và encoder

| Chốt trong phụ lục | Cách triển khai và điều kiện nghiệm thu |
| --- | --- |
| Chọn sai nguồn | Dựa vào `displaySurface`, kiểm tra nguồn trước khi bật REC hoặc cấp ticket. Dừng track và hướng dẫn chọn lại nếu chọn tab hoặc cửa sổ trong chế độ yêu cầu toàn màn hình. Thử cả picker thật và fixture. |
| Thử nghiệm chỉ ghi tab lớp | Tách khỏi bản mặc định. Khi được bật cho pilot, chỉ chấp nhận đúng origin và handle ngẫu nhiên của tab hiện tại, từ chối handle thiếu hoặc sai và kiểm tra lại khi handle đổi. Khi quay lại sau khi rời tab khoảng 20 giây, giải thích nguồn đã chọn chỉ ghi nội dung của tab. Ưu tiên cảnh báo nhìn thấy được, tránh phát âm báo có thể lọt vào bản ghi có system audio. |
| Quyền và hủy chọn | Ánh xạ mã lỗi chuẩn như `NotAllowedError`, `NotReadableError` và `InvalidStateError`. Với trường hợp mơ hồ, báo chưa có quyền hoặc thao tác bị hủy, kèm nút chọn lại và trợ giúp Windows/macOS. Một ngưỡng 400 ms thiếu bằng chứng để xác định người dùng bấm hủy hay hệ điều hành chặn. |
| Video mất tiếng | Đọc mức tín hiệu từ mixer với chi phí thấp và đối chiếu mic đang bật hoặc nguồn tiếng có hoạt động. Chỉ báo khi nguồn có tín hiệu mong đợi mà đầu ra ghi im lặng đủ lâu. Mỗi sự cố thử nối lại đầu vào một lần, sau đó hiện thao tác khôi phục. Giữ nguyên lựa chọn mute của giáo viên và kiểm tra bản ghi hệ thống audio, mic, tiếng học sinh và audio bài học. |
| Encoder chưa có byte | Sau khoảng 5 giây ở trạng thái ghi thực, nếu chưa thấy dữ liệu thì yêu cầu flush một lần và phân biệt lỗi encoder với vùng đệm OPFS chậm. Chỉ thử lại encoder một lần trước khi đã ghi nội dung. Nếu đã có byte, chốt tệp cũ và bắt đầu lượt mới trong cùng lịch sử khi giáo viên chọn tiếp tục. MIME tương thích dù Chrome quyết định dùng encoder phần cứng hay phần mềm. |
| Tái sử dụng màn hình chia sẻ | Pilot sau khi ổn định nhịp ghi. Chỉ dùng nguồn đang chia sẻ đã được giáo viên xác nhận phù hợp với bản ghi. Quản lý vòng đời hai nơi dùng track và đo CPU, độ nét. Kiểm tra ngắt Share, ngắt Record, đổi nguồn, và việc giới hạn track ghi có ảnh hưởng track WebRTC hay không. Khi nguồn chia sẻ thiếu system audio, kiểm tra luồng trộn mic, tiếng học sinh và audio bài học. |

[Quyền và lỗi getDisplayMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia) · [Capture Handle](https://developer.chrome.com/docs/web-platform/capture-handle/) · [Điều khiển nguồn chia sẻ trong Chrome](https://developer.chrome.com/docs/web-platform/screen-sharing-controls)

## Bước 4 — Lỗi Drive, thông báo và phục hồi

- Phân biệt lỗi tạm thời, hết quota, OAuth cần cấp lại và lỗi quyền của lớp. Dùng mã lỗi nghiệp vụ cho Admin và giáo viên. Với lớp đã được phép ghi và kho gặp lỗi, tiếp tục OPFS khi nguồn và ổ đĩa hoạt động. Sau khi kho phục hồi, xin ticket hoặc tiếp tục từ offset đã xác nhận theo cùng lượt ghi. Khi quyền lớp bị thu hồi hoặc nguồn chụp sai, xử lý theo chính sách phòng hiện hành.
- Admin cần thấy hai mức trạng thái độc lập gồm tình trạng kho và tiến độ của lớp. Khi chưa cấp được ticket, dùng trạng thái trực tiếp có thời hạn trên phòng đã xác thực. Khi có ticket, dùng số byte và trạng thái được xác minh đang có trong MariaDB. Xác minh đủ vận hành trước khi cân nhắc thêm schema hoặc lưu lịch sử lỗi. Telemetry chỉ ghi mã lỗi, kích thước, thời gian và kết quả, với phạm vi truy cập theo vai trò.
- Nút **Ghi hình / Record** giữ nhãn và quy tắc khóa hiện tại. Hiển thị riêng thời lượng, nguồn, đã lưu trên máy, Drive đã nhận, đang chờ chốt và đã sẵn sàng xem. Đo tiến độ chốt bằng byte Drive đã xác nhận. Dùng cảnh báo Việt/Anh, màu kèm chữ và hành động rõ ràng. Nút sửa nguồn kích hoạt lại picker theo thao tác giáo viên.
- Giữ thao tác **Rời phòng** để flush và chốt đầy đủ. Khi Chrome đóng, tiếp tục gửi tín hiệu nhỏ qua cơ chế hiện có. Khi mất máy hoặc mạng, tiến trình nền chốt phần Drive đã xác nhận. Xác nhận bằng trình phát ở phía học sinh. Bản chưa đồng bộ có thể cần cùng hồ sơ Chrome và dữ liệu OPFS còn tồn tại. [Lỗi quota và lỗi tải Drive](https://developers.google.com/workspace/drive/api/guides/handle-errors)

## Điều kiện nghiệm thu và thứ tự phát hành

| Nhóm kiểm thử | Bằng chứng cần đạt |
| --- | --- |
| Nhịp ghi và giao thức | Đo phân phối thời gian flush trong ca ổn định, log số byte từng PUT khi mất mạng và online lại. PUT trung gian là 256/512 KiB theo quy tắc trên. Tệp chốt khớp byte đã ghi trong ca rời phòng và phát có hình, tiếng. Một lượt liên tục giữ một mã tệp. |
| Ưu tiên lớp | Báo cáo fixture ở 380 ms và 5% mất gói, xác nhận PUT mới dừng còn OPFS tiếp tục. Khi hạ về 60 ms, xác nhận tải tiếp từ offset thực. Đối chiếu với benchmark uplink chung, mục tiêu là giảm đỉnh nghẽn do upload so với bản hiện tại, giữ mức gián đoạn tiếng và độ rõ màn hình ít nhất bằng bản trước ở cùng cấu hình. |
| Quyền và cảnh báo | Chọn nhầm tab/cửa sổ, thiếu handle, lời nói bị mất ở đầu ra, mic tự mute, disk đầy, encoder 0 byte, dừng Share, lỗi OAuth/quota trước và giữa ca. Kiểm tra có trạng thái đúng, hành động phù hợp và phạm vi ghi hợp lệ. |
| Tính bền vững | Một lượt 50–90 phút với màn hình tĩnh lẫn chuyển động. Kiểm tra trực tiếp Windows/macOS và trường hợp đóng Chrome, crash, đổi máy, F5, mạng mất đủ để tích hàng chờ. So sánh phần video phát lại và dung lượng bản tạm trước và sau. |
| Triển khai | Chạy lint, TypeScript/Vite, .NET, `scripts/check_project.py`, các ca `recording-resilience.spec.ts`, sau đó thử Drive thật trên bản publish cô lập. Nghiệm thu IIS/Plesk theo ILW-062 khi có ủy quyền và môi trường đích. |

Triển khai tuần tự **đường cơ sở → nhịp đĩa và giao thức → bộ điều tiết → cảnh báo và phục hồi Drive → pilot nguồn chụp tùy chọn**. Đóng gói thay đổi theo từng bước với bằng chứng riêng. Nếu nhịp đĩa gây quá tải worker hoặc tải nền làm xấu âm thanh, giữ lại mốc ổn định đã đo và điều chỉnh đúng tầng bị ảnh hưởng. Chế độ ghi tab và tái sử dụng nguồn chỉ mở rộng sau khi các ca quyền và Shared Screen trên máy thật đạt yêu cầu.
