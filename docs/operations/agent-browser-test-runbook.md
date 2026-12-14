# Kịch bản Acceptance Test cho AI agent

Tài liệu này hướng dẫn agent kiểm thử sản phẩm **như một người dùng thực sự**. Agent không bắt đầu bằng kiểm tra API, schema, nguồn hoặc kết quả unit test. Agent phải đóng vai một quản trị viên, một giáo viên và một học sinh, dùng trình duyệt để hoàn thành các việc học và quản trị bình thường.

Mỗi kịch bản được chấp nhận khi người dùng:

1. Hiểu màn hình đang ở bước nào.
2. Thao tác được bằng giao diện, không cần sửa URL, gọi API hoặc dùng DevTools.
3. Thấy thông báo tiến trình, thành công hoặc lỗi đúng lúc.
4. Tải lại trang hoặc kết nối lại mà dữ liệu đã lưu không mất.
5. Hoàn thành công việc với hai tab trình duyệt độc lập, giống hai người trên hai máy.

DevTools, request, console và Playwright chỉ dùng để thu bằng chứng sau khi phát hiện lỗi hoặc khi một kịch bản bị chặn. Chúng không được thay thế việc kiểm chứng bằng UI.

## 1. Cách agent nhập vai

Agent phải dùng đúng ba vai:

| Vai | Tên dùng trong tài liệu | Tình huống |
|---|---|---|
| Quản trị viên | `Admin` | Người tạo hồ sơ, lớp, tài liệu và lấy link cho giáo viên/học sinh. |
| Giáo viên | `Teacher` | Người vào lớp, gọi, chia sẻ, điều khiển tài liệu, chấm và nhận xét bài. |
| Học sinh | `Student` | Người làm bài, nói chuyện, vẽ, xem nhận xét và quay lại học tiếp. |

Quy ước browser:

- `Admin` dùng một tab riêng và giữ đăng nhập quản trị.
- `Teacher` và `Student` dùng hai browser context/profile độc lập.
- Không chia cookie, local storage, camera, mic hoặc trạng thái tab giữa Teacher và Student.
- Không dùng cùng context để “giả vờ” hai người.
- Không dùng tự động hóa API để tạo dữ liệu. Dữ liệu phải được tạo bằng giao diện Admin.

Thông tin cần cung cấp trước khi chạy:

```text
BASE_URL=<origin HTTPS>
ADMIN_USERNAME=<tài khoản quản trị staging>
ADMIN_PASSWORD=<mật khẩu staging>
TARGET_KIND=local|staging|production-authorized
```

Nếu target là production, phải có xác nhận production-authorized và chỉ dùng lớp/hồ sơ có tiền tố `AGENT-QA-`.

## 2. Hành vi của agent

Agent phải thử sản phẩm như người mới bắt đầu:

- Đọc heading, button, status và thông báo trên màn hình trước khi bấm.
- Ưu tiên nhãn người dùng: button, field, link, dialog; không bấm bằng CSS selector mờ nghĩa nếu có selector theo role.
- Chờ trạng thái ổn định sau mỗi thao tác. Không bấm liên tục để “vượt lỗi”.
- Không sửa URL trực tiếp ngoại trừ lần mở trang chủ, trang `/admin` và link phòng do Admin sao chép.
- Không gọi endpoint, import script hoặc thao tác database để hoàn thành một bước người dùng.
- Nếu gặp lỗi không hiểu, mở lại bước từ đầu một lần và ghi lại hai phản ứng trên UI. Chỉ dùng DevTools nếu lỗi lặp lại.
- Khi cần gõ nội dung, dùng tiếng Việt có dấu, câu ngắn, dấu câu và xuống dòng.
- Khi cần nói, nói ít nhất 10 giây; để im ít nhất 5 giây; kiểm tra meter/speaker thay vì chỉ nhìn icon.

## 3. Quy tắc dữ liệu thử

Dùng dữ liệu có thể nhận diện và dọn sau:

```text
Tên giáo viên: AGENT-QA Teacher <thời gian UTC>
Tên học sinh: AGENT-QA Student <thời gian UTC>
Tên lớp: AGENT-QA Lớp <thời gian UTC>
Câu trả lời: câu tổng hợp, không chứa tên, liên hệ hoặc dữ liệu thật
```

Không nhập:

- Tên, email, số điện thoại hoặc lớp thật của học sinh.
- Mật khẩu ngoài tài khoản staging được cấp.
- Nội dung sách, bản ghi hoặc dữ liệu cá nhân chưa được phép.
- Hình màn hình riêng tư hoặc desktop chứa thông báo cá nhân.

Sau khi chạy, ghi prefix lớp/hồ sơ đã tạo để chủ dự án có thể dọn. Agent không tự xóa lớp nếu chưa được yêu cầu.

## 4. Tiêu chí đánh giá

Mỗi yêu cầu kết thúc bằng một trong:

- **ĐẠT**: hành trình hoàn thành và kết quả đúng sau reload/reconnect theo yêu cầu.
- **KHÔNG ĐẠT**: người dùng bị mất dữ liệu, làm sai vai trò, bị kẹt, nhận kết quả sai hoặc không có cách khôi phục.
- **BỊ CHẶN**: thiếu tài khoản, mic/camera, màn hình, TURN, Drive, dữ liệu sách hoặc dịch vụ ngoài.
- **CHƯA CHẠY**: kịch bản ngoài phạm vi đợt chạy.

Không đánh giá “ĐẠT” chỉ vì trang mở được hoặc một icon xuất hiện. Mỗi lần báo ĐẠT phải có:

- Hành động cuối cùng của người dùng.
- Điều nhìn thấy sau thao tác.
- Kết quả sau reload/reconnect nếu kịch bản yêu cầu.
- Ảnh đã che token, mật khẩu và dữ liệu nhạy cảm.

Nếu xảy ra lỗi, trả về:

- Người dùng đang đóng vai gì.
- Ba đến năm bước dẫn đến lỗi.
- Text chính xác đang hiện.
- Điều agent mong đợi theo góc nhìn người dùng.
- Một ảnh màn hình đã khử dữ liệu.
- Cách tiếp tục hoặc điểm bị kẹt.

## 5. Acceptance journey A — Người quản trị chuẩn bị lớp

### A1. Vào trang và đăng nhập

**Người dùng muốn:** mở trang quản trị và vào tài khoản của mình.

1. Mở `BASE_URL`.
2. Xác nhận đây là trang MathBook English, không có màn đăng nhập bắt buộc ở trang chủ.
3. Mở privacy và terms từ link công khai, rồi quay lại.
4. Mở `BASE_URL/admin`.
5. Nhập sai mật khẩu một lần.
6. Xác nhận có thông báo lỗi dễ hiểu và form vẫn cho sửa.
7. Nhập tài khoản đúng và đăng nhập.

**Chấp nhận khi:**

- Trang công khai có link vào quyền riêng tư, điều khoản và hướng dẫn cần link phòng.
- Đăng nhập sai không vào được.
- Đăng nhập đúng mở phần “Lớp học”.
- Không còn hiện mật khẩu sau khi đăng nhập.
- Reload vẫn giữ session quản trị hợp lệ trong lượt chạy.

