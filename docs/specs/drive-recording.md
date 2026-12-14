# Ghi nối tiếp vào Google Drive và khôi phục khi đổi máy

Máy chủ không chốt bản cụt khi trình duyệt còn phần chưa gửi, không xóa video đã ghi vì giới hạn hay thời gian, và việc ghi không dừng theo kết nối điều khiển SignalR.

## Cấu hình vận hành Google Drive

| Khóa cấu hình | Mặc định / Vai trò |
| --- | --- |
| `Recording:GoogleDrive:RootFolderId` | Thư mục gốc cố định trên tài khoản Drive lưu trữ chuyên dụng; mỗi tháng tự tạo/tái sử dụng thư mục con bên dưới. |
| `Recording:AllowTeacherActivation` | Khi `true`, giáo viên đã vào phòng hợp lệ có thể bật ghi trực tiếp sau khi chọn Toàn màn hình. |
| `Recording:EnableOnNewWorkspaces` | Khi `true`, lớp mới tạo tự động bật ghi Drive nếu kho Drive sẵn sàng. |
| `Recording:BacklogGraceSeconds` | Mặc định `3600` (1 giờ) chờ máy giáo viên gửi nốt phần OPFS còn lại trước khi máy chủ chốt phần Drive đã nhận. |
| `Recording:MaxSegmentMegabytes` | Giới hạn mỗi tệp WebM (mặc định `600 MB`); đạt 90% bộ ghi tự sang tệp mới liền mạch. |
| `Recording:LegacyLocalFileSaveEnabled` | Cấu hình dự phòng để xuất WebM trực tiếp về Downloads khi chưa dùng Drive. |

## Quyết định

| Quyết định | Lý do và hệ quả |
| --- | --- |
| Một MediaRecorder, một tệp WebM và một phiên tải tiếp tục cho mỗi lượt ghi liền mạch | Một buổi 50 phút liền mạch tạo một tệp. Gần giới hạn 600 MB/tệp (90%), bộ ghi tự sang tệp mới trên cùng nguồn màn hình nên buổi dài vẫn được ghi tiếp. |
| Giữ WebM VP8/Opus | MediaRecorder trên Chrome tạo WebM với màn hình và nguồn âm thanh hiện tại. Phần đầu đã tải đủ phát được trong thử nghiệm mất đuôi. |
| Ghi xuống OPFS theo nhịp 2 giây, gửi Drive theo **tốc độ mục tiêu** | Bộ điều tiết nhắm tới bội số của tốc độ ghi đo được (bắt đầu 1,5×, tăng tới 4× khi đường truyền tốt, giảm tới 0,3× khi nghẽn). Nghẽn chỉ hoãn PUT mới 6 giây mỗi lần. Khi cuộc gọi đang bảo vệ âm thanh, hoãn tối đa 20 giây liên tục rồi cho một PUT. Khoảng nghỉ cố định 4 hoặc 12 giây trước đây làm phần chờ gửi tăng suốt buổi trên Wi-Fi thường. |
| Trình duyệt báo cả **byte Drive đã nhận** và **byte còn trên máy** | Heartbeat 15 giây, heartbeat mỗi 10 giây khi gửi nốt sau giờ học, và tín hiệu đóng trang đều gửi `bytes`, `localBytes`, `closed`. Cột `local_bytes`, `journal_closed`, `client_seen_at` ([001_initial_schema.sql](../../deploy/migrations/001_initial_schema.sql)) lưu các giá trị này. |
| Chỉ chốt khi Drive đã nhận đủ phần trình duyệt báo | Khi trang đóng hoặc mất heartbeat, máy chủ hỏi Drive offset. Nếu offset ≥ `local_bytes` thì chốt ngay. Nếu còn thiếu, máy chủ đợi máy giáo viên gửi tiếp tối đa `Recording:BacklogGraceSeconds` (mặc định 3600 giây = 1 giờ) tính từ lần trình duyệt liên hệ cuối, rồi mới chốt phần đã có và đánh dấu `published_partial`. Bộ ghi bị ngắt đột ngột (journal chưa đóng) được chấp nhận chênh tối đa 1 MiB. |
| Bản đầy đủ thay thế bản thiếu | Khi giáo viên mở lại link trên cùng hồ sơ Chrome, trình duyệt tự gửi toàn bộ journal vào một tệp Drive mới (`/segments/{id}/replace`). Máy chủ chỉ đổi sang tệp mới sau khi Drive xác nhận đúng kích thước, rồi xóa tệp thiếu. Học sinh xem được sớm và nhận bản đủ sau. |
| Không xóa video đã ghi vì giới hạn hay thời gian | Tổng dung lượng buổi chỉ quyết định khi nào bắt đầu một mục lịch sử mới. Lượt ghi chưa chốt được giữ tới hết hạn lưu trữ 30 ngày; chỉ dòng chưa từng có phiên tải mới bị dọn sau 1 ngày. Lỗi OAuth kéo dài không còn dẫn tới xóa tệp. |
| Dùng schema MariaDB hiện tại cộng migration 012 | Các trạng thái `uploading`, `closing`, `finalizing`, `ready` giữ nguyên. Cột mới chỉ bổ sung. |

