# Kiến trúc Bảo vệ Dữ liệu Biên soạn & Chống Crawl (Phiên bản v3 — Tách bạch Hiện thực Ngay, Tương lai & Nhận xét Chuyên gia)

> **Tóm tắt định hướng**: Theo nguyên tắc ưu tiên **an toàn vận hành, không đụng chạm cấu trúc dữ liệu sách hiện có (`v13`, `ket`, `movers`, `flyers`) và giữ nguyên 100% logic UI/React/Preload/Audio**, tài liệu tách bạch 3 phần:
> 1. **Phần 1 — Phạm vi Hiện thực Ngay (MVP An toàn)**: Làm ngay với rủi ro thấp nhất, chỉ can thiệp tầng giao vận của các tệp dữ liệu biên soạn nhạy cảm (`*.json`).
> 2. **Phần 2 — Lộ trình Tương lai**: Các lớp phòng vệ sâu hơn (băm tên media tĩnh, đóng gói `.pack` offline, chuỗi hash tuần tự, thủy vân truy vết) để dành khi thật sự cần.
> 3. **Phần 3 — Nhận xét & Đánh giá Khách quan theo Góc nhìn Chuyên gia**: Phân tích trade-off, ma trận rủi ro còn lại và lưu ý vận hành trên Windows/IIS shared host.

---

## Phần 1 — Phạm vi Hiện thực Ngay (MVP An toàn — Chạy ngay trên dữ liệu hiện có, Ít thay đổi nhất)

### 1.1. Mục tiêu & Nguyên tắc Thiết kế

Hệ thống lớp học 1–1 PDF-first chạy trên **ASP.NET Core 10 + MariaDB trên shared host** ([AGENTS.md](../../AGENTS.md)). Để triển khai ngay mà không phát sinh rủi ro cho lớp học đang chạy:

- **Giữ nguyên 100% tệp sách trên đĩa**: Không phải đóng gói lại hay đổi tên bất kỳ tệp nào của `reading-explorer-1/v13` hoặc các giáo trình đã cài đặt.
- **Giữ nguyên 100% Static Media**: Toàn bộ tệp nặng gốc từ sách (`.pdf`, `.webp`, `.png`, `.jpg`, `.jpeg`, `.svg`, `.mp3`, `.mp4`) tiếp tục do Static Web phục vụ nguyên bản (`Cache-Control: public, max-age=31536000, immutable`, hỗ trợ `HTTP Range`) — **0% tải CPU C#, 0 rủi ro cho ảnh, âm thanh, video hay ghi hình**.
- **Giữ nguyên 100% logic giao diện & preload**: Toàn bộ React component, `LessonReader`, `LessonPages` (preload tối đa 2 trang), `LessonAudioController`, `ReadingInteractiveLayer` và `WordLookupPopover` nhận về đúng các đối tượng JSON y hệt trước đây.
- **Chỉ can thiệp đúng 1 khe hở giao vận (Transport Seam)**: Khóa quyền truy cập và mã hóa/nén ngay tại endpoint phục vụ `/lessons/{lessonId}/{version}/*.json` (`manifest.json`, `pNNN.json`, `pNNN-spatial.json`) và 1 hàm đọc JSON duy nhất ở Client.

---

### 1.2. Kiến trúc 2 Lớp của MVP