### A2. Tạo hai hồ sơ

**Người dùng muốn:** thêm một giáo viên và một học sinh mà không cần tạo mật khẩu cho họ.

1. Chọn “Hồ sơ”.
2. Bấm “Thêm hồ sơ”.
3. Chọn vai trò giáo viên, nhập tên `AGENT-QA Teacher ...`, lưu.
4. Thêm hồ sơ học sinh với tên `AGENT-QA Student ...`.
5. Tìm/lọc danh sách để xác nhận cả hai hồ sơ.
6. Reload trang và tìm lại.

**Chấp nhận khi:**

- Form chỉ yêu cầu thông tin cần thiết.
- Không bắt người quản trị nhớ hay nhập ID nội bộ.
- Hồ sơ hiện đúng vai trò và tên.
- Tên tiếng Việt dài không bị cắt làm mất ý nghĩa.
- Reload không mất hồ sơ.

### A3. Tạo lớp và gửi đúng link

**Người dùng muốn:** tạo lớp cho đúng cặp và gửi đúng link cho mỗi người.

1. Quay lại “Lớp học”.
2. Bấm “Tạo lớp”.
3. Nhập tên lớp prefix `AGENT-QA`.
4. Chọn đúng giáo viên và học sinh vừa tạo.
5. Bấm “Tạo link lớp”.
6. Đọc dialog và xác nhận có hai field: link giáo viên và link học sinh.
7. Dùng nút sao chép; xác nhận clipboard có đúng link từng vai trò.
8. Mở “Quản lý link”, đóng dialog, reload và tìm lại lớp.
9. So sánh hai link với trước reload.

**Chấp nhận khi:**

- Có đúng hai link khác nhau.
- Link giữ nguyên sau reload.
- Người quản trị biết rõ link nào gửi cho ai.
- Tìm lớp bằng tên không dấu hoặc một phần tên vẫn ra đúng lớp.
- Không hiện token/link mời trong thông báo công khai hoặc URL trang quản trị.

### A4. Khoá và mở lại lớp

**Người dùng muốn:** tạm thời ngừng người mới vào lớp nhưng không ngắt lớp đang học.

1. Giữ Teacher và Student trong lớp theo journey B.
2. Trong Admin, mở “Quản lý link”.
3. Bấm “Tạm khóa link”.
4. Mở một tab thứ ba/context mới bằng một link đã sao chép.
5. Quan sát tab mới bị từ chối nhưng hai tab hiện tại vẫn sử dụng được.
6. Mở khóa lại bằng Admin.
7. Thử reload tab thứ ba hoặc vào lại bằng link.

**Chấp nhận khi:**

- Hai người đang học không bị đá ra.
- Người mới không nhận ghế khi link đang khóa.
- Mở lại dùng được cùng link cũ, không cần tạo lớp mới.

## 6. Acceptance journey B — Hai người vào đúng một lớp

### B1. Vào lớp lần đầu

1. Dán link Teacher vào context giáo viên.
2. Dán link Student vào context học sinh.
3. Ở mỗi phía đọc màn hình Join trước khi bấm.
4. Chọn/nghe thử thiết bị nếu giao diện cung cấp.
5. Cấp mic/camera khi Chrome hỏi.
6. Mỗi phía bấm “Vào phòng”.

**Chấp nhận khi:**

- Cả hai thấy tên lớp họ vừa tạo.
- Không lẫn vai trò giáo viên/học sinh.
- Cuối cùng cả hai thấy trạng thái “Đã kết nối”.
- Người dùng không được phép vào ghế đã có người khác.
- Lớp có thể mở dù chưa gắn tài liệu.

### B2. Nói chuyện và tắt/bật thiết bị

1. Teacher nói một câu rõ ràng trong 10 giây.
2. Student xác nhận nghe được và meter remote thay đổi.
3. Student nói lại 10 giây.
4. Student tắt mic, nói thử; Teacher không nghe.
5. Student bật lại mic.
6. Mỗi phía tắt/bật camera.
7. Đóng/mở lại menu mic/camera và đổi thiết bị nếu có nhiều thiết bị.

**Chấp nhận khi:**

- Âm thanh đi được hai chiều.
- Meter phản ứng với tiếng nói, trở về im khi mute.
- Mute không vô tình kéo theo camera hoặc ghi hình.
- Tắt camera không làm mất mic.
- Đổi thiết bị sai vẫn giữ thiết bị cũ nếu giao diện báo lỗi.

### B3. Chia sẻ màn hình

1. Teacher bấm “Chia sẻ màn hình”.
2. Chọn mục “Toàn màn hình”, chọn một màn hình chứa tài liệu tổng hợp.
3. Student xác nhận nhìn thấy đúng màn hình trong khung “Màn hình chia sẻ”.
4. Teacher giữ mic hoạt động và hỏi một câu.
5. Student thử bấm chia sẻ khi Teacher đang chia sẻ.
6. Teacher dừng chia sẻ bằng nút app hoặc nút stop của Chrome.
7. Student mới được chia sẻ sau đó và Teacher nhìn thấy.

**Chấp nhận khi:**

- Chỉ có một người chia sẻ tại một thời điểm.
- Mic vẫn hoạt động khi share.
- Hai bên biết ai đang chia sẻ.
- Khi bấm cancel picker, lớp không bị kẹt hay giữ slot share.
- Dừng share đưa cả hai về trạng thái dùng được bình thường.

### B4. Reload và rời phòng

1. Trong lúc lớp đang kết nối, reload Teacher.
2. Teacher tự trở lại lớp đúng vai trò.
3. Reload Student.
4. Teacher bấm “Rời phòng”, reload.
5. Làm tương tự với Student.

**Chấp nhận khi:**

- Reload trong tab đang học khôi phục vị trí và lựa chọn mute/camera.
- Rời phòng là hành động có chủ đích: sau reload người đã rời không tự vào lại.
- Ghế và thiết bị cũ không bị treo khi người dùng mở lại link sau đó.

### B5. Tài khoản thứ ba không chiếm chỗ

1. Khi Teacher đang trong phòng, mở cùng link Teacher trong context thứ ba.
2. Nhấn “Vào phòng”.
3. Thử link Student đang bận tương tự.

**Chấp nhận khi:**

- Context thứ ba nhận thông báo ghế đang bận.
- Người đang học không bị ngắt.
- Không xuất hiện hai người cùng một vai trò trong lớp.

## 7. Acceptance journey C — Học bằng PDF, ảnh và SVG

### C1. Giáo viên gắn tài liệu

1. Trong Admin, mở “Quản lý link” của lớp đang test.
2. Chọn “Tài liệu tương tác mẫu”.
3. Bấm “Gắn tài liệu” rồi đóng dialog.
4. Quay lại Teacher đang trong lớp và chọn/mở tài liệu nếu UI yêu cầu.
5. Teacher đổi qua PDF, PNG và SVG.

**Chấp nhận khi:**

- Người dùng thấy tài liệu đã được gắn, không chỉ thấy request thành công.
- Trang cũ không bị trắng khi trang mới đang tải.
- PDF, ảnh và SVG đều hiện rõ.
- Nếu tài liệu lỗi, có nút/thông báo “Thử lại”.

