# Ghi nối tiếp vào Google Drive và khôi phục khi đổi máy

## Quyết định

| Quyết định | Lý do và hệ quả |
| --- | --- |
| Một MediaRecorder, một tệp WebM và một phiên tải tiếp tục cho mỗi lượt ghi liền mạch | Một buổi 50 phút liền mạch tạo một tệp. Chia mỗi 15 giây thành tệp sẽ tạo khoảng 200 tệp và bắt trình phát chuyển đoạn liên tục. Tạm dừng khi học sinh mất kết nối rồi tiếp tục với cùng màn hình giữ nguyên tệp. |
| Giữ WebM VP8/Opus | MediaRecorder trên Chrome đã tạo WebM với màn hình và nguồn âm thanh hiện tại. WebM đã phát được từ phần đầu tải đủ trong thử nghiệm mất đuôi. FLV phát dần được khi máy chủ cung cấp byte đã nhận, và trình phát web thường chuyển FLV thành fragmented MP4 qua Media Source Extensions. Google Drive quản lý việc cho đọc byte ở lớp lưu trữ. |
| Ghi xuống OPFS theo nhịp mục tiêu 2 giây, gửi từng khối phù hợp với Drive | OPFS giữ dữ liệu qua tải lại hoặc đóng trình duyệt. PUT trong buổi học gửi 512 KiB, hoặc 256 KiB nếu đã đủ khối nhỏ và chờ 8 giây. Khối cuối khi rời phòng có thể ngắn hơn. Thời điểm Chrome giao dữ liệu, lượng video đã phát sinh và băng thông quyết định khi Drive xác nhận được dữ liệu. Tín hiệu báo hoạt động vẫn đi riêng theo nhịp 15 giây. |
| Máy chủ chốt từ mốc Drive, kể cả khi máy giáo viên đã tắt | Máy chủ hỏi phiên tải Drive đã nhận đến byte nào. Nếu có dữ liệu, gửi yêu cầu chốt đúng kích thước đó, với thân yêu cầu rỗng. Sau đó kiểm tra MIME, dung lượng và giới hạn của buổi học rồi mới cho xem. Video tiếp tục đi thẳng từ Chrome sang Drive trong lúc ghi. |
| Phân biệt dung lượng Drive đã nhận và tệp sẵn sàng phát | Drive trả mốc byte khi phiên tải còn mở. Người xem chỉ nhận được video sau khi Drive xác nhận tệp đã chốt và MariaDB đã lưu trạng thái. Nếu Chrome cũ còn giữ bản dài hơn, giao diện cho tải bản đó về máy. |
| Dùng schema MariaDB hiện tại | `class_recording_segments` đã có trạng thái, thông tin phiên tải được bảo vệ, kích thước, thời lượng và thời điểm hoạt động. `closing` ghi nhận tín hiệu đóng trang và `finalizing` đánh dấu tiến trình nền đã nhận công việc. Các tệp cũ trong lịch sử vẫn phát theo thứ tự. |