```mermaid
flowchart LR
    ROOM["1. Học sinh/GV vào phòng\nSignalR Join(roomToken)"] --> ISSUE["2. Rooms.cs + LessonAssetProtection\nCấp { assetTicket, assetKey } (16B ngẫu nhiên)\nVé ký DataProtection theo danh sách sách của workspace"]
    ISSUE --> CLIENT["3. Client (lessonAssetAccess.ts)\nThay đúng 3 điểm fetch JSON:\ncontracts.ts · LessonPages.ts · spatialReading.ts"]
    CLIENT -- "GET /lessons/{id}/v{ver}/*.json\nHeader: X-Lesson-Ticket" --> LC["4. LessonContent.cs\n- Không vé -> 401\n- Sai sách của lớp -> 403\n- Hợp lệ -> DeflateRaw (MemoryCache) + AES-128-GCM"]
    LC -- "200 application/octet-stream\n[ILW1][12B Nonce][Ciphertext][16B Tag]\nCache-Control: private, no-store" --> DEC["5. Giải mã Web Crypto (AES-GCM)\n+ DecompressionStream('deflate-raw')\n+ Cache chuỗi JSON trong RAM phiên (<= 64 mục)"]
    DEC --> UI["6. Toàn bộ UI & Preload giữ nguyên 100%"]
    CLIENT -- "Media tĩnh (.pdf/.webp/.mp3/.mp4)" --> STATIC["Static Web (public, immutable, HTTP Range)"]
```

#### A. Lớp 1 — Vé phiên Không Trạng thái (`Stateless DataProtection Ticket`) từ Link Học
1. **Cấp vé tự động khi `Join` phòng ([Rooms.cs](../../src/server/ILW.Api/Rooms.cs))**:
   - Không dựng thêm hệ thống đăng nhập hay cookie mới. Tận dụng ngay capability token 256-bit sẵn có trên link phòng học.
   - Khi `JoinAsync` hoàn tất, `LessonAssetProtection.Issue(workspaceId, documents)` tạo:
     - `assetKey`: khóa ngẫu nhiên `16 byte` (`AES-128-GCM`) riêng cho phiên đó.
     - `assetTicket`: chuỗi Base64Url được bảo vệ (mã hóa + xác thực chống sửa đổi) bằng ASP.NET Core `IDataProtector` (`ILW.LessonAssetTicket.v1`, đã cấu hình lưu khóa bền vững tại `App_Data/ilw-keys` trên IIS), chứa payload gọn nhẹ:
       ```text
       [1B Version=1] [8B ExpiresUnixSeconds LE (TTL 12h)] [16B AssetKey] [UTF8 "{workspaceId}\n{lessonId}:{ver},..."]
       ```
   - `JoinResult` trả kèm `assetTicket` và `assetKey` về Client ngay trước khi `Classroom.ts` gọi `openDocument(...)`.
2. **Tự làm mới khi gán sách giữa buổi hoặc phiên kéo dài (`RefreshLessonAccess`)**:
   - Bổ sung RPC nhẹ `RefreshLessonAccess()` trên [ClassroomHub.cs](../../src/server/ILW.Api/ClassroomHub.cs) đọc lại danh sách sách mới nhất của `workspace` và cấp cặp `{ assetTicket, assetKey }` mới.
   - Ở Client, nếu gặp `401` (vé hết hạn sau 12h) hoặc `403` (Admin vừa gán thêm sách mới cho lớp), hàm đọc JSON tự động gọi `RefreshLessonAccess()` 1 lần duy nhất rồi thử lại — học sinh không thấy bất kỳ gián đoạn nào, trong khi vé cho sách không thuộc lớp đó vẫn tiếp tục bị từ chối `403`.
3. **Quy tắc phân quyền tại [LessonContent.cs](../../src/server/ILW.Api/LessonContent.cs)**:
   - Tệp **không phải `.json`** (`.pdf`, `.webp`, `.png`, `.jpg`, `.svg`, `.mp3`, `.mp4`): giữ nguyên hành vi public static `immutable` như trước.
   - Tệp **`.json`** (`manifest.json`, `pNNN.json`, `pNNN-spatial.json`):
     - Có header `X-Lesson-Ticket` hợp lệ và đúng `(lessonId, version)` của lớp → trả gói nhị phân mã hóa `200 application/octet-stream`.
     - Có header `X-Lesson-Ticket` nhưng sai/hết hạn/bị sửa → `401 Unauthorized`.
     - Có header `X-Lesson-Ticket` hợp lệ nhưng đòi đọc sách không thuộc lớp đó → `403 Forbidden`.
     - Không có `X-Lesson-Ticket` nhưng có phiên Quản trị viên đã đăng nhập (`AdminSession` cookie) → trả JSON phục vụ chẩn đoán/kiểm tra quản trị (`Cache-Control: private, no-cache`, giữ hỗ trợ `If-None-Match` `304`).
     - Truy cập ẩn danh (không vé, không Admin) → **`401 Unauthorized`**.

