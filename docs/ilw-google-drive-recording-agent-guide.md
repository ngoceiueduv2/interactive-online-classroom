# ILW english.mathbook.vn — Hướng dẫn cho Agent: tạo OAuth credential Google Drive và hiện thực ghi hình

> Tài liệu tổng hợp ngày 21/12/2026, đúc kết từ hướng dẫn gốc người dùng gửi (`Google_Cloud_Console.txt`) và những điểm đã thay đổi/rút ra trong quá trình làm thật. Agent sau đọc tài liệu này trước khi đụng vào Google Cloud, OAuth client, hay code ghi hình của english.mathbook.vn. Khi tài liệu này mâu thuẫn với hướng dẫn gốc, **tài liệu này thắng**.

## 0. Tóm tắt một đoạn

english.mathbook.vn ghi hình buổi học 1–1 ngay trong browser của giáo viên. Video **không đi qua máy chủ**: máy chủ chỉ dùng RefreshToken của tài khoản Drive tập trung `haminhngoc@gmail.com` để tạo một **resumable upload session** của Google Drive, trả session URI cho browser giáo viên đã đăng nhập, và browser PUT từng chunk video thẳng lên Google. Upload xong, máy chủ tự xác minh file qua Drive API rồi mới mở xem lại cho đúng học sinh của buổi học. Quyền OAuth duy nhất là scope hẹp `https://www.googleapis.com/auth/drive.file`.

## 1. Trạng thái hiện tại (đã hoàn thành 21/12/2026 — đừng tạo lại)

| Hạng mục | Giá trị |
|---|---|
| Tài khoản lưu trữ Drive | `haminhngoc@gmail.com` (Drive tập trung, không phải Drive riêng của từng giáo viên) |
| Google Cloud project | `ilw-drive-storage`, Project ID `ilw-drive-storage-518404`, số `486021086884` |
| Google Drive API | Enabled |
| OAuth app | `ILW Classroom Storage`, Audience **External**, Publishing status **In production** |
| Support email / Developer contact | `haminhngoc@gmail.com` (cả hai) |
| Homepage / Privacy / Terms | `https://english.mathbook.vn/` · `/privacy` · `/terms` |
| Authorized domain | `mathbook.vn` |
| Scope duy nhất | `https://www.googleapis.com/auth/drive.file` (non-sensitive, không cần data-access verification) |
| OAuth client | `ILW Api Server`, Web application |
| ClientId | `486021086884-ccppf72vetsdbei6vg0f7ogcn7brjjhe.apps.googleusercontent.com` |
| Client secret đang dùng | Dòng tạo 12:03:56 ngày 21/12/2026 (nhãn NEW lúc tạo); secret cũ tạo 11:59:49 đã disable rồi xóa. Client còn đúng **một** secret Enabled |
| Authorized redirect URIs | **Trống** (URI OAuth Playground đã xóa sau khi lấy token) |
| Authorized JavaScript origins | **Trống** (cố ý — xem mục 3.3) |
| Thư mục gốc | `ILW_Recordings` trong My Drive của `haminhngoc@gmail.com`, tạo qua Drive API |
| RootFolderId | `1yK247_3KgA9UyrIg4gPiPsopjX8s1zgZ` |
| ClientSecret / RefreshToken | Người dùng đã copy vào cấu hình máy chủ ngày 21/12/2026. **Không có trong tài liệu này, chat, bộ nhớ hay Git** |

Chưa xác nhận tính đến 21/12/2026: cấu hình máy chủ đã deploy hay chưa, và một buổi ghi thật đã upload thành công end-to-end hay chưa. Agent tiếp nhận việc này phải kiểm tra hai điểm đó trước khi kết luận hệ thống chạy.

## 2. Những điểm khác với hướng dẫn gốc (quan trọng nhất)

Hướng dẫn gốc đúng ở khung 5 bước, nhưng quá trình làm thật đã thay đổi/bổ sung các điểm sau. Agent sau áp dụng bản đã sửa này:

