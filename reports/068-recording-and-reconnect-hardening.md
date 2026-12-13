# Gia cố ghi hình Drive, kết nối lại và lưu bài làm (theo review 067)

- Mốc / task: ILW-063 · tiếp nối [review độc lập 067](067-independent-core-review.md) · trạng thái: **một phần**. Đã có code, migration và kiểm thử với Drive giả lập; còn chờ nghiệm thu trên mạng thật bị giới hạn băng thông, Drive thật và host Plesk (ILW-062).
- Quyết định của chủ dự án dùng trong đợt này: duyệt migration thêm cột; chờ máy giáo viên gửi nốt **tối đa 1 giờ** rồi chốt phần đã có; chưa chỉnh được IIS/Plesk; chuyển OAuth sang Production khi ổn định.

## Thay đổi người dùng nhìn thấy

| Tình huống | Trước | Sau |
|---|---|---|
| Giáo viên đóng tab ngay sau buổi học khi Drive chưa nhận hết | Khoảng 12 giây sau máy chủ chốt bản cụt; phần còn lại chỉ tải thủ công từ đúng máy | Chrome hỏi xác nhận trước khi đóng. Nếu vẫn đóng, máy chủ **không chốt** trong 1 giờ. Mở lại link giáo viên trên cùng máy là tự gửi nốt, không cần bấm Vào phòng |
| Máy giáo viên mất hẳn (cúp điện, hỏng máy) | Chốt sau 90 giây ở phần Drive đã nhận | Chốt sau tối đa 1 giờ để học sinh xem được phần đã có (lịch sử ghi chú rõ *bản tạm, chờ máy giáo viên gửi phần cuối*). Nếu máy cũ mở lại link, **bản đủ tự thay thế** bản thiếu |
| Quản trị viên bấm "Thử chốt tệp" khi máy giáo viên còn dữ liệu chưa gửi | Chốt ngay mà không biết máy giáo viên còn bao nhiêu MB | Hiện hộp xác nhận so sánh MB Drive đã nhận với MB trên máy giáo viên để tránh vô tình cắt cụt bản ghi đang gửi nốt |
| Sau khi bấm Rời phòng | Dòng chữ nhỏ "Đang đồng bộ…" | Bảng lớn *Đang lưu bản ghi lên Drive… N%*, dung lượng còn lại, số phút ước tính, nhắc giữ trang mở |
| Mạng điều khiển chập chờn vài giây (ở bất kỳ phía nào) | Bản ghi tạm dừng; nếu tự nối lại thất bại sau khoảng 27 giây thì dừng cho tới khi bấm "Kết nối lại" | Bản ghi **không dừng**; chỉ dừng khi học sinh thật sự rời lớp. Tự nối lại không giới hạn số lần |
| Đổi Wi-Fi sang 4G | Phải đợi kết nối cũ hết hạn (tối đa 20 giây), rồi đợi 5,5 giây và dựng lại cả cuộc gọi | Cùng tab vào lại ngay; khởi động lại ICE trên cuộc gọi hiện có sau 2 giây, chỉ dựng lại cuộc gọi nếu sau 9 giây vẫn chưa nối |
| Đang chia sẻ màn hình thì mạng chập chờn | Mất chia sẻ, phải chọn màn hình lại | Giữ chia sẻ trong 25 giây giữ ghế |
| Buổi học dài hơn khoảng 105 phút | Bộ ghi tự dừng ở 600 MB, không ghi tiếp | Ở 90% giới hạn, tự sang tệp mới trên cùng nguồn màn hình |
| Một buổi vượt 800 MB, hoặc OAuth hỏng hơn 4 giờ | Máy chủ **xóa** tệp đã có trên Drive | Không xóa; buổi dài tiếp tục ở mục lịch sử mới; khi OAuth lỗi, bản ghi chờ tới khi cấp lại quyền |
| Trạng thái ghi trong lớp | Một dòng kỹ thuật toàn byte | Dòng chính: chấm đỏ, thời lượng, *Đang lưu an toàn lên Drive* / *Đang giữ trên máy… sẽ tự gửi* / *Drive tạm lỗi…*; byte chuyển thành dòng phụ |
| Xem lại buổi dài | Thanh tua của Chrome không kéo được (WebM không có thời lượng) | Thêm thanh tua theo thời lượng máy chủ biết; tua tới giây bất kỳ |
| Tải trang PDF / manifest bị treo kết nối trên mạng di động yếu | Treo mãi ở "Đang mở trang tài liệu…" | Giới hạn 20–25 giây mỗi lượt tải để hiện nút *Thử lại* |
| Bộ nhớ trình duyệt đầy khi học sinh làm bài | Thay đổi bị bỏ; trang có thể hiện "Đã lưu" | Giữ thay đổi trên trang, hiện *Chưa lưu được trên thiết bị · 1 thay đổi chưa lưu*, ô vẫn gõ được; "Gửi lại" lưu thật; hỏi trước khi rời trang |
| Lỗi máy chủ tạm thời khi lưu bài | Kẹt "Chờ gửi" tới khi bấm "Gửi lại" | Tự thử lại với khoảng chờ tăng dần (1 s → 30 s). Thay đổi máy chủ từ chối hẳn được hiện riêng, có nút bỏ, không chặn các thay đổi sau |
| Micrô bị chặn khi vào lớp | Chỉ có biểu tượng tắt mic | Thông báo cố định theo nguyên nhân: Chrome chặn quyền, không có mic, mic đang bị Zoom/Meet dùng |
| Chrome chặn tự phát tiếng sau khi tải lại | Không nghe gì mà không rõ vì sao | Nút *Bấm để nghe tiếng người còn lại* |