### C2. Teacher điều khiển lớp, Student vẫn được tự đọc

1. Teacher đổi sang trang 2, phóng to và cuộn xuống.
2. Student quan sát màn hình theo Teacher.
3. Khi Teacher không thao tác, Student tự đổi trang, zoom hoặc cuộn.
4. Teacher đổi tiếp trang 3.
5. Student kiểm tra view quay theo hành động mới của Teacher.
6. Trong lúc Student gõ tiếng Việt bằng IME, Teacher chuyển trang/zoom.

**Chấp nhận khi:**

- Hành động mới của Teacher đưa Student tới đúng tài liệu/trang/view.
- Student vẫn có thể tự đọc khi Teacher đứng yên.
- IME không bị huỷ chữ đang gõ.
- Toolbar không che nội dung học.

### C3. Student làm bài

1. Student nhập câu trả lời có dấu vào ô text.
2. Student xuống dòng bằng ô multiline.
3. Student thử nhập sai kiểu số nếu có field number.
4. Student chọn đáp án đơn và nhiều lựa chọn.
5. Quan sát trạng thái chưa lưu/đang lưu/đã lưu.
6. Reload Student sau khi đã thấy “Đã lưu”.
7. Quay lại đúng câu hỏi và đọc lại đáp án.

**Chấp nhận khi:**

- Đáp án hiện tức thời nhưng không giả mạo trạng thái đã lưu trước khi server xác nhận.
- Sau “Đã lưu”, reload vẫn còn đáp án.
- Field số/lựa chọn từ chối giá trị không hợp lệ với thông báo hiểu được.
- Không ghi đè bài học khác hoặc câu hỏi khác.

### C4. Viết tay, highlight và hoàn tác

1. Student dùng bút vẽ lời giải.
2. Dùng highlighter đánh dấu một dòng.
3. Dùng eraser/undo.
4. Teacher nhìn nét của Student trong khi vẽ.
5. Teacher và Student vẽ cùng lúc ở vùng khác nhau.
6. Reload cả hai.

**Chấp nhận khi:**

- Đang vẽ có preview mượt.
- Nét cuối xuất hiện đúng một lần và vẫn còn sau reload.
- Undo/eraser không xóa âm thầm bài của người khác.
- Không mất nét đã “Đã lưu”.

### C5. Ghi chú và feedback

1. Student gắn một ghi chú vào trang/câu hỏi.
2. Teacher mở ghi chú và xác nhận đúng vị trí.
3. Teacher lưu trạng thái và nhận xét cho cùng câu hỏi.
4. Student đọc feedback.
5. Student sửa note của mình rồi xóa.
6. Reload cả hai.

**Chấp nhận khi:**

- Feedback không thay câu trả lời của Student.
- Note/feedback gắn đúng trang và câu hỏi.
- Mỗi người chỉ sửa/xóa note thuộc quyền sở hữu.
- Cả hai đọc lại được sau reload.

## 8. Acceptance journey D — Chat và tiếp tục ngày khác

### D1. Chat trong giờ học

1. Teacher gửi tin nhắn.
2. Student trả lời bằng tiếng Việt.
3. Dùng Shift+Enter để xuống dòng, Enter để gửi.
4. Trong lúc nhập bằng IME, nhấn Enter đúng thời điểm composition.
5. Cuộn lên tin cũ, để Teacher gửi tin mới.
6. Nhấn “Tin mới”.

**Chấp nhận khi:**

- Tin nhắn chỉ xuất hiện đúng lớp.
- Shift+Enter xuống dòng.
- IME không gửi câu dở.
- Khi đọc lịch sử, tin mới không kéo mất vị trí.
- “Tin mới” đưa về cuối.

### D2. Mất mạng khi gửi tin và bài

1. Sau khi Student đã vào lớp, ngắt mạng thiết bị. Nếu agent chỉ có browser control, dùng chế độ Offline của browser như một phép suy giảm môi trường đã được cho phép.
2. Gửi một tin chat.
3. Sửa một đáp án và vẽ thêm một nét.
4. Đọc status; xác nhận UI không nói đã lưu thành công.
5. Reload nếu còn offline.
6. Bật mạng lại và đợi.

**Chấp nhận khi:**

- Người dùng thấy rõ nội dung đang chờ/pending.
- Bài viết đang gõ không biến mất.
- Khi mạng trở lại, nội dung gửi đúng thứ tự và đúng một lần.
- Bản đã lưu không bị nhân đôi.
- Nếu không gửi được, có hành động “Gửi lại” hoặc thông báo khắc phục.

### D3. Quay lại lớp ngày sau

1. Rời cả hai ghế.
2. Mở lại cùng hai link trong session/browser sau đó.
3. Mở tài liệu đã dùng.

**Chấp nhận khi:**

- Cùng workspace mở được câu trả lời, nét, note, feedback và chat trước đó.
- Tài liệu từng được gắn không biến thành trang rỗng.
- Buổi mới có lịch sử riêng nhưng state học tập tiếp tục từ cũ.

## 9. Acceptance journey E — Chấm bài, nghe và học một mình

### E1. Listening và chấm bài

1. Mở bài listening đã được chuẩn bị.
2. Teacher bấm Play/Pause.
3. Student nghe và xác nhận theo Teacher khi Teacher hiện diện.
4. Student lưu câu trả lời rồi bấm kiểm tra/chấm bài.
5. Teacher mở kết quả và để feedback.
6. Student sửa một câu, lưu và chấm lại.

**Chấp nhận khi:**

- Audio phát đúng phía và đồng bộ theo hành động Teacher.
- Khi chỉ Student học một mình, điều khiển local vẫn dùng được.
- Chỉ câu đã “Đã lưu” được chấm.
- Kết quả cũ hết hiệu lực khi đáp án revision thay đổi.
- Đáp án/tiêu chí chấm riêng tư không hiển thị cho Student trước quy tắc cho phép.

### E2. Hint và Tutor solo study

1. Để Student ở một mình trong tài liệu có hint.
2. Student mở hint ở một câu hỏi cụ thể.
3. Đóng hint và hoàn thành bài.
4. Để Teacher vào lớp.
5. Student thử mở hint cùng vị trí.

**Chấp nhận khi:**

- Hint đúng trang/câu hỏi và chỉ giúp theo dữ liệu đã soạn.
- Khi Teacher hiện diện, hint bị khóa/đóng theo quy tắc.
- Tutor progress chỉ thuộc đúng workspace/document.
- Không hiện khóa provider hoặc dữ liệu bí mật trong UI Student.

## 10. Acceptance journey F — Kết nối chập chờn

### F1. Mất mạng ngắn

1. Giữ lớp, mic và share đang hoạt động.
2. Ngắt mạng/WebSocket ở Teacher trong vài giây.
3. Quan sát thông báo và không bấm thao tác khác.
4. Bật mạng lại.

**Chấp nhận khi:**

- UI nói đang nối lại, không giả vờ vẫn ổn định.
- Cả hai trở lại kết nối mà không cần tạo lớp mới.
- Share ngắn được giữ hoặc cho thao tác bắt đầu lại rõ ràng.
- Audio/video phục hồi; không còn banner lỗi cũ khi đã ổn định.