1. **Tài khoản lưu trữ không tách riêng.** Hướng dẫn gốc yêu cầu tài khoản Google riêng có Google One, tách khỏi Gmail cá nhân. Người dùng đã chốt dùng luôn `haminhngoc@gmail.com` làm kho tập trung. Hệ quả phải nhớ: dung lượng Drive dùng chung với tài khoản này, cần theo dõi quota và xóa bản ghi hết hạn (xem mục 5.7); đừng tự ý đổi sang tài khoản khác.
2. **Phải khai Branding đầy đủ, không chỉ App name + email.** Homepage, privacy policy, terms of service của english.mathbook.vn và authorized domain `mathbook.vn` đều đã điền. Trước khi lưu Branding, agent phải mở kiểm tra công khai 3 trang (không cần đăng nhập) và đối chiếu email liên hệ trên trang privacy với support/contact email sắp khai — lần làm thật, privacy còn ghi email cũ `ngoceiuedu@gmail.com`, người dùng phải cập nhật sang `haminhngoc@gmail.com` rồi mới tiếp tục. **Email trên website và email khai OAuth phải khớp nhau.**
3. **Branding chưa được Google xác minh là bình thường.** Google báo tên/logo app có thể không hiện trên màn hình consent, nhưng điều này không chặn Publish, không chặn tạo client, và lúc authorize thật không xuất hiện cảnh báo "Google hasn't verified this app". Đừng nộp branding verification, đừng chờ duyệt — scope `drive.file` là non-sensitive, verification not required.
4. **Kiến trúc upload trực tiếp từ browser giáo viên** (hướng dẫn gốc không nói phần này và dễ hiểu nhầm là máy chủ upload). Máy giáo viên không gửi video lên máy chủ. Điều này kéo theo 3 hệ quả bắt buộc: máy chủ tạo resumable session và forward header `Origin` cho CORS (mục 5.3); **không cần** Authorized JavaScript Origin (mục 3.3); session URI là capability tạm thời phải bảo vệ như một quyền upload (mục 5.3).
5. **Secret/token không bao giờ đi qua chat.** Hướng dẫn gốc bảo copy ra Notepad. Cách làm đúng với agent: secret và refresh token chỉ hiển thị trên tab trình duyệt của người dùng để họ tự copy thẳng vào cấu hình máy chủ. Agent không dán secret/token vào chat, file, bộ nhớ, log hay báo cáo — kể cả khi người dùng nói "cứ gửi luôn, không sợ bảo mật". Nếu người dùng không tìm thấy nút copy, agent đưa tab về đúng mục và chỉ vị trí nút, hoặc tạo secret mới và để hộp thoại hiển thị mở trên màn hình của họ.
6. **Client secret chỉ xem/copy được ở dòng mới tạo.** Sau khi đóng hộp thoại tạo client, secret ban đầu không xem lại được và dòng của nó không có nút copy. Cách xử lý đã dùng: **Add secret** để tạo dòng mới (nhãn NEW, có biểu tượng copy hai tờ giấy ở cột phải, mục Client secrets), dùng secret mới đó cho OAuth Playground và cấu hình máy chủ, rồi mới disable + xóa secret cũ. Google bắt disable trước khi xóa secret.
7. **Đối chiếu ClientId từng ký tự.** Lần làm thật đã ghi nhầm đuôi ClientId (`brjihe` thay vì `brjjhe`) trong báo cáo đầu. Agent phải copy ClientId từ giao diện Console, không gõ lại từ trí nhớ, và khi báo cáo phải kiểm tra lại đuôi chuỗi.
8. **Tìm thư mục trước khi tạo.** Trước khi tạo `ILW_Recordings` qua API, tìm trước bằng Drive API (`name = 'ILW_Recordings'` và mimeType folder, trong phạm vi app nhìn thấy) để tránh tạo trùng thư mục gốc khi chạy lại quy trình. Lần làm thật tìm không thấy mới tạo.
9. **Refresh token không phải "vĩnh viễn" tuyệt đối.** Publish In production tránh được hạn 7 ngày của trạng thái Testing, nhưng refresh token vẫn chết nếu: người dùng thu hồi quyền của app, đổi mật khẩu kèm thu hồi phiên, tài khoản bị khóa, hoặc client secret trong cấu hình không khớp. Code máy chủ phải xử lý `invalid_grant` thành cảnh báo vận hành rõ ràng, không nuốt lỗi im lặng (mục 5.8).
10. **Khóa client là bước bắt buộc cuối quy trình, không phải "khuyên dùng".** Sau khi người dùng xác nhận đã copy xong: xóa redirect URI OAuth Playground, xóa secret cũ, xác minh redirect URIs trống + JavaScript origins trống + còn đúng một secret Enabled + app In production + scope duy nhất `drive.file`, và kiểm tra thư mục `ILW_Recordings` tồn tại trong Drive. Chỉ khóa **sau** khi người dùng xác nhận đã copy; khóa trước là họ không lấy lại được secret/token.

