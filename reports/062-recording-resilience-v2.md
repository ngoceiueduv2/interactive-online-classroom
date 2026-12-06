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
- Khi quota chặn trước phiên tải, trình duyệt vẫn ghi OPFS, lớp vẫn có WebRTC, và Admin thấy lỗi trên đúng lớp. Sau phục hồi, lượt ghi đó tạo và chốt một tệp. OAuth hết hiệu lực trả mã nghiệp vụ cho Admin, và học sinh vẫn vào lớp được. Các lỗi kho tạm thời có thể tự thử lại. Nếu giáo viên rời phòng khi chưa có phiên tải, bản trên máy sẽ chờ vào lại cùng hồ sơ Chrome.
- Bản publish HTTPS cô lập qua 3/3 ca với Google Drive thật và thư mục gốc đã cấu hình, gồm đóng tab, mất mạng đột ngột và tải lại. Các ca đọc riêng tư bằng Range từ ghế học sinh đều qua. Dữ liệu thử gồm hình và tiếng tổng hợp. MariaDB thử nghiệm dùng schema hiện tại.

## Kiểm thử và phạm vi phát hành

| Lệnh hoặc ca kiểm thử | Kết quả |
| --- | --- |
| `npm --prefix src/client run build`, `lint` và `format:check` | Qua |
| `dotnet publish src/server/ILW.Api/ILW.Api.csproj -c Release --no-restore --no-self-contained` | Qua trên bản publish cô lập |
| `.venv/Scripts/python.exe scripts/check_project.py` | Qua schema, liên kết và 62 task |
| `recording-resilience.spec.ts` trên Drive giả lập | 10 ca ở nhóm Drive và điều tiết. Chạy thêm 4 ca chính sau khi gắn nhịp điều tiết với trạng thái WebRTC, tất cả qua |
| Chế độ ghi máy khẩn cấp | Phạm vi thông báo ghế, máy chủ cũ và WebM có tiếng qua trên server bật local recording |
| `classroom.spec.ts` trên Chrome Windows | Ca OAuth, đổi thiết bị, truyền hai chiều và nối lại media qua. Phép kiểm tra thông báo nối lại đã bổ sung theo dõi khi React cập nhật nội dung trực tiếp của nút văn bản |
| Lượt dài 50 phút | Đang chạy trên bản publish cô lập, cập nhật số đo sau khi chốt và đối chiếu lịch sử |

Thử nghiệm loopback và mẫu RTT tiêm vào không đại diện cho shared uplink vật lý. Nghiệm thu với hai máy thật Windows/macOS, uplink 0,5–10 Mbps, TURN xác thực và IIS/Plesk theo ILW-062 còn chờ môi trường đích. Pilot chỉ ghi tab lớp và dùng chung nguồn Share giữ nguyên điều kiện thử riêng trong kế hoạch. Bản mặc định yêu cầu Toàn màn hình.

[Kế hoạch V2](../docs/recording-resilience-v2-plan.md) · [Quy trình chốt WebM](../docs/drive-recording-finalization.md)