[Google Drive Resumable Upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads#resume_an_interrupted_upload) · [WebM Byte Stream Format](https://www.w3.org/TR/mse-byte-stream-format-webm/) · [Sự kiện cuối trang và sendBeacon](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon#sending_analytics_at_the_end_of_a_session)

## Luồng người dùng và khôi phục

| Kịch bản | Kết quả mong đợi |
| --- | --- |
| Giáo viên chọn màn hình khi vào lớp | Hệ thống khóa nút **Ghi hình**, đợi học sinh vào rồi ghi. Dòng trạng thái có chấm đỏ, thời lượng và một câu dễ hiểu: *Đang lưu an toàn lên Drive*, *Đang giữ trên máy … sẽ tự gửi lên Drive* hoặc *Drive tạm lỗi, bản ghi vẫn giữ trên máy*. |
| Mạng điều khiển (SignalR) chập chờn | Bộ ghi **không tạm dừng**. Chỉ tạm dừng khi học sinh thật sự rời lớp: không trực tuyến, hết 25 giây giữ ghế và cuộc gọi không còn kết nối. SignalR tự nối lại không giới hạn số lần. |
| Bấm **Rời phòng** | Bộ ghi dừng và chốt OPFS. Trang hiện bảng *Đang lưu bản ghi lên Drive… N%*, dung lượng còn lại, thời gian ước tính và lời nhắc giữ trang mở. Xong thì báo *Đã lưu bản ghi lên Drive.* |
| Đóng tab hoặc tải lại khi còn phần chưa gửi | Chrome hỏi xác nhận rời trang. Nếu vẫn đóng, `pagehide` gửi tín hiệu đóng kèm `localBytes`. Máy chủ không chốt bản cụt trong thời gian ân hạn. Mở lại link giáo viên trên cùng hồ sơ Chrome sẽ tự gửi tiếp, không cần bấm Vào phòng hay chọn màn hình. |
| Cúp điện, Chrome bị kill, máy giáo viên mất hẳn | Sau thời gian ân hạn (1 giờ) máy chủ chốt phần Drive đã nhận để học sinh xem. Nếu sau đó máy cũ mở lại link, bản đủ sẽ thay thế. |
| Lớp học kéo dài quá giới hạn một tệp | Ở 90% của `Recording:MaxSegmentMegabytes`, bộ ghi sang tệp mới cùng nguồn; lịch sử hiện nhiều phần và trình phát tự chuyển phần. |
| Máy chủ chốt tệp khi lớp vẫn đang ghi (ví dụ mất mạng quá lâu) | Bộ ghi sang tệp mới thay vì dừng; tệp cũ được gửi bản đủ làm bản thay thế. |
| IIS khởi động lại, ứng dụng ngủ | Tiến trình nền đọc lại trạng thái từ MariaDB. Trên host không chỉnh được app pool, tiến trình nền chạy lại ở request kế tiếp (ví dụ học sinh mở lịch sử). Dịch vụ ping miễn phí gọi `/health/live` 5 phút một lần giúp việc chốt đúng giờ hơn. |
| Link bị khóa, bản ghi bị thu hồi, quá hạn | Giữ quyền xem theo lớp, thu hồi và dọn định kỳ như trước. |

## Đồng bộ và xử lý cạnh tranh

- Chỉ một PUT chạy cùng lúc. Trong giờ học, khối 512 KiB (hoặc 256 KiB khi màn hình tĩnh). Sau giờ học, kích thước khối theo băng thông đo được, khoảng 8 giây mỗi PUT, tối đa 8 MiB; thời gian chờ tăng theo kích thước khối để mạng chậm không bị hủy lặp lại.
- Heartbeat trả `409 {status}` khi tệp đã chốt hoặc đang chốt, để trình duyệt ngừng chờ. Heartbeat sau một lần hủy rời trang đưa trạng thái `closing` về `uploading`.
- Thời điểm so sánh (12 giây đóng trang, `FinalizeIdleSeconds`, ân hạn backlog) dùng đồng hồ MariaDB.
- Mỗi bản ghi trong tiến trình nền được bọc riêng; lỗi một dòng không dừng host hay các dòng khác.
- Admin **Thử chốt tệp** chốt ngay phần Drive đã nhận dù trình duyệt còn backlog; lịch sử Admin hiện `localBytes` và cờ `partial`.

## Bằng chứng kỹ thuật từ Drive thật

Khi thử tải 512 KiB đầu của một WebM Chrome và bỏ gần 1,8 MiB đuôi, Drive trả `308` cùng `Range: bytes=0-524287`; yêu cầu đọc tệp đang mở trả `416`; một yêu cầu `PUT` rỗng với header `Content-Range: bytes */524288` trả `200`, và tệp tải lại đủ 524.288 byte phát được hình 640 pixel đến hết phần đã tải. Chính sách ân hạn backlog và thay thế bản đầy đủ đảm bảo các buổi học dài không bị chốt cụt sớm khi trình duyệt vẫn đang gửi tiếp.

## Kiểm tra khi review

1. `recording-resilience.spec.ts` với Drive giả lập: đóng tab khi còn backlog (máy chủ không chốt, mở lại link gửi nốt, tệp đủ), đóng tab rồi để quá ân hạn (chốt bản thiếu, mở lại thì bản đủ thay thế), mất điện, Admin chốt, Drive mất mạng, ưu tiên âm thanh, chặn nguồn sai, quota, tải lại.
2. Uplink thật bị giới hạn 1–2 Mbps, buổi 50 phút: phần chờ gửi không tăng liên tục; gửi nốt sau giờ học trong vài phút.
3. Ngắt mạng 60 giây giữa buổi: bản ghi không có khoảng trống quá thời gian ngắt.
4. Tắt OAuth 5 giờ: không mất tệp nào.
5. Trên host Plesk: chạy migration 012, kiểm tra `/health/ready`, thư mục Drive và chất lượng âm thanh với mic và màn hình thật.