## 3. Nguyên tắc không được vi phạm

### 3.1. Secret và token

- `ClientSecret`, `RefreshToken`, access token: chỉ nằm trong secret store/cấu hình mật của máy chủ. Không commit Git, không gửi chat, không ghi bộ nhớ agent, không log, không đưa xuống browser giáo viên/học sinh dưới bất kỳ dạng nào.
- `ClientId` và `RootFolderId` không phải secret, được ghi trong tài liệu/báo cáo.
- Khi thao tác trên Console, phân biệt các dòng secret bằng **thời gian tạo và nhãn NEW**; nếu không phân biệt chắc chắn, dừng lại hỏi, tuyệt đối không đoán để xóa.
- Trước mọi thao tác xóa/disable: xác minh đúng tài khoản (`haminhngoc@gmail.com`), đúng project (`ilw-drive-storage-518404`), đúng client (`ILW Api Server`, ClientId đuôi `brjjhe`).

### 3.2. Scope

Chỉ `drive.file`. Không thêm `drive`, `drive.readonly` hay scope rộng hơn "cho tiện" — scope rộng kéo theo verification và rủi ro quyền trên toàn bộ Drive của tài khoản tập trung. Hệ quả của `drive.file`: app chỉ thấy file/thư mục **do chính app tạo**; thư mục tạo tay trên web Drive sẽ trả 404 khi API truy cập. Vì vậy `ILW_Recordings` và mọi file ghi hình phải do app tạo qua API (upload session do máy chủ tạo thỏa điều kiện này).

### 3.3. JavaScript Origin và redirect URI để trống

- Authorized JavaScript Origin chỉ cần khi browser tự chạy luồng Google OAuth (ví dụ mỗi giáo viên đăng nhập Google và upload vào Drive riêng). Kiến trúc hiện tại không có việc đó: browser giáo viên chỉ nhận session URI. **Để trống.** Nếu sau này đổi kiến trúc sang Drive riêng của giáo viên, đó là quyết định mới cần người dùng chốt, kèm thêm origin `https://english.mathbook.vn` và consent từng giáo viên.
- Redirect URI OAuth Playground chỉ tồn tại tạm thời trong lúc lấy refresh token, xong là xóa. Máy chủ đổi refresh token lấy access token không cần redirect URI.

### 3.4. Quyền truy cập bản ghi

File ghi hình không chia sẻ công khai trên Drive, không đặt quyền "anyone with the link". Học sinh xem lại qua máy chủ: máy chủ kiểm tra đúng học sinh/buổi học rồi mới stream hoặc cấp đường truy cập ngắn hạn. Tên file, parent folder do máy chủ quyết định, không nhận từ browser.

## 4. Phần A — Agent tạo/cấp lại OAuth credential ("api key" của hệ thống này)

Hệ thống không dùng API key thuần; credential gồm 4 thông số: `ClientId`, `ClientSecret`, `RefreshToken`, `RootFolderId`. Quy trình dưới đây dùng khi tạo mới từ đầu, khi refresh token chết phải cấp lại, hoặc khi xoay secret. Trạng thái hiện tại ở mục 1 đã xong — chỉ chạy lại phần cần thiết, không tạo project/client trùng.