[Google Drive Resumable Upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads#resume_an_interrupted_upload) · [WebM Byte Stream Format](https://www.w3.org/TR/mse-byte-stream-format-webm/) · [FLV qua Media Source Extensions](https://github.com/bilibili/flv.js#overview) · [Sự kiện cuối trang và sendBeacon](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon#sending_analytics_at_the_end_of_a_session)

## Luồng người dùng và khôi phục

| Kịch bản | Kết quả mong đợi |
| --- | --- |
| Giáo viên chọn màn hình khi vào lớp | Hệ thống khóa nút **Ghi hình** sau khi chọn nguồn. Hệ thống đợi đủ hai người, bắt đầu ghi, tiếp tục khi hai người kết nối lại với màn hình cũ. Nếu bỏ qua hộp chọn, giáo viên bấm **Ghi hình** sau. Quản trị viên vẫn có thể bật ghi cho lớp. |
| Bấm **Rời phòng** hoặc dừng chia sẻ màn hình bằng Chrome | Bộ ghi dừng, nhận phần dữ liệu cuối, chốt OPFS rồi tải nốt và xác minh tệp. Giáo viên thấy trạng thái đồng bộ cho tới khi có xác nhận. |
| Đóng tab, điều hướng khỏi phòng hoặc đóng Chrome thông thường | Khi trang chuyển ẩn, Chrome được yêu cầu xuất dữ liệu ghi sớm. Sự kiện `beforeunload` và `pagehide` gửi tín hiệu nhỏ qua `sendBeacon`, với `fetch keepalive` dự phòng. Máy chủ kiểm tra đúng ghế giáo viên và lớp, ghi trạng thái đóng rồi cho Chrome khoảng 12 giây để gửi nốt dữ liệu. `pagehide` dừng MediaRecorder. Chrome có thể hủy lượt tải cuối trong quá trình đóng, nên tiến trình nền chốt theo mốc Drive. |
| Cúp điện, mất mạng dài, Chrome bị kill hoặc sự kiện đóng trang không tới máy chủ | Chrome gửi báo hoạt động định kỳ trong lúc ghi. Mặc định sau 90 giây không thấy báo hoạt động, tiến trình nền kiểm tra lượt ghi còn hoạt động rồi nhận công việc theo trạng thái MariaDB. Nếu Drive đã nhận dữ liệu, máy chủ chốt phần đó và học sinh xem được từ máy khác. Nếu Drive chưa nhận khối nào, phần đã lưu trên máy chỉ có thể khôi phục từ cùng hồ sơ Chrome. |
| F5, mạng chập chờn, tải đuôi bị gián đoạn | Khi hồ sơ Chrome còn OPFS và Drive còn phiên tải, trình duyệt hỏi mốc byte và nối tiếp. Khi Drive đã công bố một bản ngắn hơn, Chrome giữ bản cục bộ và cho tải về nếu còn. |
| Giáo viên đổi máy sau khi tab cũ đóng hoặc máy cũ mất điện | Máy chủ có thể chốt phiên tải cũ dù máy mới không có OPFS của máy cũ. Lượt ghi mới có tệp riêng và dùng chung lịch sử nếu trong cửa sổ nối buổi 10 phút. Một lớp có một ghế giáo viên đang kết nối tại một thời điểm. |
| IIS khởi động lại khi đang chốt hoặc Drive gặp lỗi tạm thời | Tiến trình nền đọc lại trạng thái và ticket trong MariaDB. Một lượt đã nhận để chốt sẽ được thử lại nếu tiến trình dừng giữa chừng. Mã kiểm tra file Drive đã chốt nhằm xử lý trường hợp Drive nhận yêu cầu nhưng ứng dụng chưa kịp lưu kết quả. |
| Mạng yếu, video rất tĩnh hoặc máy giáo viên hết dung lượng | Luồng ghi ưu tiên âm thanh cuộc gọi, có thể hoãn tải lên. Trạng thái phân biệt phần lưu trên máy và phần Drive đã nhận. Có thể mất phần đang nằm trong bộ đệm hoặc một lượt rất ngắn nếu máy mất điện trước khi có khối đầu tiên trên Drive. |
| Link bị khóa, bản ghi bị thu hồi, quá hạn hoặc quá giới hạn dung lượng | Giữ cơ chế quyền xem theo lớp, xác minh kho, giới hạn tệp/buổi, thu hồi và dọn định kỳ. Máy chủ chỉ phát hành tệp đủ điều kiện. |

## Đồng bộ và xử lý cạnh tranh

- Trình duyệt gửi báo hoạt động khoảng 15 giây một lần khi còn nguồn ghi. Cơ chế thích nghi mạng có thể hoãn video tải lên trong lúc nghe nói.
- Chỉ cho một PUT chạy. Khi có hai người trong lớp, bộ điều tiết dùng RTT của cặp ICE đã chọn và mẫu mất gói mới ở đầu nhận. Khi số liệu tốt ổn định, nghỉ ít nhất 400 ms giữa hai PUT. Nếu số liệu thiếu hoặc đường truyền cần theo dõi, nghỉ ít nhất 4 giây. Khi nghẽn, giữ bản trên máy và đánh giá lại sau ít nhất 12 giây. Sau buổi học, trình duyệt có thể gửi tối đa 8 MiB mỗi PUT để hoàn tất phần còn lại nhanh hơn.
- Chrome có thể hiển thị phản hồi tiếp tục `308` thành `opaqueredirect` với mã 0. Trình duyệt giữ chế độ chuyển hướng thủ công và tra offset qua máy chủ nếu không đọc được `Range`. Chỉ gửi khối kế tiếp khi Drive xác nhận đã nhận thêm byte.
- Chỉ cấp phiên tải sau khi Chrome đã trả nguồn Toàn màn hình và máy bắt đầu ghi. Nếu Chrome chưa phát byte, yêu cầu flush một lần, sau đó thử lại encoder một lần trước byte đầu tiên. Khi nguồn có tín hiệu và đường ghi im lặng, thử nối lại bộ trộn một lần rồi báo cho giáo viên nếu lỗi còn tiếp diễn.
- Quota, quyền OAuth, quyền thư mục, quyền lớp và lỗi tạm thời có trạng thái riêng. Giáo viên thấy phần đã chốt trên máy và phần Drive đã xác nhận. Admin thấy tình trạng kho và lỗi tạm thời theo lớp, kể cả khi chưa có phiên tải. Trạng thái theo lớp chỉ giữ trong bộ nhớ tối đa 45 giây và do ghế giáo viên đang ghi báo. Các số byte đã chốt vẫn đi theo bản ghi trong MariaDB.
- Nếu Drive không thể mở phiên tải, Chrome giữ bản nháp OPFS và thử lại với cùng mã lượt ghi. Nếu giáo viên đã rời phòng trước khi phiên tải được cấp, cần vào lại bằng link giáo viên với cùng hồ sơ Chrome để đồng bộ. Khi đã có phiên tải, quá trình chốt sau khi rời phòng không cần chờ giáo viên vào lại.
- Một yêu cầu đóng trang đẩy mốc kiểm tra sớm hơn. Cùng thao tác gửi nhiều lần vẫn dẫn về cùng tệp và cùng phiên tải.
- Quản trị viên có thể dùng **Thử chốt tệp** trong lịch sử lớp. Yêu cầu đi vào cùng hàng xử lý nền khi máy chủ nhận tín hiệu đóng trang hoặc khi báo hoạt động cuối đã cách ít nhất 20 giây. Phòng đang báo lượt ghi đó hoạt động sẽ từ chối yêu cầu. Tệp sẵn sàng có nút tải qua quyền xem của lớp.
- Tiến trình nền duyệt theo nhóm giới hạn mỗi 5 giây. MariaDB xác nhận quyền nhận xử lý theo trạng thái, thời điểm và cùng ticket. Trong lúc phòng còn báo chính lượt ghi đó đang hoạt động, tiến trình nền đợi. Lượt ghi trên máy mới có ID riêng.
- Khi Drive đã nhận nhiều byte hơn dữ liệu cục bộ, trình duyệt giữ bản cục bộ. Khi Drive công bố bản ngắn hơn, ứng dụng báo có thể tải bản trên máy. Chỉ xóa OPFS tự động sau khi có xác nhận cho kích thước tương ứng.
- Mốc 90 giây là thời gian chờ tính từ báo hoạt động gần nhất. Thời gian phát được còn phụ thuộc lịch chạy tiến trình nền, độ trễ Drive và khả năng giữ ứng dụng IIS hoạt động.

## Bằng chứng kỹ thuật từ Drive thật

Trước khi tích hợp, thử tải 512 KiB đầu của một WebM Chrome và bỏ gần 1,8 MiB đuôi. Drive trả `308` cùng `Range: bytes=0-524287`. Yêu cầu đọc tệp đang mở trả `416`. Một yêu cầu `PUT` rỗng với header `Content-Range: bytes */524288` trả `200`. Tệp tải lại đủ 524.288 byte, Chrome phát được hình 640 pixel đến hết 1,065 giây của phần còn lại. Một mẫu độc lập 256 KiB cũng chốt được và phát hết 2,036 giây. Các mẫu là video tổng hợp.

## Kiểm tra khi review

1. Ghi qua hai mốc OPFS trở lên và đối chiếu lịch sử, dữ liệu Drive và mã tệp. Một lượt ghi duy trì một mã tệp trong cả hai mốc.
2. Bấm **Rời phòng** trước khi đủ một khối 256 KiB. Xác nhận phần ngắn được gửi như khối cuối và xem được từ ghế học sinh.
3. Đóng tab bằng thao tác đóng thông thường. Xác nhận có yêu cầu `/close` và trình phát nhận được tệp đã xác minh từ phía học sinh.
4. Ngắt mạng của Chrome giáo viên rồi tắt phiên trình duyệt. Sau thời gian chờ máy chủ, học sinh mở được phần Drive đã nhận. Giáo viên mở link từ hồ sơ Chrome khác và bắt đầu lượt ghi mới trong cùng buổi.
5. Tải lại Chrome giáo viên trong lúc đang ghi. Nếu còn tệp OPFS, xác nhận có thể gửi nốt hoặc tải bản trên máy nếu máy chủ đã chốt một bản ngắn hơn.
6. Dừng tiến trình máy chủ trong lúc Drive nhận lệnh chốt, sau đó chạy lại. Đối chiếu trạng thái MariaDB và Drive. Kiểm tra một yêu cầu đọc từ lớp khác và một bản ghi đã thu hồi đều bị từ chối.
7. Trên host Plesk đích, kiểm tra `/health/ready`, cấu hình đúng thư mục Drive, quyền đọc/phát theo lớp và chất lượng âm thanh với mic và màn hình thật.