### F2. Đổi Wi-Fi/4G hoặc vào lại nhanh

1. Nếu môi trường cho phép, đổi mạng của một người trong lúc gọi.
2. Nếu dùng cùng thiết bị, mở lại tab bằng cùng profile.
3. Không đổi account/link.

**Chấp nhận khi:**

- Tab cùng profile tiếp quản đúng ghế.
- Tab cũ bị dừng rõ ràng nếu còn sống.
- Không có hai seat hoạt động cùng lúc.
- Không mất đáp án đã ACK.

## 11. Acceptance journey G — Ghi hình

Chỉ chạy các bước Drive live khi `DRIVE_MODE=live` và môi trường dùng thư mục Drive thử riêng. Nếu không, đánh dấu các ca Drive là **BỊ CHẶN/CHƯA CHẠY**, không lấy recording giả lập làm bằng chứng recording thật.

### G1. Thu một mẫu ngắn

1. Dùng một màn hình chỉ chứa nội dung tổng hợp.
2. Teacher bấm “Ghi hình”.
3. Hủy picker một lần để kiểm tra quay lại bình thường.
4. Bấm ghi lại, chọn “Toàn màn hình”.
5. Nói ở cả Teacher và Student trong 60–90 giây.
6. Hiện tài liệu có chữ đọc được; cuộn/annotation một lần.
7. Bấm Stop hoặc dùng nút dừng của Chrome.

**Chấp nhận khi:**

- Trước khi chọn nguồn, Student không thấy recording status giả.
- Khi ghi thật, cả hai thấy trạng thái ghi tương ứng.
- File phát được.
- Màn hình và chữ đọc được ở tốc độ bình thường.
- Có thể nghe cả hai giọng và âm thanh đồng bộ.
- Status biến mất sau khi dừng; không còn track/capture.

### G2. Ghi qua gián đoạn

1. Bắt đầu recording.
2. Ngắt/kết nối lại mạng ngắn.
3. Reload Teacher khi upload/backlog đang chạy.
4. Quay lại cùng link.
5. Đợi recording upload/finalize hoàn tất.
6. Mở lịch sử bản ghi và phát lại.

**Chấp nhận khi:**

- UI nêu rõ đang ghi, giữ trên máy hoặc đang lưu Drive.
- Người dùng thấy phần trăm/dung lượng còn lại khi applicable.
- Đóng/reload khi còn backlog có cảnh báo.
- Mở lại không tải trùng thành nhiều bản.
- Partial recording được gắn nhãn; bản đủ thay thế bản thiếu theo thiết kế.

### G3. Lỗi Drive hoặc mic

1. Nếu fixture cho phép, làm token Drive hết hạn.
2. Thử bật/ghi hình.
3. Quay lại học, chat và tài liệu bình thường.
4. Từ chối mic ở màn hình Chrome và vào lớp lại.

**Chấp nhận khi:**

- Lỗi Drive không làm hỏng lớp học.
- Có thông báo “cần cấp lại quyền” hoặc lỗi cụ thể.
- Thiếu mic chỉ ảnh hưởng mic; camera, tài liệu và chat vẫn dùng được.
- Người dùng không bị kẹt ở picker vô thời hạn.

## 12. Acceptance journey H — Quản trị sau buổi học

### H1. Xem lịch sử và chat

1. Admin mở lớp vừa học.
2. Mở lịch sử.
3. Mở lịch sử chat.
4. Xác định số buổi, thời gian hai người cùng có mặt.
5. Đối chiếu với vài lần reload/reconnect đã làm.

**Chấp nhận khi:**

- Reload trong cùng buổi không tạo nhiều buổi giả.
- Gián đoạn ngắn không cắt paired duration sai.
- Chat và lịch sử không trộn lớp khác.

### H2. Báo cáo tháng

1. Mở mục “Báo cáo”.
2. Chọn tháng của lượt test.
3. Xem theo lớp, giáo viên và học sinh.
4. Xuất CSV và mở file.

**Chấp nhận khi:**

- Tên hiển thị giống nhau nhưng hồ sơ khác ID không bị gộp.
- CSV đúng tháng, đúng lớp, đúng paired duration.
- File không chứa chat, link mời hoặc dữ liệu học tập nhạy cảm.

## 13. Điều chưa được gọi là nghiệm thu người dùng

Các mục sau phải ghi riêng **BỊ CHẶN/CHƯA CHẠY** nếu agent chưa có điều kiện:

- Hai máy thật trên hai mạng độc lập.
- Chrome Windows và macOS với mic/camera vật lý.
- Direct P2P và forced TURN thật.
- Google Drive thật với OAuth riêng.
- Màn hình đa monitor.
- Uplink suy giảm 1/2/5 Mbps.
- Soak 90 phút.
- MariaDB/HTTPS/WSS và rollback staging thực.

Thiết bị giả của Playwright, recording fixture và TURN local chỉ chứng minh luồng phần mềm, không phải trải nghiệm người dùng thật.

## 14. Phần kỹ thuật hỗ trợ

Từ mục 15 trở đi là ma trận kiểm thử kỹ thuật và lệnh phụ trợ. Chỉ dùng sau khi các journey phía trên đã chạy, hoặc để chẩn đoán một lỗi đã nhìn thấy qua UI.

## 15. Hợp đồng thực thi kỹ thuật

Agent phải:

- Chỉ kiểm thử URL do chủ dự án cung cấp hoặc URL staging/local riêng.
- Dùng tài khoản, lớp, hồ sơ và câu trả lời tổng hợp. Không tạo hoặc truy cập dữ liệu học sinh thật.
- Không đọc, sao chép hoặc đưa secret vào ảnh, log, báo cáo hay câu trả lời cuối.
- Không chạy migration, đổi cấu hình, xóa DB, đổi quyền website hoặc triển khai production khi chưa được yêu cầu riêng.
- Không đánh dấu là đạt chỉ vì nút hiện hoặc request trả về 200. Phải kiểm chứng trạng thái người dùng nhìn thấy, persistence sau reload và khả năng phục hồi.
- Dừng nếu `BASE_URL` là production nhưng không có xác nhận rõ ràng và dữ liệu thử riêng.

Mỗi kết quả phải có một trong bốn trạng thái:

- **PASS**: kiểm chứng thành công bằng thao tác và/hoặc bằng chứng.
- **FAIL**: hành vi khác tiêu chí, kèm bước tái hiện tối thiểu, HTTP status, ảnh và console/network bị lỗi.
- **BLOCKED**: thiếu quyền, cấu hình, thiết bị, migration, mạng, TURN hoặc Drive.
- **NOT RUN**: ngoài phạm vi của lượt chạy hiện tại; phải nêu rõ lý do.

## 16. Tóm tắt kỹ thuật dự án

Interactive Online Classroom là lớp học 1–1 xoay quanh tài liệu PDF, ảnh hoặc SVG:

- ASP.NET Core .NET 10 phục vụ API, SignalR và frontend Vite trên cùng origin.
- MariaDB lưu lớp, hồ sơ, chat, câu trả lời, nhận xét, chú thích, lịch sử buổi học và metadata bản ghi.
- Hai người dùng dùng hai link capability riêng. Tối đa đúng một giáo viên và một học sinh cho mỗi lớp.
- WebRTC truyền mic/camera/chia sẻ màn hình trực tiếp; TURN chỉ là đường dự phòng.
- Frontend giữ pending outbox trong trình duyệt để phục hồi sau reconnect/reload.
- Bản ghi local hoặc Google Drive được tạo trực tiếp từ trình duyệt; dữ liệu media không đi qua API server.
- Nội dung sách là phiên bản bất biến trong `lesson-content`; dữ liệu riêng tư cho Tutor nằm trong `private-rubrics`.

Kiến trúc và hợp đồng chính:

- [Phạm vi sản phẩm](../specs/product.md)
- [Kiến trúc](../specs/architecture.md)
- [Luồng giao diện học tập](../specs/learning-ux.md)
- [Lưu dữ liệu](../specs/state-and-data.md)
- [Giao thức realtime](../specs/realtime-protocol.md)
- [Media và recording](../specs/media-recording.md)
- [Kế hoạch kiểm thử](quality-and-testing.md)
- [Triển khai IIS/Plesk](../../deploy/english.mathbook.vn/README.md)

## 17. Thông tin đầu vào bổ sung

Chủ dự án hoặc orchestration phải cung cấp:

```text
BASE_URL=<origin HTTPS hoặc local URL>
ADMIN_USERNAME=<tài khoản quản trị staging>
ADMIN_PASSWORD=<mật khẩu staging>
TARGET_KIND=local|staging|production-authorized
```

Các trường tùy chọn:

```text
TURN_EXPECTED=yes|no
DRIVE_MODE=disabled|mock|live
REAL_DEVICES=yes|no
MULTI_NETWORK=yes|no
ILW_TEST_READING_EXPLORER=<version đã cài>
EVIDENCE_DIR=<thư mục kết quả ngoài repo>
```

Nếu chưa có class thử, agent tạo:

- Một hồ sơ giáo viên tổng hợp.
- Một hồ sơ học sinh tổng hợp.
- Một lớp có prefix `AGENT-QA-<UTC timestamp>`.
- Các hồ sơ/lớp dùng cho kiểm thử link, lịch sử và report được ghi trong kết quả để người sở hữu có thể dọn sau.

Quy ước tên tab:

- `T`: tab giáo viên.
- `S`: tab học sinh.
- `A`: tab quản trị.
- `X`: tab hoặc context thứ ba dùng kiểm tra ghế trùng/lĩnh vực workspace khác.

`T` và `S` phải thuộc hai browser context/profile độc lập; không chia cookie hoặc storage. `A` có session quản trị riêng.

## 18. Chuẩn bị browser và bằng chứng kỹ thuật

1. Dùng Chrome desktop hiện hành, Windows hoặc macOS.
2. Cho phép mic, camera, chia sẻ màn hình, clipboard và download trên `BASE_URL`.
3. Ghi lại browser/OS, độ phân giải, loại mạng và giờ bắt đầu.
4. Mở DevTools một lần ở `A`, `T` và `S` để theo dõi:
   - Console error.
   - Request HTTP 4xx/5xx.
   - WebSocket thất bại.
   - Request chứa token, SDP, ICE, đáp án, chat hoặc payload ghi hình không được lưu trong bằng chứng.
5. Ảnh chụp phải bỏ token trong fragment URL, tên/mật khẩu, nội dung học sinh thật và link mời.
6. Với test lỗi: chụp UI, trạng thái console, request/response metadata đã lược bỏ dữ liệu nhạy cảm và tối đa năm thao tác tái hiện.
7. Không chụp recording chứa màn hình cá nhân. Dùng trang tổng hợp hoặc màn hình kiểm thử riêng.

## 19. Preflight kỹ thuật

### PF-01: Chẩn đoán bản phát hành

- Mở `BASE_URL/health/live`.
- Mở `BASE_URL/health/ready`.
- Mở `BASE_URL/`, `/privacy`, `/terms`, `/robots.txt`, `/sitemap.xml`, `/room`, `/admin`.

Tiêu chí:

- `/health/live` và `/health/ready` đều HTTP 200.
- Nếu live 200 nhưng ready 503: **BLOCKED deployment/database/schema**, không tiếp tục test ghi dữ liệu. Ghi response body đã loại bỏ thông tin nhạy cảm.
- Trang chủ, chính sách, điều khoản, robots và sitemap phải tải.
- `/room` không có token phải hiện “Cần link vào phòng”.
- `/admin` phải hiện đăng nhập và không index (`X-Robots-Tag: noindex` khi kiểm tra network).

### PF-02: Xác định phiên bản

- Xác nhận `GET /api/v1/brand` trả 200.
- Ghi release marker nếu server cung cấp `/release.txt`.
- Không tiếp tục nếu frontend, API và health cho thấy các bản không đồng nhất.

### PF-03: Tạo dữ liệu tổng hợp

- Đăng nhập `A`.
- Đảm bảo hồ sơ `teacher1` và `student1` có sẵn, hoặc tạo hồ sơ mới.
- Tạo lớp thử, mở “Quản lý link”.
- Ghi lại hai link trong bộ nhớ riêng của agent, không đưa link vào báo cáo.
- Kiểm tra link hai vai trò khác nhau và có pattern `/room#<64 hex>`.

## 20. Ma trận kiểm chứng giao diện hỗ trợ

Thực hiện lần lượt. Nếu một bước P0/P1 fail, vẫn chạy các nhóm độc lập nhưng không tuyên bố bản phát hành đạt.

### A. Công khai và quản trị — P0

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| PUB-01 | Không đăng nhập, mở trang chủ. Tắt JavaScript nếu browser agent hỗ trợ. | Tiêu đề MathBook English và “Cần link vào phòng” vẫn hiện; logo/hero không lỗi; link privacy/terms đúng. |
| PUB-02 | Mở `/privacy` và `/terms`. | HTTP 200, HTML hợp lệ, heading đúng, thông tin vận hành hỗ trợ hiện; privacy có nội dung Google API Limited Use. |
| ADM-01 | Đăng nhập sai, rồi đúng. | Sai bị từ chối; đúng mở phần “Lớp học”; không lưu/hiện mật khẩu. |
| ADM-02 | Đăng xuất rồi gọi API quản trị qua UI/back request. | Quay lại đăng nhập; API quản trị không còn truy cập được. |
| ADM-03 | Thêm hồ sơ giáo viên và học sinh không dấu/gồm tên tiếng Việt dài. | Vai trò đúng, tên không bị cắt mất, form lỗi vẫn giữ dữ liệu khi request thất bại. |
| ADM-04 | Tạo lớp, copy hai link, reload và tìm lại lớp theo tên không dấu. | Link ổn định, đúng vai trò, cùng lớp; tìm kiếm vẫn thấy lớp. |
| ADM-05 | Tạo hai lớp cùng một cặp hồ sơ, dùng hai tên khác nhau. | Link và workspace độc lập; lịch sử/chat không trộn. |
| ADM-06 | Tạm khóa link khi lớp đã kết nối, thử join/rejoin từ context mới. | Ghế hiện tại tiếp tục; lượt vào mới hoặc reconnect bị từ chối. Bật lại khôi phục cùng link. |
| ADM-07 | Tìm lớp theo tên, ID, giáo viên, học sinh; lọc link bật/tắt; thử kết quả rỗng. | Bộ lọc đúng, trạng thái rỗng rõ ràng, không crash. |
| ADM-08 | Mở lịch sử lớp, chat, báo cáo tháng. | Chỉ dữ liệu đúng workspace; người dùng cùng tên nhưng ID khác không bị gộp; CSV đúng tháng/phân nhóm. |