### 4.0. Kiểm tra trước khi bắt đầu

1. Mở công khai `https://english.mathbook.vn/`, `/privacy`, `/terms` (không đăng nhập): cả 3 phải tải được; privacy phải nêu cơ chế ghi hình tải lên Google Drive bằng quyền `drive.file`; email liên hệ trên privacy phải là `haminhngoc@gmail.com`. Sai email thì dừng, báo người dùng cập nhật website trước.
2. Xác nhận trình duyệt đang đăng nhập `haminhngoc@gmail.com` ở Google Cloud Console và đúng project `ilw-drive-storage-518404` (nếu tạo mới: project name `ilw-drive-storage`, ghi lại Project ID Google cấp).
3. Thống nhất trước với người dùng: agent thao tác trên trình duyệt của họ, secret/token để hiển thị trên tab của họ để tự copy vào cấu hình máy chủ, agent không gửi chúng qua chat.

### 4.1. Bật Google Drive API

Console → chọn đúng project → tìm **Google Drive API** → **Enable**. Xác minh trạng thái Enabled trước khi đi tiếp.

### 4.2. OAuth consent screen / Google Auth Platform

1. **Branding**: App name `ILW Classroom Storage`; User support email `haminhngoc@gmail.com`; Application home page `https://english.mathbook.vn/`; Privacy policy `https://english.mathbook.vn/privacy`; Terms of service `https://english.mathbook.vn/terms`; Authorized domain `mathbook.vn`; Developer contact email `haminhngoc@gmail.com`. Lưu và xác minh đã lưu thành công.
2. **Audience**: **External**.
3. **Data Access / Scopes**: thêm thủ công đúng một scope `https://www.googleapis.com/auth/drive.file`, tích chọn, Update, Save. Kiểm tra không có scope sensitive/restricted nào khác.
4. **Publish**: Audience → **Publish App** → Confirm → trạng thái **In production**. Bỏ qua cảnh báo branding chưa xác minh (mục 2.3). Bước này bắt buộc trước khi lấy refresh token, nếu không token hết hạn sau 7 ngày ở trạng thái Testing.

### 4.3. Tạo OAuth client

1. **Clients** → Create Client → Application type **Web application** → Name `ILW Api Server`.
2. **Authorized JavaScript origins: để trống.**
3. **Authorized redirect URIs**: thêm tạm `https://developers.google.com/oauthplayground` (không dấu `/` cuối).
4. Create. Copy **ClientId** từ giao diện (đối chiếu từng ký tự). Client secret trong hộp thoại này: nếu người dùng copy ngay được thì dùng luôn; nếu hộp thoại đã đóng mà chưa copy, đừng cố tìm lại — vào chi tiết client → mục **Client secrets** (cột phải) → **Add secret** để tạo dòng NEW có nút copy (biểu tượng hai tờ giấy), dùng secret đó, và ghi nhớ thời gian tạo của từng dòng để dọn dòng cũ ở bước khóa.

### 4.4. Lấy RefreshToken bằng OAuth Playground

1. Mở `https://developers.google.com/oauthplayground` → biểu tượng bánh răng → tích **Use your own OAuth credentials** (bỏ sót ô này token chỉ sống ngắn hạn) → dán ClientId + ClientSecret của dòng secret sẽ dùng → Close.
2. Step 1: nhập scope `https://www.googleapis.com/auth/drive.file` vào *Input your own scopes* → **Authorize APIs**.
3. Đăng nhập/chọn đúng `haminhngoc@gmail.com`. Màn hình consent phải hiện app `ILW Classroom Storage` xin quyền với các file Drive dùng cùng app. Nếu hiện cảnh báo chưa xác minh: Advanced → Go to ILW Classroom Storage (unsafe) → Continue. Nếu tài khoản chọn sai hoặc scope hiện rộng hơn `drive.file`, dừng và làm lại.
4. Step 2: **Exchange authorization code for tokens** → xác nhận có `refresh_token` trong kết quả. Để nguyên tab ở Step 2 cho người dùng copy; không reload, không Exchange lại. Agent không ghi giá trị token vào bất kỳ đâu.