## Kỹ thuật chính

- **Máy chủ**:
  - [Migration 012](../deploy/migrations/012_recording_backlog.sql) thêm `local_bytes`, `journal_closed`, `client_seen_at`, `published_partial` và nhóm `replacement_*`. Số 011 để dành cho kế hoạch sư phạm.
  - Tiến trình nền chỉ chốt khi offset Drive ≥ byte trình duyệt báo; ngược lại đợi `Recording:BacklogGraceSeconds` (3600) tính theo đồng hồ MariaDB.
  - Thêm ba endpoint `/segments/{id}/replace` cho bản thay thế.
  - Bỏ các nhánh xóa theo tổng buổi hoặc theo 4 giờ.
  - Mỗi dòng trong tiến trình nền có try/catch riêng; vòng nền không còn làm dừng host.
  - Thử lại một lần khi Drive trả 401.
- **Trình duyệt**:
  - Heartbeat và tín hiệu đóng trang mang `localBytes` và `closed`; có heartbeat mỗi 10 giây trong lúc gửi nốt.
  - Bộ điều tiết theo tốc độ: bội số 0,3×–4× tốc độ ghi đo được; nghẽn chỉ hoãn 6 giây mỗi lần; khi cuộc gọi bảo vệ âm thanh, hoãn tối đa 20 giây liên tục.
  - Sau giờ học, kích thước PUT theo băng thông đo được, thời gian chờ tỉ lệ kích thước khối.
  - Tự sang tệp mới ở 90% giới hạn tệp; ngay khi phần cũ gửi xong sẽ kích hoạt tải ngay phần đang ghi tiếp theo.
  - Khôi phục trước khi bấm Vào phòng.
  - Lịch sử bản ghi gắn nhãn *bản tạm* khi `partial = true` và hỏi xác nhận trước khi quản trị viên chốt sớm tệp còn backlog.
  - Giới hạn thời gian chờ tải manifest (20 giây) và trang tài liệu (25 giây).
- **Kết nối**:
  - SignalR ping 5 giây, timeout 20 giây, thử lại không giới hạn.
  - Cùng `resumeKey` được tiếp quản ghế; tab cũ nhận `SeatReplaced`.
  - Thêm `studentReserved` vào trạng thái phòng; giữ quyền chia sẻ trong thời gian giữ ghế.
  - Thêm tín hiệu `restart` để học sinh yêu cầu khởi động lại ICE.
  - Âm thanh đặt `priority` và `networkPriority` là `high`.
  - Bản xem trước nét vẽ và con trỏ: bỏ khi người kia vắng, giãn ra 250 ms khi mạng yếu, làm tròn 4 chữ số.
- **Tài liệu**:
  - [Chốt và khôi phục Drive](../docs/drive-recording-finalization.md), [media](../docs/media-recording.md), [giao thức](../docs/realtime-protocol.md), [dữ liệu](../docs/state-and-data.md).
  - ADR-026 đến ADR-029 trong [decisions](../docs/decisions.md).
  - [Hướng dẫn Plesk](../deploy/english.mathbook.vn/README.md): chạy migration 012.

## Kiểm thử

Môi trường: Windows, Chrome Playwright 1.65, MariaDB 11.4.12 local, Drive giả lập `tests/mock_recording_drive.py`. Cấu hình thử: `Recording__FinalizeIdleSeconds=30`, `Recording__BacklogGraceSeconds=40` để thời gian chờ chạy được trong kiểm thử. Dữ liệu tổng hợp.