### B. Join, ghế và vòng đời phòng — P0

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| ROOM-01 | Mở link `T` và `S`, kiểm tra màn hình join, sau đó nhấn “Vào phòng”. | Hai bên vào đúng vai trò, hiển thị “Đã kết nối”, phòng hoạt động không cần gắn sách. |
| ROOM-02 | Dùng context `X` mở lại link giáo viên hoặc học sinh đang dùng. | Ghế trùng bị từ chối, không làm mất ghế đang dùng. |
| ROOM-03 | Reload tab đang hoạt động. | Tự reconnect bằng cùng seat; mute/camera-off không đổi bất ngờ. |
| ROOM-04 | Trong cùng tab đổi sang link lớp khác. | Seat cũ được dọn; room mới dùng đúng capability, không giữ dữ liệu/class học cũ. |
| ROOM-05 | Nhấn “Rời phòng”, reload. | Về trạng thái Join; không tự vào lại sau Leave. |
| ROOM-06 | Ngắt mạng/WebSocket ngắn ở một tab rồi khôi phục. | UI báo nối lại; seat, chat, media và share phục hồi theo grace hiện hành. |
| ROOM-07 | Ngắt lâu hơn grace hoặc dùng reconnect key mới. | Ghế cũ hết hạn an toàn; không còn kết nối/track stale. |
| ROOM-08 | Vào/ra lặp lại 10 lần bằng cùng hai link. | Không tăng socket, peer hoặc track thiết bị; không lặp lớp học sai. |

### C. Mic, camera, audio và chia sẻ — P0/P1

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| MED-01 | Chọn/tắt mic và camera từ màn hình Join; vào lớp. | Chỉ thiết bị được chọn được bật; denied/missing device không chặn thiết bị còn lại. |
| MED-02 | Nói ở từng phía. | Meter local và remote phản ứng khác mức im lặng; mute làm cả local/remote về 0. |
| MED-03 | Trong cuộc gọi, đổi mic/camera thành công. | Peer connection được tái sử dụng; nguồn cũ dừng; âm thanh/camera mới truyền. |
| MED-04 | Giả lập đổi thiết bị thất bại hoặc không còn thiết bị. | Nguồn cũ vẫn hoạt động; có thông báo cụ thể, không mất mic đang dùng. |
| MED-05 | Đang mute, đổi mic; đang tắt camera, đổi camera. | Trạng thái mute/off vẫn giữ qua lựa chọn mới và reload. |
| MED-06 | T chọn “Chia sẻ màn hình”, chọn toàn màn hình. | Chỉ video share thay camera T; mic T vẫn truyền; S thấy đúng nguồn và “teacher đang chia sẻ”. |
| MED-07 | T đang share, S yêu cầu share. | Có đúng một source, yêu cầu S không giành quyền; sau T stop thì S được phép share. |
| MED-08 | Hủy picker hoặc chọn tab/window thay vì toàn màn hình. | Không chiếm reservation; thông báo yêu cầu “Toàn màn hình”; track bị từ chối phải dừng. |
| MED-09 | Dừng share bằng nút browser hoặc nút app. | S về màn hình chờ/sách; camera T trở lại nếu vẫn bật; mic không đổi. |
| MED-10 | Mất kết nối ngắn khi đang share. | Share giữ trong grace; audio phục hồi; không bắt chọn màn hình lại trong gián đoạn ngắn. |
| MED-11 | Nghe sau reload khi Chrome block autoplay. | Có nút rõ ràng “Bấm để nghe tiếng người còn lại”, âm thanh phát sau một gesture. |
| MED-12 | Chạy chế độ direct và TURN theo cấu hình. | Ghi candidate loại direct/host/srflx/relay đã làm sạch địa chỉ; gọi hai chiều và share còn hoạt động. Không coi giả lập TURN là nghiệm thu TURN thật. |

### D. Chat, lịch sử và trạng thái ghi — P0

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| CHAT-01 | T gửi một chat; S nhận; đổi sang lớp khác rồi kiểm tra. | Lưu đúng workspace; không xuất hiện ở lớp khác. |
| CHAT-02 | Shift+Enter và Enter; thử IME tiếng Việt. | Xuống dòng với Shift+Enter; Enter gửi nhưng không gửi khi đang composition. |
| CHAT-03 | Offline, gửi tối đa hàng đợi; reconnect/reload. | Thông báo chờ gửi; retry đúng thứ tự; mỗi message xuất hiện một lần. |
| CHAT-04 | Cuộn lịch sử cũ rồi nhận tin mới. | Giữ vị trí đọc và hiện “Tin mới”; bấm mới nhảy xuống cuối. |
| CHAT-05 | Gửi chat khi đang ở trang/câu hỏi tài liệu. | Message chứa anchor; mở anchor đưa đúng tài liệu/trang/câu. |
| CHAT-06 | Hai seat cùng chat nhanh, refresh cả hai. | Thứ tự server ổn định; không mất sau refresh. |
| HIST-01 | Hoàn thành một buổi, refresh trong cùng buổi, gián đoạn dưới 3 phút rồi rời. | Một paired lesson hợp nhất đúng, duration không nhân đôi. |

### E. PDF/ảnh/SVG, viewport và nội dung — P0/P1

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| DOC-01 | Trong “Quản lý link” gắn tài liệu tương tác mẫu. | Manifest và tài liệu tải đúng phiên bản; lớp không có tài liệu vẫn hoạt động. |
| DOC-02 | Mở PDF, PNG và SVG trong ba trang. | MIME/nội dung đúng, trang cũ không bị blank khi trang mới lỗi. |
| DOC-03 | S tự đổi trang, zoom, scroll. | Chỉ S thay đổi; view T không bị điều khiển trái ý. |
| DOC-04 | T đổi tài liệu/trang/zoom/scroll/focus. | S theo action mới; học sinh vẫn điều khiển cục bộ giữa các action của T. |
| DOC-05 | Khi S đang gõ IME, T điều khiển viewport. | IME không bị hủy; view mới áp dụng sau composition. |
| DOC-06 | Chuyển trang nhanh nhiều lần trong book mẫu. | Nhiều nhất hai trang sau được prefetch; cache canvas có giới hạn; không tăng bộ nhớ đơn điệu. |
| DOC-07 | Làm 100 lần chuyển/jump trang. | Không crash, không vượt cache render; page cuối chính xác. |
| DOC-08 | Chặn manifest hoặc trang rồi bỏ chặn. | UI hết trạng thái loading; có “Thử lại”; trang đã đọc vẫn giữ được. |
| DOC-09 | Đổi source PDF sang sách khác. | Câu trả lời/chat/note của sách cũ và mới tách biệt; trở lại khôi phục đúng. |
| DOC-10 | Gửi URL tài liệu không hợp lệ/path traversal. | Server trả 404; không lộ file ngoài lesson root. |