### 4.5. Tạo/tìm thư mục gốc ILW_Recordings

Vẫn trong Playground Step 3 (hoặc gọi API bằng access token vừa lấy):

1. Tìm trước: `GET https://www.googleapis.com/drive/v3/files?q=name='ILW_Recordings' and mimeType='application/vnd.google-apps.folder' and trashed=false&fields=files(id,name)`. Có kết quả thì dùng `id` đó làm RootFolderId, không tạo thêm.
2. Chưa có thì tạo: `POST https://www.googleapis.com/drive/v3/files`, Content-Type `application/json`, body `{"name":"ILW_Recordings","mimeType":"application/vnd.google-apps.folder"}`. Lấy `id` trong phản hồi 200 làm **RootFolderId**.
3. Tuyệt đối không tạo thư mục này bằng tay trên web Drive (mục 3.2).

### 4.6. Bàn giao cấu hình và khóa client

1. Gửi người dùng mẫu cấu hình (chỉ điền sẵn ClientId + RootFolderId, hai ô secret để trống kèm chỉ dẫn copy ở tab nào):

```json
"RecordingStorage": {
  "Provider": "GoogleDrive",
  "GoogleDrive": {
    "ClientId": "486021086884-ccppf72vetsdbei6vg0f7ogcn7brjjhe.apps.googleusercontent.com",
    "ClientSecret": "<copy ở tab Console, dòng secret NEW, biểu tượng hai tờ giấy>",
    "RefreshToken": "<copy ở tab OAuth Playground, Step 2, ô Refresh token>",
    "RootFolderId": "1yK247_3KgA9UyrIg4gPiPsopjX8s1zgZ"
  }
}
```

2. Chờ người dùng xác nhận đã copy/điền xong. Chưa xác nhận thì không khóa.
3. Khóa: xóa redirect URI OAuth Playground → Save; disable rồi xóa mọi client secret cũ, chỉ giữ dòng đang dùng; xác minh checklist: redirect URIs trống, JavaScript origins trống, đúng một secret Enabled, app In production, scope duy nhất `drive.file`, thư mục `ILW_Recordings` tồn tại trong Drive của `haminhngoc@gmail.com`.
4. Báo cáo kết quả không kèm secret/token; cập nhật bộ nhớ/tài liệu trạng thái (mục 1) nếu thông số thay đổi.

### 4.7. Xoay secret / cấp lại refresh token khi có sự cố

- **Xoay ClientSecret** (nghi lộ, định kỳ): Add secret tạo dòng mới → người dùng cập nhật cấu hình máy chủ → test đổi token thành công → disable + xóa dòng cũ. Không xóa dòng cũ trước khi máy chủ chạy được với dòng mới.
- **Cấp lại RefreshToken** (`invalid_grant`, thu hồi quyền): tạm thêm lại redirect URI OAuth Playground vào client → chạy lại mục 4.4 bằng secret đang dùng → người dùng thay RefreshToken trong cấu hình → test → xóa redirect URI, khóa lại như mục 4.6. RefreshToken mới thay thế bản cũ trong cấu hình; không giữ hai bản.
- **Đổi tài khoản lưu trữ**: là thay đổi kiến trúc, cần người dùng chốt; phải tạo lại toàn bộ credential + thư mục gốc dưới tài khoản mới và tính phương án cho file cũ, không sửa lẻ một thông số.

## 5. Phần B — Agent hiện thực tác vụ ghi hình

### 5.1. Luồng tổng thể