| Lệnh / ca | Kết quả |
|---|---|
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` | Qua |
| `dotnet build src/server/ILW.Api/ILW.Api.csproj --no-restore` + `TutorProviderProbe` + `check_project.py` | Qua, 0 warning |
| `recording-resilience.spec.ts` nhóm Drive (lọc giống CI) trên DB sạch | 14 qua, 0 lỗi (8,3 phút) |
| `classroom.spec.ts` + `lesson-assets` + `tutor-reading-explorer` + nhóm ghi local trên máy chủ chế độ lớp học | 37 qua, 18 bỏ qua (ca chỉ chạy với Drive giả lập, TURN, picker Chrome thật), 0 lỗi (1,9 phút). Ca OAuth bị thu hồi chạy riêng trên máy chủ chế độ `revoked`: 1 qua (1,7 giây) |
| Ca mới | *close-tab* (đóng khi còn backlog → máy chủ không chốt → mở lại link → tệp đủ, `partial=false`); *close-tab-late* (quá ân hạn → chốt bản thiếu → mở lại → bản đủ thay thế); *signaling-blip* (đóng WebSocket cả hai ghế → `MediaRecorder.pause` không bị gọi, tệp đủ byte); *rolls over a continuous Drive recording* (tự tách sang phần 2 ở 90% giới hạn mà không mở lại hộp chọn màn hình + hộp xác nhận khi Admin bấm chốt sớm tệp còn backlog); bộ điều tiết theo tốc độ; ô trả lời khi outbox lỗi; thanh tua bản ghi; chia sẻ màn hình qua chập kết nối |
| Thử tua WebM của MediaRecorder qua HTTP Range (Chrome) | `duration = Infinity`, `seekable = [0, ∞)`; đặt `currentTime = 20` thì tua được. Vì vậy chỉ cần thanh tua theo thời lượng máy chủ biết, không cần remux |

## Hiệu năng (tính toán, chưa đo trên mạng thật)

Tốc độ ghi đo ở báo cáo 062 là khoảng 98 KB/s (295 MB/50 phút).

| Bộ điều tiết | Cách tính | Kết quả |
|---|---|---|
| Cũ, trạng thái "vàng" | Khoảng nghỉ 4 giây giữa các PUT 512 KiB | Tối đa khoảng 64–93 KB/s ở uplink 1–5 Mbps, thấp hơn tốc độ ghi |
| Mới, khi không nghẽn | Mục tiêu ≥ 1,5× tốc độ ghi, tức khoảng 150 KB/s | Theo kịp khi uplink còn dư khoảng 1,2 Mbps trở lên |
| Mới, khi nghẽn liên tục | Mục tiêu giảm còn 0,3× | Phần chờ gửi tăng, được gửi nốt sau giờ học |

Cần đo thật: RTT/jitter âm thanh khi tải lên, thời gian gửi nốt, trên uplink 1 / 2 / 5 Mbps và qua TURN.

## Rủi ro còn lại

- **Chưa có bằng chứng trên mạng thật, Drive thật và host Plesk.** Đây là điều kiện để đóng ILW-063 và ILW-062.
- **Trên host không chỉnh được app pool**, việc chốt sau ân hạn chỉ chạy khi có request tới site. Gợi ý một dịch vụ ping miễn phí gọi `/health/live` 5 phút một lần; không cần quyền Plesk.
- **Rooms vẫn dùng một khóa chung cho mọi phòng** (B5 trong review 067). Với số lớp ít, rủi ro thấp; đã ghi lại để tách khóa theo phòng khi số lớp tăng.
- **Drive giả lập lỗi khi nhận hai yêu cầu tạo tệp cùng lúc.** Vì vậy giữ một khóa chung cho việc cấp phiên tải (vốn rất hiếm).
- **Khóa Gemini vẫn hiển thị cho học sinh ở chế độ biên soạn.** Đây là hành vi có kiểm thử riêng trong phần Tutor, ngoài phạm vi đợt này.
- **Bản đủ chỉ thay được bản thiếu khi giáo viên mở lại link trên cùng hồ sơ Chrome còn dữ liệu OPFS.**

## Về chế độ "Ghi tab lớp học" (chưa triển khai)

Chrome có kiểu chia sẻ `preferCurrentTab`: thay vì hộp chọn ba mục (Tab / Cửa sổ / Toàn màn hình), Chrome chỉ hỏi một câu "Cho phép chia sẻ tab này?".

- **Ưu điểm**: một cú bấm; tự có âm thanh của tab (giọng học sinh, audio bài học); không có hình lặp vô tận; không lộ thông báo hay ứng dụng riêng tư trên màn hình; độ phân giải đúng khung lớp học nên file nhỏ và chữ rõ.
- **Hạn chế**: chỉ ghi những gì nằm trong tab lớp học. Nếu giáo viên mở PowerPoint, YouTube ở tab khác hay ứng dụng khác thì phần đó không vào bản ghi, trừ khi chia sẻ màn hình vào lớp (khi đó vẫn hiện trong tab).
- **Đề xuất**: pilot làm lựa chọn mặc định cho giáo viên dạy hoàn toàn trên sách trong lớp, giữ "Toàn màn hình" cho giáo viên dạy bằng ứng dụng khác. Cần thử trên máy thật trước khi đổi mặc định.

## Việc tiếp theo

1. Chạy migration 012 trên DB thử, cập nhật gói Plesk, rồi một buổi 50 phút có Drive thật với uplink 1–2 Mbps, đóng tab ngay sau khi rời phòng, ngắt mạng 60 giây và đổi Wi-Fi sang 4G (ILW-063).
2. Nghiệm thu host (ILW-062), sau đó chuyển OAuth sang Production.
3. Nếu chủ dự án đồng ý: pilot "Ghi tab lớp học".