### F. Câu trả lời, annotation, ghi chú và feedback — P0

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| LEARN-01 | S nhập text, multiline, number, lựa chọn đơn và nhiều lựa chọn. | Giá trị hợp lệ hiện tức thời; sau ACK hiện “Đã lưu”; các type không hợp lệ bị chặn. |
| LEARN-02 | T xem draft khi S đang nhập. | Thấy preview/draft rõ ràng nhưng không coi draft là đáp án đã lưu. |
| LEARN-03 | S vẽ pen/highlighter, dùng eraser, undo/redo và text trên trang. | Preview mượt, stroke hoàn tất ghi đúng một lần; chỉ sửa được object thuộc actor khi quy tắc cho phép. |
| LEARN-04 | T và S cùng vẽ vào một trang. | Stroke ID không trộn, hai bên thấy cả hai lớp nét; teacher không âm thầm xóa work của S. |
| LEARN-05 | Thêm note gắn trang/câu; sửa và xóa note của mình. | Chia sẻ đúng anchor, đúng tác giả; không xóa được object người khác. |
| LEARN-06 | T lưu status/comment cho câu hỏi. | Feedback độc lập khỏi đáp án S; S đọc được feedback mà đáp án không đổi. |
| LEARN-07 | Ngắt mạng ngay sau khi gõ/vẽ nhưng chưa có ACK. | UI hiện pending/unsaved, không hiện thành công giả. Reconnect gửi lại không tạo bản sao. |
| LEARN-08 | Reload khi còn pending; restart/reopen lớp nếu được phép. | ACKed data vẫn còn; pending reconcile bằng operation ID; không mất work đã xác nhận. |
| LEARN-09 | Giả lập outbox bị từ chối hoặc IndexedDB lỗi. | Giữ text trên trang, hiện “chưa lưu”; có “Gửi lại”; cảnh báo trước rời. |
| LEARN-10 | Mở lại ngày/session khác cùng workspace. | Đúng sách, trang, câu trả lời, annotation, note, feedback và chat được khôi phục. |

### G. Audio bài học, chấm bài và Tutor — P1

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| EXER-01 | Mở bài listening đã chuẩn bị, T phát/tạm dừng/seek. | Khi T hiện diện, S theo lệnh; mỗi browser phát local file của mình. |
| EXER-02 | Học sinh ở một mình với listening. | Điều khiển local hoạt động; Chrome autoplay được xử lý. |
| EXER-03 | S lưu câu trả lời rồi bấm “Chấm bài”. | Chỉ đáp án đã ACK được chấm; manual criteria không hiện đáp án riêng tư. |
| EXER-04 | T dùng “Chấm bài” và mở kết quả. | Chấm theo rubric đúng, có thể để feedback theo câu. |
| EXER-05 | Đổi một đáp án sau lần chấm. | Kết quả cũ hết hiệu lực; chấm lại theo revision mới. |
| VIDEO-01 | Mở lesson video theo yêu cầu. | Video load bên cạnh trang; pause/close không ảnh hưởng media call. |
| HINT-01 | Học sinh solo-study mở hint đã soạn. | Đúng anchor và nội dung; không nhận đáp án ngoài phạm vi authored data. |
| HINT-02 | Teacher join hiện diện, S gọi hint. | Hint bị khóa/đóng; phản hồi trực tiếp cũ bị loại bỏ. |
| TUTOR-01 | Học Reading Explorer/Tutor theo sách đã cài. | Dẫn đọc và câu hỏi gắn đúng section thực tế, không trôi sang section khác. |
| TUTOR-02 | S lưu solo check, chuyển kết quả cho giáo viên. | Progress, review card và trạng thái assistance đúng một workspace/document revision. |
| TUTOR-03 | Thay Gemini key/ngôn ngữ model theo test synthetic. | Key chỉ giữ trên trình duyệt, model fallback không gửi dữ liệu ra ngoài ngoài test đã cho phép. |

### H. Recording local và Google Drive — P1/P2

Chỉ chạy Drive khi `DRIVE_MODE=mock|live`. Chỉ coi PASS live khi dùng workspace Drive riêng và permission thật.

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| REC-01 | Chỉ một seat chọn Record; hủy picker. | Không có recording status giả; source và reservation được dọn. |
| REC-02 | Chọn toàn màn hình, bật system audio nếu Chrome cung cấp. | Status ghế bắt đầu; cả hai thấy trạng thái; mic không bị ảnh hưởng. |
| REC-03 | Ghi 60–90 giây, đọc text và nói cả hai phía, dừng. | File phát được, màn hình/chữ đọc được, hai giọng có âm và đúng nhịp. |
| REC-04 | Dừng bằng nút app, Leave hoặc Chrome stop capture. | File checkpoint/export được hoàn tất; status dọn; không còn track. |
| REC-05 | Recording qua reconnect ngắn. | Capture/recorder tiếp tục; peer indicator trở lại; final file không bị cắt. |
| REC-06 | Reload tab recorder khi Drive upload còn backlog. | Không mất journal; mở lại đúng link tự phục hồi/upload. |
| REC-07 | Đóng tab ngay khi còn backlog. | Browser cảnh báo; không chốt bản thiếu trước grace; mở lại hoàn tất replacement khi cấu hình cho phép. |
| REC-08 | Drive checkpoint/reload/upload trực tiếp. | Range/offset khớp; không upload trùng; segment chỉ published sau Drive xác nhận đủ byte. |
| REC-09 | Hai seat recording độc lập. | ID/status phân biệt role; một seat dừng không kết thúc recording của seat kia. |
| REC-10 | Drive/Google OAuth hết hạn. | Classroom và học tập vẫn hoạt động; admin/recording hiện “cần cấp lại quyền”, không crash. |
| REC-11 | Buộc rollover gần giới hạn file. | Tạo tệp tiếp theo trên cùng capture, không mở picker lại; lịch sử liên kết đủ segment. |
| REC-12 | Bấm replay và tua. | Private auth đúng; Range hoạt động; thanh tua dùng thời lượng server biết; tệp partial được gắn nhãn. |
| REC-13 | Giả lập disk/write error hoặc backlog lỗi. | Dừng ghi an toàn, giữ prefix đã checkpoint; UI lỗi rõ; pending không được báo là đã lưu. |
| REC-14 | Bật “Ghi hình tự động” khi lớp đang mở. | Cập nhật realtime không cần cả hai rejoin; student không có quyền bật recording. |

### I. Phục hồi, bảo mật và giới hạn — P1

