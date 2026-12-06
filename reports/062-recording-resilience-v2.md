# Ghi hình V2 và ưu tiên đường truyền lớp học

## Đường cơ sở và nhịp ghi

Thử trên Chrome 158.0.8127.108, Windows, hai ngữ cảnh trình duyệt trên cùng máy, MariaDB thử nghiệm và Drive giả lập. Nguồn tổng hợp có chữ và vùng chuyển động. Chia sẻ 23 giây, sau đó bật ghi và đo thêm 23 giây. Số đo thời gian bắt đầu tính từ lúc gọi MediaRecorder. P95 thời gian OPFS gồm lượt gửi đến Worker, ghi, flush journal và nhận phản hồi.

| Chỉ số | Bản cũ | Nhịp 2 giây |
| --- | ---: | ---: |
| Chrome phát dữ liệu đầu tiên | 15.058 ms | 2.023 ms |
| OPFS xác nhận phần đầu tiên | 15.073 ms | 2.025 ms |
| P95 xử lý một phần OPFS trong mẫu | 15 ms | 3,4 ms |
| PUT video khi đang học trong cửa sổ đo | 1 × 2.304 KiB | 4 × 512 KiB |
| Khi chia sẻ và ghi, phía học sinh nhận | 1280 × 720, 14 FPS trung vị | 1280 × 720, 14 FPS trung vị |
| RTT P95 khi chia sẻ và ghi | 1 ms | 1 ms |
| Jitter âm thanh P95 khi chia sẻ và ghi | 0 ms | 1 ms |
| Gói audio mất trong cửa sổ chia sẻ và ghi | 0 | 0 |

Bản cũ qua 6 ca hồi quy trong 2,8 phút. Bản nhịp 2 giây qua cùng 6 ca trong 1,3 phút, với kiểm tra thêm đối số của MediaRecorder và kích thước khối. Ca tải lại dùng khối chờ 256 KiB. Ca rời phòng chốt đúng tổng byte. Thời gian chạy cả nhóm gồm thời gian chờ của Drive giả lập, nên chỉ dùng để đối chiếu trạng thái và thao tác.

## Điều tiết PUT

Kiểm thử tiêm RTT 380 ms và mất gói 5% ở Chrome của giáo viên. Drive dừng PUT mới trong khi UI xác nhận ba mốc ghi thêm xuống OPFS. Khi mẫu trở về RTT 60 ms và mất gói 0%, PUT kế tiếp nối đúng offset. Nhóm xác minh bộ điều tiết, ca nghẽn, Drive mất mạng và khôi phục sau tải lại qua 4/4.

Khi rời phòng trong ca có phần tồn lớn, chuyển sang tối đa 8 MiB mỗi khối. Kiểm thử giữ một tệp, chốt tổng byte đúng và mở lại từ ghế học sinh. Khoảng nghỉ và trần 512 KiB áp dụng khi hai người còn trong lớp.

Mất SignalR trong lúc WebRTC còn kết nối vẫn giữ nhịp ưu tiên âm thanh. Chỉ bỏ nhịp bảo vệ sau khi đường media và sự hiện diện trong phòng đều kết thúc.

## Bảo vệ nguồn ghi và xử lý lỗi kho

- Chrome từ chối tab và cửa sổ khi chọn nguồn ghi toàn màn hình. Nếu picker bị đóng hoặc quyền hệ điều hành chưa được cấp, giáo viên vẫn có thể bấm **Ghi hình** để chọn lại. Nút giữ nguyên nhãn và khóa khi đang ghi. Picker Chrome thật đã từ chối tab tổng hợp trong ca Shared Screen.
- Ca giả lập encoder không phát byte đã thử flush rồi tạo lại đúng một lần, giữ cùng mã lượt ghi và chỉ gửi một tệp. Ca giả lập đầu vào có tiếng nhưng bộ trộn ghi im lặng đã báo đúng và hết báo sau thao tác kết nối lại tiếng. Kiểm thử bản ghi có mic, tiếng hệ thống và tiếng lớp theo các cấu hình có sẵn.
- Khi quota chặn trước phiên tải, trình duyệt vẫn ghi OPFS, lớp vẫn có WebRTC, và Admin thấy lỗi trên đúng lớp. Sau phục hồi, lượt ghi đó tạo và chốt một tệp. Ca F5 khi chưa từng nhận phiên tải cũng lấy lại bản nháp trên OPFS và chốt đúng một tệp sau khi kho phục hồi. OAuth hết hiệu lực trả mã nghiệp vụ cho Admin, và học sinh vẫn vào lớp được. Nếu giáo viên rời phòng khi chưa có phiên tải, bản trên máy sẽ chờ vào lại cùng hồ sơ Chrome.
- Bản publish HTTPS cô lập qua 3/3 ca với Google Drive thật và thư mục gốc đã cấu hình, gồm đóng tab, mất mạng đột ngột và tải lại. Các ca đọc riêng tư bằng Range từ ghế học sinh đều qua. Dữ liệu thử gồm hình và tiếng tổng hợp. MariaDB thử nghiệm dùng schema hiện tại.