```text
Browser giáo viên                Máy chủ english.mathbook.vn              Google Drive
       │  ghi hình (MediaRecorder)          │                                  │
       │ ── xin upload session ───────────► │ kiểm tra giáo viên + buổi học    │
       │                                    │ đổi RefreshToken → access token  │
       │                                    │ ── tạo resumable session ──────► │ (kèm Origin)
       │ ◄── session URI ────────────────── │ ◄── Location: session URI ────── │
       │ ── PUT chunk thẳng ─────────────────────────────────────────────────► │
       │ ◄── 308/Range … 200 + fileId ─────────────────────────────────────── │
       │ ── gửi fileId ───────────────────► │ GET metadata xác minh ─────────► │
       │                                    │ đúng parents/name/size/mimeType  │
       │                                    │ → đánh dấu sẵn sàng xem lại      │
Học sinh ── mở xem lại ────────────────► │ kiểm tra đúng học sinh/buổi học  │
       │ ◄── stream qua máy chủ ─────────── │ ── tải file bằng access token ─► │
```

Nguyên tắc xuyên suốt: video không qua máy chủ khi upload; secret/token không xuống browser; browser không tự kết luận upload thành công; máy chủ không tin `fileId`/tên file/parent do browser khai mà tự xác minh.

### 5.2. Máy chủ: access token

Cache access token trong bộ nhớ đến gần hết hạn (`expires_in` khoảng 3600 giây), không xin token mới cho mỗi buổi học; có khóa chống nhiều request cùng refresh một lúc.

```http
POST https://oauth2.googleapis.com/token
Content-Type: application/x-www-form-urlencoded

client_id=<ClientId>&client_secret=<ClientSecret>&refresh_token=<RefreshToken>&grant_type=refresh_token
```

### 5.3. Máy chủ: tạo resumable upload session

Endpoint nội bộ chỉ phục vụ giáo viên đã đăng nhập và đúng buổi học của họ (kiểm tra quyền sở hữu buổi học phía máy chủ, không tin lessonId browser gửi). Tên file máy chủ tự đặt, ví dụ `<lessonId>_<yyyyMMddHHmm>.webm`; một buổi học một bản ghi đang hoạt động — xin session lần hai phải xử lý idempotent (trả session/bản ghi hiện có hoặc đánh dấu bản cũ bị thay thế), tránh file trùng không kiểm soát.

```http
POST https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable
Authorization: Bearer <access_token>
Origin: https://english.mathbook.vn
X-Upload-Content-Type: video/webm
X-Upload-Content-Length: <tổng số byte nếu đã biết>
Content-Type: application/json; charset=UTF-8

{"name":"<lessonId>_<yyyyMMddHHmm>.webm","mimeType":"video/webm","parents":["1yK247_3KgA9UyrIg4gPiPsopjX8s1zgZ"]}
```

- Header `Origin: https://english.mathbook.vn` là **bắt buộc**: Google dựa vào đó để trả header CORS cho session; thiếu nó browser giáo viên bị chặn khi PUT và khi đọc phản hồi. Đây là điểm hay sai nhất của kiến trúc này.
- Phản hồi 200 kèm header `Location` là session URI. Trả cho browser **chỉ** session URI (kèm tên file/kích thước kỳ vọng nếu cần). Session URI là capability upload tạm thời (hiệu lực khoảng một tuần): gắn với giáo viên/buổi học đã xác thực, không log công khai, không tái sử dụng cho buổi khác, không gửi cho học sinh.
- `parents` luôn là RootFolderId trong cấu hình; không nhận parent từ browser.

### 5.4. Browser giáo viên: ghi và upload

1. Ghi bằng MediaRecorder; chú ý định dạng theo trình duyệt (Chrome/Edge/Firefox thường `video/webm`, Safari có thể `video/mp4`) — mimeType khai khi tạo session và đuôi file phải khớp định dạng thật, máy chủ không ép cứng webm nếu browser không hỗ trợ.
2. Cách chắc nhất: dừng ghi → có `Blob` hoàn chỉnh → biết tổng size → xin session → upload. Nếu muốn upload trong lúc ghi, vẫn phải quản lý offset chính xác theo `Range` Google trả về.
3. PUT từng chunk vào session URI: chunk là bội số của 256 KB (262144 byte) trừ chunk cuối; thực tế 4–8 MB/chunk.