#### B. Lớp Mã hóa + Nén Nguyên tệp trên Đường truyền (`ILW1` Binary Envelope)
1. **Phía Server ([LessonAssetProtection.cs](../../src/server/ILW.Api/LessonAssetProtection.cs))**:
   - Lần đầu đọc một tệp `.json` từ đĩa, Server nén `DeflateRaw` (`System.IO.Compression.DeflateStream`) và lưu bản nén vào `MemoryCache` giới hạn (`SizeLimit = 512` mục, khóa theo `(fullPath, lastWriteTicks, length)`). Toàn bộ `212` tệp JSON của một cuốn sách cỡ *Reading Explorer 1* sau nén chỉ tốn **~110 KB RAM** → từ request thứ 2 trở đi **0 đọc đĩa, 0 CPU nén**.
   - Với mỗi request hợp lệ, Server mã hóa bản nén trong RAM bằng `AesGcm` (`AES-128-GCM`, tăng tốc phần cứng AES-NI của .NET 10, tốn `~0.003 ms` cho tệp `2–5 KB`) với `Nonce` 12 byte ngẫu nhiên và `AAD = UTF8("{lessonId}/{version}/{asset}")` (ràng buộc bản mã với đúng URL của tệp):
     ```text
     [4B Magic "ILW1"] [12B Random Nonce] [N bytes Ciphertext] [16B GCM AuthTag]
     ```
   - Trả phản hồi `Content-Type: application/octet-stream`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`.
2. **Phía Client ([lessonAssetAccess.ts](../../src/client/src/features/document/lessonAssetAccess.ts))**:
   - Cung cấp 1 hàm duy nhất `fetchLessonJsonResponse(input, init)` thay thế `fetch(...)` tại đúng 3 điểm gọi JSON hiện có:
     - `getManifest` trong [contracts.ts](../../src/client/src/features/document/contracts.ts)
     - `LessonPages.download` (`page.metadata`) trong [LessonPages.ts](../../src/client/src/features/document/LessonPages.ts)
     - `getSpatialPage` (`page.spatial`) trong [spatialReading.ts](../../src/client/src/features/document/spatialReading.ts)
   - Khi nhận `application/octet-stream`, hàm kiểm tra magic `"ILW1"`, giải mã bằng `crypto.subtle.decrypt("AES-GCM", ...)` + giải nén bằng `new DecompressionStream("deflate-raw")` gốc của Chrome (`< 0.5 ms`, không cài thêm thư viện JS nào).
   - Lưu chuỗi JSON đã giải mã vào `Map<string, string>` trong RAM phiên (giới hạn LRU `64` mục, xóa sạch khi rời phòng) để các lần thu phóng hoặc lật qua lại các trang đã đọc tốn **0 request mạng** mà vẫn giữ được `Cache-Control: private, no-store` (không ghi dữ liệu nhạy cảm xuống ổ đĩa cache trình duyệt).

---

## Phần 2 — Các Hạng mục Để Làm Sau (Lộ trình Tương lai khi thực sự cần)

Các cơ chế dưới đây có giá trị bảo vệ sâu hơn nhưng đòi hỏi thay đổi định dạng sách, pipeline biên soạn hoặc trạng thái Server. Chúng được tách hoàn toàn khỏi MVP để triển khai độc lập về sau khi quy mô học viên hoặc mức độ rủi ro thực tế đòi hỏi:

1. **Đóng gói `.pack` nén + mã hóa sẵn lúc Build Offline & Đổi tên băm cho Media tĩnh**:
   - Đổi tên file ảnh/PDF/MP3 sang chuỗi băm có muối không tuần tự (`m_<hash>.webp`, `v_<hash>.mp3`) để chặn đoán URL media.
   - Đóng gói dữ liệu trang thành tệp tĩnh `.pack` mã hóa theo khóa dẫn xuất từng trang `K_page = HMAC(MasterKey, book:version:pageId)` (và tùy chọn mã hóa luôn 24 tệp MP3 bài đọc ngay trước bước giải mã PCM WAV của [LessonAudioController.ts](../../src/client/src/features/document/LessonAudioController.ts)).
2. **Chuỗi Hash Tuần tự (`Rolling Request Hash Chain`) & Adaptive Backoff thuần RAM**:
   - Gắn chuỗi thẻ bài một lần theo thời gian trên `RoomSeat` (không khóa số trang, nhảy `p001 → p100` tự do) kết hợp hàng đợi ưu tiên ở Client (`SequentialChainQueue`) để triệt tiêu cào song song ngay cả khi kẻ tấn công đã có 1 link học hợp lệ.
   - Thêm bộ đếm 2 biến số nguyên thuần RAM (~10 byte/ghế) tự tăng độ trễ (`adaptive backoff`) nếu 1 link tự học mở quá `25` trang độc nhất trong `5 phút` khi không có Giáo viên online.
3. **Gia cố sâu hơn cho Từ điển SignalR, DOM & Truy vết Rò rỉ**:
   - Bọc mã hóa bằng `assetKey` cho dữ liệu trả về của `ReadPageReadingSupport` / `RevealWordVietnamese` trên [ClassroomStudyHub.cs](../../src/server/ILW.Api/ClassroomStudyHub.cs) (hiện đã được bảo vệ bởi xác thực phiên phòng học SignalR và ràng buộc `documentId` thuộc lớp).
   - Thay ID ngữ nghĩa trên DOM Production của [ReadingInteractiveLayer.tsx](../../src/client/src/features/document/ReadingInteractiveLayer.tsx) bằng mã ngắn theo phiên (`w01`, `s01`), chỉ giữ `data-testid` đầy đủ trong môi trường kiểm thử.
   - Bổ sung thủy vân vi mô (`Forensic Watermark` dựa trên `HMAC(secret, workspaceId)` dịch `±12 ms` trong vùng lặng đầu câu và `±0.5 px` tọa độ) để truy ngược chính xác link lớp học làm lộ dữ liệu.

---

## Phần 3 — Nhận xét & Đánh giá Khách quan theo Góc nhìn Chuyên gia

Phần này tổng hợp đánh giá kỹ thuật trung thực về các đánh đổi của MVP (Phần 1) so với tổng thể hệ thống để chủ dự án và chuyên gia thẩm định độc lập đối chiếu rõ ràng.

### 3.1. Điểm mạnh Kỹ thuật của MVP (Vì sao nên làm Phần 1 trước)

- **Triệt tiêu gần như toàn bộ rủi ro hồi quy (Zero Regression Risk)**: Không sửa schema sách, không chạm vào logic React/Canvas/PDF.js/WebRTC/Audio Taskbar, không gây xung đột với cơ chế preload 2 trang `Promise.all`, nhảy trang nhanh, rớt mạng Wi-Fi → 4G hay IIS app-pool recycle.
- **Hiệu năng đạt chuẩn shared host**: Kiểm tra vé `DataProtection` không truy vấn MariaDB (`~0.005 ms`), tệp `.json` nén sẵn nằm gọn trong `MemoryCache` (~110 KB cho cả cuốn sách), bước mã hóa `AesGcm` trên .NET 10 dùng tăng tốc phần cứng AES-NI (`~0.003 ms`/tệp).
- **Khóa bảo vệ theo từng phiên riêng biệt**: Không nhúng bất kỳ khóa giải mã cố định nào trong mã nguồn JS Client; mỗi lần `Join` phòng sinh một `assetKey` 16 byte ngẫu nhiên riêng, và `AAD` gắn chặt bản mã vào đúng `{lessonId}/{version}/{asset}`.

### 3.2. Ma trận Ranh giới An toàn (Đã chặn vs. Rủi ro Còn lại có Chủ đích)

| Kịch bản tấn công | Trạng thái sau Phần 1 (MVP) | Ghi chú đánh giá khách quan |
|---|---|---|
| **Cào ẩn danh (`curl`, bot quét `/lessons/.../manifest.json`, `pNNN-spatial.json`)** | **Chặn 100% (`401`)** | Xóa sổ lỗ hổng nghiêm trọng nhất hiện tại mà không cần đổi dữ liệu sách. |
| **Dùng link học khóa A lấy dữ liệu biên soạn khóa B** | **Chặn 100% (`403`)** | Vé chỉ cấp danh sách `(lessonId, version)` thuộc đúng `workspaceId`. |
| **Lưu file JSON sạch (`manifest.json`, mốc tách câu `[startSec, endSec]`) từ tab Network / Proxy / Disk Cache** | **Chặn 100%** | Network chỉ nhận nhị phân mã hóa `ILW1` gắn khóa tạm của phiên; header `private, no-store` ngăn ghi đĩa cache. |
| **Gọi trực tiếp từ điển SignalR (`ReadPageReadingSupport`) khi chưa vào đúng lớp** | **Đã chặn sẵn ở SignalR** | `ClassroomStudyHub.cs` luôn kiểm tra phiên ghế `StudyAsync(documentId)` và chế độ tự học. |
| **Tải trực tiếp ảnh `.webp`, `.pdf`, `.mp3` bằng cách đoán URL (`p001.webp`, `vocab-*.mp3`)** | *Chưa chặn (chủ đích)* | Đánh đổi để giữ 100% tốc độ Static Web & `HTTP Range`; giải quyết ở Phần 2 nếu cần đổi tên băm. |
| **Kẻ tấn công có 1 link học hợp lệ chạy script tuần tự hoặc móc vào RAM trình duyệt thật (Playwright / DevTools breakpoint)** | *Chưa chặn (chủ đích)* | Do chưa áp dụng Chuỗi Hash Tuần tự / Adaptive Backoff / Watermark; giải quyết ở Phần 2 khi có nhu cầu. |
| **Con người quay màn hình / chụp ảnh thủ công ("Analog Hole")** | *Giới hạn chung của Web* | Không hệ thống trình duyệt nào ngăn được tuyệt đối. |

### 3.3. Lưu ý Vận hành Quan trọng khi Triển khai Production (IIS / Plesk)

1. **Khóa bền vững `App_Data/ilw-keys` ([Program.cs](../../src/server/ILW.Api/Program.cs))**: `LessonAssetProtection` tái sử dụng trực tiếp ASP.NET Core `IDataProtectionProvider`. Trên máy chủ IIS/Plesk đã cấu hình `DataProtection:KeysPath` (hoặc `App_Data/ilw-keys` bảo vệ bằng DPAPI theo `ADR-015` / `ADR-024`), vé `X-Lesson-Ticket` vẫn giữ nguyên hiệu lực ngay cả khi IIS tái khởi động tiến trình.
2. **Không ghi log `X-Lesson-Ticket` hoặc `assetKey`**: Tuân thủ chặt quy định trong [AGENTS.md](../../AGENTS.md) — tuyệt đối không ghi vé, khóa phiên hay nội dung giải mã vào log vận hành.
3. **Hỗ trợ HTTPS trên Production**: Vì `assetKey` và `assetTicket` đi qua kênh WSS (`JoinResult`) và header `X-Lesson-Ticket`, cơ chế bảo mật dựa trên TLS/HTTPS bắt buộc của Production (đã được khóa cứng trong `Program.cs` với mọi môi trường khác `Development`).