## Phát hiện từ lượt 50 phút

Lượt đầu giữ âm thanh liên tục và ghi được 294.873.149 byte trên máy, nhưng khi bấm rời phòng Drive mới nhận 33 MiB. Tệp Drive do tiến trình nền cứu được 81 MiB. Ca này không đạt điều kiện chốt đầy đủ.

Trace trên Chrome cho thấy Drive đã trả `308`, trong khi `fetch` với chuyển hướng thủ công cung cấp `opaqueredirect` và mã 0. Trình duyệt gắn nhầm đây là lỗi tạm thời và tăng thời gian thử lại tới 48 giây. Đã chuyển trường hợp này sang đọc offset Drive qua máy chủ. Chỉ tiến offset theo byte Drive báo. Ca hồi quy yêu cầu ít nhất năm PUT liên tiếp trong cửa sổ kiểm tra, thất bại trên bản trước sửa với ba PUT và qua trên bản sửa.

Lượt chạy lại với Chrome Windows và Drive giả lập qua đủ 3.000 mẫu, mỗi mẫu cách khoảng một giây. Nguồn màn hình xen kẽ cảnh tĩnh và chuyển động. Cùng một tệp nhận 575 PUT trong buổi, khối lớn nhất 512 KiB. Khi bấm **Rời phòng**, lớp báo đã lưu sau 359 ms trong môi trường loopback. Tệp sẵn sàng có 295.433.752 byte, gồm trường hợp flush thêm khi kết thúc so với 295.257.597 byte Chrome đã phát trước thao tác rời. Ghế học sinh đọc được cả đầu và cuối tệp qua HTTP 206.

OPFS xác nhận phần đầu sau 2.055 ms, P95 thời gian xử lý một phần là 7,9 ms. Học sinh nhận màn hình 1280 × 720 với trung vị 15 FPS. RTT và jitter audio P95 đều 1 ms. Đã nhận 151.668 gói audio, mất 0 gói và có 0 khoảng lấy mẫu mà số gói đứng yên. Các số đo này áp dụng cho hai ngữ cảnh Chrome trên cùng máy.

## Kiểm thử và phạm vi phát hành

| Lệnh hoặc ca kiểm thử | Kết quả |
| --- | --- |
| `npm --prefix src/client run build`, `lint` và `format:check` | Qua |
| `dotnet publish src/server/ILW.Api/ILW.Api.csproj -c Release --no-restore --no-self-contained` | Qua trên bản publish cô lập |
| `.venv/Scripts/python.exe scripts/check_project.py` | Qua schema, liên kết và 62 task |
| `recording-resilience.spec.ts` trên Drive giả lập | Qua nhóm Drive và điều tiết. Sau bản sửa `308`, chạy lại 5 ca gồm checkpoint mơ hồ, ưu tiên media, Drive ngắt mạng, F5 trước khi có phiên tải và khôi phục checkpoint |
| Chế độ ghi máy khẩn cấp | Phạm vi thông báo ghế, máy chủ cũ và WebM có tiếng qua trên server bật local recording |
| `classroom.spec.ts` trên Chrome Windows | Ca OAuth, đổi thiết bị, truyền hai chiều và nối lại media qua. Phép kiểm tra thông báo nối lại cũng theo dõi cập nhật văn bản hiện có của React |
| Lượt dài 50 phút trên bản publish sau sửa | Qua. Một tệp 295.433.752 byte, ghế học sinh đọc được đầu và cuối |

CI của commit phần mềm `0984140` đã qua nhóm lớp học hai trình duyệt với TURN xác thực, ghi hình Drive giả lập và kiểm tra schema. [First classroom](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/47682122494) · [Project contracts](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/47682122438)

Thử nghiệm loopback và mẫu RTT tiêm vào không đại diện cho shared uplink vật lý. Nghiệm thu với hai máy thật Windows/macOS, uplink 0,5–10 Mbps, TURN xác thực và IIS/Plesk theo ILW-062 còn chờ môi trường đích. Pilot chỉ ghi tab lớp và dùng chung nguồn Share giữ nguyên điều kiện thử riêng trong kế hoạch. Bản mặc định yêu cầu Toàn màn hình.

Agent review có thể dùng hai câu hỏi sau khi đối chiếu số đo thực tế.

1. Trên uplink chung thực tế, khoảng nghỉ 400 ms, 4 giây và 12 giây có giữ được tiếng và độ rõ chữ, đồng thời tránh để tồn quá nhiều video trước khi rời phòng?
2. Khi giáo viên gặp lỗi Drive trước phiên tải hoặc Chrome dừng giữa buổi, thông báo trên lớp và Admin có đủ rõ để biết phần nào đã chốt và nên dùng lại hồ sơ Chrome nào?

[Kế hoạch V2](../docs/recording-resilience-v2-plan.md) · [Quy trình chốt WebM](../docs/drive-recording-finalization.md)