```http
PUT <session URI>
Content-Length: <byte của chunk này>
Content-Range: bytes <start>-<end>/<total>

<bytes của chunk>
```

4. Chunk chưa cuối: Google trả `308 Resume Incomplete` kèm `Range: bytes=0-<byte cuối đã nhận>`; gửi tiếp từ byte kế tiếp, không giả định Google đã nhận đủ chunk vừa gửi.
5. Mất mạng/timeout: PUT rỗng với `Content-Range: bytes */<total>` để hỏi vị trí đã nhận, rồi resume từ `Range` trả về. Chỉ tạo session mới khi session hết hạn/hỏng (`404`/`410`), và khi đó upload lại từ đầu vào session mới do máy chủ cấp cho cùng buổi học.
6. Chunk cuối: Google trả `200`/`201` kèm JSON file; browser gửi `id` (fileId) + tổng byte về máy chủ và hiển thị trạng thái "đang xác minh", chưa báo thành công.

### 5.5. Máy chủ: xác minh và mở xem lại

```http
GET https://www.googleapis.com/drive/v3/files/<fileId>?fields=id,name,size,mimeType,parents,createdTime
Authorization: Bearer <access_token>
```

Chỉ đánh dấu bản ghi sẵn sàng khi đồng thời: `parents` chứa đúng RootFolderId; `name` khớp tên máy chủ đã đặt cho buổi học; `size` khớp tổng byte đã khai (sai lệch thì giữ trạng thái lỗi để kiểm tra, không mở xem lại); `mimeType` là video. Lưu `fileId` vào bản ghi buổi học. File không qua xác minh thì không gắn vào buổi học, ghi log lý do (không log token/session URI).

Phát lại: học sinh đăng nhập, máy chủ kiểm tra học sinh thuộc buổi học đó và bản ghi còn trong hạn xem lại (website công bố tối đa 30 ngày), rồi stream từ Drive bằng access token (hỗ trợ Range request để tua) hoặc cơ chế tương đương có kiểm tra quyền. Không chia sẻ file Drive công khai, không gửi thẳng link Drive cho học sinh.

### 5.6. Trạng thái và lỗi phía sản phẩm

Mỗi bản ghi có trạng thái rõ ràng, ví dụ: `recording → uploading → verifying → ready`, và `failed` kèm lý do. Giáo viên thấy tiến trình upload và nút thử lại khi resume được; đóng tab giữa upload thì khi mở lại phải biết bản ghi đang dở (lưu session/trạng thái phía máy chủ theo buổi học nếu muốn resume xuyên phiên; nếu không, báo rõ cần ghi/upload lại thay vì treo trạng thái). Không để bản ghi kẹt `uploading` vô hạn: job nền quét bản ghi quá hạn không hoàn tất để chuyển `failed`/cảnh báo.

### 5.7. Hạn lưu trữ, quota, dọn dẹp

- Website công bố xem lại tối đa 30 ngày: job định kỳ xóa file Drive quá hạn qua API (app tạo nên app xóa được bằng cùng token) và cập nhật trạng thái bản ghi thành hết hạn; xóa thật khỏi Drive để giải phóng quota, không chỉ ẩn trên giao diện.
- Drive là của `haminhngoc@gmail.com` dùng chung: theo dõi dung lượng còn trống, cảnh báo admin trước khi đầy; upload lỗi do quota phải hiện rõ cho giáo viên/admin, không báo thành công giả.
- File test sau mỗi đợt kiểm thử phải xóa khỏi `ILW_Recordings`.

### 5.8. Lỗi hay gặp và cách xử lý