| ID | Các thao tác | Tiêu chí PASS |
|---|---|---|
| SAFE-01 | Dùng link sai, hết hạn, lớp bị khóa. | Không lộ workspace; thông báo an toàn; không join. |
| SAFE-02 | Student gọi endpoint/hub command chỉ dành cho teacher/admin. | 401/403 hoặc hub rejection; không thay đổi dữ liệu. |
| SAFE-03 | Đổi workspace ID/capability trong request đã xác thực. | Bị từ chối; không đọc chat/snapshot workspace khác. |
| SAFE-04 | Gửi chat/text quá giới hạn, metadata hoặc input không hợp lệ. | Bị từ chối có thông báo; dữ liệu cũ không đổi. |
| SAFE-05 | Bật request logging và kiểm tra file ngoài lesson. | Không có token, SDP, ICE address, answer, chat hoặc recording payload trong log/evidence. |
| SAFE-06 | Dùng browser keyboard/Tab qua join, admin, reader, modal. | Focus rõ, modal bẫy focus hợp lệ, mọi action có tên; Escape/Đóng hoạt động. |
| SAFE-07 | Đổi VI/EN gần trạng thái kết nối. | Device choice, action, lỗi reconnect và room control dịch tại chỗ; reload giữ ngôn ngữ. |
| SAFE-08 | Chạy cửa sổ hẹp và 1366×768. | Control không che vùng học, rail không che stage, composer/download/status vẫn truy cập được. |

## 21. Các ca Playwright đã có

Agent có quyền shell trong repo có thể chạy baseline trước hoặc sau kiểm thử thủ công:

```powershell
npm.cmd --prefix src/client ci
npm.cmd --prefix src/client run typecheck
npm.cmd --prefix src/client run lint
npm.cmd --prefix src/client run format:check
npm.cmd --prefix src/client run build
dotnet restore src/server/ILW.Api/ILW.Api.csproj --locked-mode
dotnet build src/server/ILW.Api/ILW.Api.csproj --no-restore
dotnet run --project tests/TutorProviderProbe/TutorProviderProbe.csproj
```

Đặt URL và admin account theo staging thử:

```powershell
$env:ILW_TEST_URL = $env:BASE_URL
$env:ILW_TEST_ADMIN_USERNAME = $env:ADMIN_USERNAME
$env:ILW_TEST_ADMIN_PASSWORD = $env:ADMIN_PASSWORD
npm.cmd --prefix src/client test -- --reporter=line
```

Các cờ tùy kịch bản:

- `ILW_CHROME_CHANNEL=chrome`: dùng Chrome desktop đã cài, không chỉ bundled Chromium.
- `ILW_NATIVE_CAPTURE=1`: test từ chối tab/window của Chrome native picker.
- `ILW_RECORDING_SAMPLE=1`: chạy mẫu recording có thể phát được lâu hơn.
- `ILW_FORCE_RELAY=1`: chỉ khi TURN test đã cấu hình.
- `ILW_SHAPE_RELAY=1`: thêm suy giảm mạng cho ca relay.
- `ILW_TEST_DRIVE_MOCK=1`: chỉ khi mock Drive và app được khởi động bằng cấu hình fixture.
- `ILW_TEST_LIVE_DRIVE=1`: chỉ khi workspace Drive thật được chuẩn bị riêng.
- `ILW_TEST_DRIVE_REVOKED=1`: ca refresh token hết hạn.
- `ILW_TEST_READING_EXPLORER=<version>`: chạy nhóm Tutor theo version đã cài.

Ví dụ chạy riêng ca native capture:

```powershell
$env:ILW_CHROME_CHANNEL = 'chrome'
$env:ILW_NATIVE_CAPTURE = '1'
npm.cmd --prefix src/client test -- --grep "native Chrome tab selection" --reporter=line
```

Ví dụ chạy Drive mock theo workflow CI:

```powershell
$env:ILW_TEST_DRIVE_MOCK = '1'
npm.cmd --prefix src/client test -- --grep "Drive checkpoint|enables automatic recording for an open class|continuous Drive recording" --reporter=line
```

Trước khi chạy Drive mock phải khởi động `tests/mock_recording_drive.py` và server bằng cấu hình trong [.github/workflows/classroom.yml](../../.github/workflows/classroom.yml). Không chép secret thật vào shell history hoặc file artifact.

## 22. Bộ đo hiệu năng và soak

Ghi **số đo**, không chỉ PASS/FAIL:

1. Môi trường: OS, Chrome, CPU, RAM, GPU, viewport, mic/camera, mạng/uplink/downlink.
2. PDF mẫu: số trang, dung lượng và độ phân giải trang.
3. Cached page switch: p95 target `<= 250 ms`.
4. Remote stroke/draft: target p95 `<= 250 ms`; committed/save trạng thái đúng, không chỉ preview.
5. Audio: RTT/jitter/loss và interruptions; không để audio bị tắt khi camera degrade.
6. Camera: kích thước và FPS thực tế, mong đợi 240–360p 15 FPS; không yêu cầu 720p.
7. Memory: không tăng đơn điệu trong 100 page jumps; render cache không vượt quy tắc hiện hành.
8. Recording: resolution/FPS/codec, thời lượng, dung lượng, bitrate, số segment, backlog và thời gian gửi nốt.
9. Resource: CPU/RAM/GPU cho baseline, call, PDF, share, recording và mạng yếu.
10. Soak 90 phút nếu môi trường được phê duyệt: tài liệu, chat, annotation, media và recording xen kẽ; sau đó 10 join/leave cycles. Không đưa dữ liệu thật vào soak.

## 23. Mức ưu tiên và điều kiện gate

- **P0**: preflight, admin, link, admission, hai ghế, chat, durable learning, mic/audio, share. P0 fail = không đạt release.
- **P1**: reconnect, viewport, exercise, camera, recording, Tutor, accessibility. P1 fail nghiêm trọng phải có workaround hoặc block theo phạm vi.
- **P2**: performance/soak, Drive live dài, TURN thực qua mạng độc lập, multi-monitor, thiết bị vật lý. Chưa chạy phải báo **NOT RUN/BLOCKED**, không báo “đạt”.

Tất cả các điểm sau phải thật mới được xem là nghiệm thu Internet:

- Chrome Windows/macOS với thiết bị vật lý.
- Hai mạng độc lập, direct và forced TURN.
- Recording live Drive hoặc recording local có thể phát được.
- DB/MariaDB thật và migration đã chạy ngoài production.
- HTTPS/WSS qua reverse proxy thực.
- Khôi phục và rollback đã kiểm tra trên staging.

## 24. Mẫu báo cáo cuối

Agent phải trả về:

```text
Target:
Browser/OS:
Release marker/commit:
Data mode: synthetic

Kết quả:
- PASS: <count>
- FAIL: <count>
- BLOCKED: <count>
- NOT RUN: <count>

P0:
P1:
P2:

Lỗi theo mức độ:
- Critical:
- High:
- Medium:
- Low:

Lệnh đã chạy và exit code:
- <command>: <exit/result>

Kịch bản browser đã chạy:
- <ID>: <PASS/FAIL/BLOCKED/NOT RUN> — bằng chứng đã lược bỏ secret

Số đo:
- page switch:
- media:
- recording:
- CPU/RAM:

Rủi ro còn lại:
- ...

Data tạo trong lượt test:
- class/profile prefix: ...
- trạng thái cleanup: ...
```

Không để link mời, admin cookie, connection string, OAuth token, SDP, ICE candidate address, câu trả lời/chat thật hoặc payload recording trong báo cáo.