| Triệu chứng | Nguyên nhân thường gặp | Xử lý |
|---|---|---|
| Browser báo lỗi CORS khi PUT/đọc phản hồi | Session tạo thiếu header `Origin: https://english.mathbook.vn` | Sửa phía máy chủ tạo session (mục 5.3); session cũ không sửa được, tạo session mới |
| `invalid_grant` khi đổi refresh token | RefreshToken copy thiếu ký tự; ClientSecret trong cấu hình không phải dòng đang Enabled; quyền app bị thu hồi | Đối chiếu cấu hình với Console (secret dòng tạo 12:03 ngày 21/12/2026); vẫn lỗi thì cấp lại RefreshToken theo mục 4.7 và cảnh báo admin |
| `403` khi tạo session/upload | Token không phải của app/scope `drive.file`; RootFolderId không phải thư mục app tạo; hết quota Drive | Kiểm tra credential + RootFolderId; kiểm tra dung lượng Drive của `haminhngoc@gmail.com` |
| `404` khi truy cập thư mục/file qua API | Thư mục/file tạo tay trên web Drive nên app `drive.file` không thấy | Tạo lại qua API đúng quy trình; không sửa bằng cách mở scope rộng |
| PUT trả `404`/`410` | Session URI hết hạn hoặc đã dùng xong | Xin session mới từ máy chủ, upload lại từ đầu |
| Upload xong nhưng máy chủ không mở xem lại | Xác minh metadata không khớp (`parents`/`name`/`size`/`mimeType`) | Xem log xác minh trước; không cho upload lại mù quáng tạo file trùng |
| File lên Drive nhưng buổi học không có bản ghi | Browser không gửi fileId về, hoặc gửi sai buổi học | Đối chiếu tên file theo lessonId trong `ILW_Recordings`; gắn lại thủ công chỉ sau khi xác minh metadata |
| Học sinh mở được bản ghi của buổi khác | Thiếu kiểm tra quyền phía máy chủ khi phát lại | Chặn ngay ở endpoint phát lại; rà soát log truy cập |

## 6. Checklist nghiệm thu

Credential/Google Cloud:

- [ ] Đúng tài khoản `haminhngoc@gmail.com`, project `ilw-drive-storage-518404`, Drive API Enabled
- [ ] App `ILW Classroom Storage` In production, scope duy nhất `drive.file`, branding email khớp website
- [ ] Client `ILW Api Server`: redirect URIs trống, JavaScript origins trống, đúng một secret Enabled
- [ ] `ILW_Recordings` tồn tại, RootFolderId khớp cấu hình; secret/token chỉ ở cấu hình máy chủ, không có trong Git/log/chat

Ghi hình end-to-end:

- [ ] Ghi thử 1–2 phút: file xuất hiện trong `ILW_Recordings` đúng tên lessonId, đúng mimeType, phát lại được
- [ ] Ngắt mạng giữa upload rồi nối lại: resume đúng byte, không file trùng, không ghi đè bản ghi khác
- [ ] Đóng/mở lại tab giữa upload: trạng thái hiển thị đúng, không kẹt `uploading` vô hạn
- [ ] Học sinh đúng buổi xem được và tua được; học sinh khác/chưa đăng nhập bị chặn; không có link Drive công khai
- [ ] Network tab phía giáo viên và log máy chủ không xuất hiện ClientSecret/RefreshToken/access token; session URI không bị log công khai
- [ ] Bản ghi quá 30 ngày bị xóa khỏi Drive và hết xem lại; cảnh báo quota hoạt động
- [ ] Xóa file test khỏi Drive sau nghiệm thu

## 7. Khi nào dừng lại hỏi người dùng

- Email/privacy/terms trên website không khớp thông tin sắp khai OAuth.
- Không phân biệt chắc chắn dòng secret nào đang dùng trước khi disable/xóa.
- Consent screen hiện tài khoản khác `haminhngoc@gmail.com` hoặc scope rộng hơn `drive.file`.
- Muốn đổi tài khoản lưu trữ, đổi sang Drive riêng của giáo viên (kéo theo JavaScript Origin + consent từng người), mở scope rộng hơn, hoặc chia sẻ file Drive công khai — đều là quyết định kiến trúc/bảo mật của người dùng, agent không tự đổi.
- Refresh token chết mà cấp lại cần người dùng đăng nhập/xác nhận trên trình duyệt của họ.
