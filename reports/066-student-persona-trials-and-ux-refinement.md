# Báo cáo 066 — Thực nghiệm 3 Tác nhân Học sinh Độc lập (Giỏi · Khá · Trung bình) trên Chromium `1366×768` & Tinh chỉnh Giao diện Gia sư

- **Mốc / Giai đoạn:** `SAP-0C` (Kiểm thử thực địa đa trình độ học sinh trên trang sách thật & hoàn thiện trải nghiệm không che khuất)
- **Trạng thái:** Hoàn thành (`PASS` toàn bộ cổng tất định `P1..P10`, `SHA-256` 4-Persona Quorum `Q = 0.9908`, `12/12` Unit tests, `5/5` Playwright E2E)
- **Tài liệu & Mã nguồn liên quan:**
  - [RealPageWorkbench.tsx](../src/pedagogy-demo/src/features/spatial/RealPageWorkbench.tsx) · [RealPageWorkbench.module.css](../src/pedagogy-demo/src/features/spatial/RealPageWorkbench.module.css)
  - [spatialTutorEngine.ts](../src/pedagogy-demo/src/engine/spatialTutorEngine.ts) · [semanticAiBridge.ts](../src/pedagogy-demo/src/engine/semanticAiBridge.ts)
  - [compile_unit1a_spatial.py](../src/pedagogy-demo/scripts/compile_unit1a_spatial.py) · [unit-1A.v2.pedagogy.json](../src/pedagogy-demo/pedagogy-packs/unit-1A.v2.pedagogy.json) · [unit-1A.v2.review.json](../src/pedagogy-demo/pedagogy-packs/unit-1A.v2.review.json)
  - [unit-1A.v1.pedagogy.json](../src/pedagogy-demo/pedagogy-packs/unit-1A.v1.pedagogy.json) · [unit-4A.v1.pedagogy.json](../src/pedagogy-demo/pedagogy-packs/unit-4A.v1.pedagogy.json)

---

## 1. Thiết kế thực nghiệm 3 tác nhân học sinh độc lập (Clean-Room Browser Trials)

Ba subagent độc lập không đọc mã nguồn (`src/`) và không đọc tài liệu thiết kế (`docs/`), trực tiếp điều khiển trình duyệt Chromium thật ở độ phân giải phổ thông của học sinh Việt Nam (`1366×768`) và tự chụp + mở đọc từng ảnh `.png` ở mọi thao tác:

| Tác nhân học sinh | Hồ sơ năng lực & hành vi thực tế | Số ảnh chụp thực tế | Trọng tâm kiểm chứng |
|---|---|---:|---|
| **Em Minh — Học sinh Giỏi (`B1+`)** | Đọc nhanh, nháp trước trên sách giấy rồi điền một mạch, muốn mở thẳng họ từ/cụm học thuật, tự đặt câu đảo ngữ & danh từ ghép (`make contact with`, `Are dolphins very intelligent?`) | `31` ảnh | Không phạt oan làm bài nhanh đúng `100%`; không bắt nhầm câu nâng cao của học sinh giỏi; tốc độ mở thẳng kiến thức mở rộng |
| **Em Lan — Học sinh Khá (`A2+`)** | Cẩn thận, dễ mỏi mắt khi lật qua lại Trang 9 ↔ Trang 10, hay phân vân câu Suy luận (`Câu 2`) và mục `d. joining other pods for games` ở Bảng B, muốn ghi chú câu hỏi gửi cô 1–1 | `38` ảnh | Đối chiếu dẫn chứng xuyên trang ngay tại chỗ, gạch loại trừ phương án `⊘`, chuyển giao ghi chú sang lớp 1–1 |
| **Em Nam — Học sinh Trung bình (`A1+–A2-`)** | Dễ ngợp chữ dài, hay khoanh vội `< 8s` hoặc bấm Kiểm tra khi còn bỏ trống, hay viết câu 3 chữ rơi động từ `to be` (`*Dolphins very intelligent`), cần nghe chậm `0.85x` | `22` ảnh | Cảm biến nhịp làm bài nhắc ấm áp không mắng, không lộ đáp án sớm khi làm sai lần đầu, bắt đúng lỗi dịch từng chữ từ tiếng Việt ở câu ngắn |

---

## 2. Các phát hiện thực tế từ ảnh chụp `1366×768` & giải pháp đã triển khai

Những lỗi thị giác và sư phạm dưới đây đều xanh trong kiểm thử tự động trước đó, chỉ lộ diện khi 3 tác nhân học sinh trực tiếp nhìn ảnh chụp màn hình thật `1366×768`:

1. **Nút gạch loại phương án nhiễu `⊘` đè lên 2 chữ cái đầu của cả 15 đáp án Trang 10 & vạch gạch đỏ bị hụt (Minh, Lan, Nam cùng phát hiện):**
   - *Hiện tượng cũ:* Nút `⊘` nằm bên phải vòng tròn `a/b/c` đè mất chữ in (`"how"` → `"⊘w"`, `"cats"` → `"⊘ts"`), còn vạch gạch đỏ cố định `11rem` bị đứt giữa câu dài.
   - *Đã xử lý:* Dời `.strikeToggleBtn` sang lề trắng **bên trái** vòng tròn `a/b/c` (`right: calc(100% + 4px)`) và đặt `.strikeBannerLine` co giãn theo tỷ lệ trang sách (`width: 2250%` so với ô tròn), phủ trọn câu dài ở cả chế độ vừa trang lẫn phóng rộng `140%` mà không che bất kỳ ký tự nào.

2. **Hộp thoại Gia sư (`anchoredPopover`) bị cắt cụt nút đóng `✕` ở mép trên & đè kín đáp án A/B/C hoặc câu manh mối cùng cột (cả 3 học sinh phát hiện):**
   - *Hiện tượng cũ:* Khi bật ngược lên trên (`bottom: ...`), đỉnh hộp thoại vượt mép trên `.sheet` làm mất tiêu đề và nút `✕` (`advantage`, `signal²`, `Câu D3`, `Bảng B`); khi mở dưới tiêu đề câu hỏi Trang 10 lại đè kín 3 đáp án `a, b, c`.
   - *Đã xử lý:* Áp dụng thuật toán **Neo Lệch Cột & Tránh Vùng Tương Tác** theo tọa độ `[0, 1]^4`:
     - **Trang 9 (2 cột):** Bấm từ/câu cột trái (`centerX < 0.50`) → hộp thoại neo sang cột phải (`left: 52%`); bấm cột phải (`centerX >= 0.50`) → hộp thoại neo sang cột trái (`left: 3%`), giữ `100%` câu đang đọc và dây nối cam không bị che.
     - **Trang 10:** Câu 1–5 neo ngay **bên dưới phương án `c`** của câu đó (cả đề lẫn 3 lựa chọn `a, b, c` hiển thị trọn vẹn phía trên); Bảng B neo phía trên bảng (`top: 24%`).
     - **Trang 12:** Phần A neo cạnh phải cột ô điền (`left: 44%`); Phần B & C neo phía trên hộp từ (`top: 9%` và `top: 42%`); kèm `Escape` đóng nhanh và tự cuộn mượt vào khung nhìn.

3. **Cửa sổ Đối chiếu Xuyên Trang chưa hiện trích dẫn tại chỗ & lật sang Trang 9 mất tô sáng dẫn chứng (Lan `A2+` phát hiện):**
   - *Đã xử lý:* Dựng thành phần **`RealPageCropPreview`** cắt trực tiếp lát ảnh thật của Trang 9 bằng biến đổi tỷ lệ `[0, 1]^4` (`0%` OCR, `0` tệp ảnh phụ) ngay bên trong hộp `🪟 Đối chiếu tại chỗ` trên Trang 10 (và xem nhanh Chú thích chân trang `1, 2` trên Trang 9). Đồng thời khi bấm `↗ Mở rộng trên Trang 9`, hệ thống giữ nguyên vùng tô sáng vàng (`cross-page-source-highlight`) và cuộn thẳng tới câu dẫn chứng.

4. **Ba lỗ hổng Chống Lộ Đáp Án & Râu ông nọ cắm cằm bà kia (Minh, Lan, Nam phát hiện):**
   - *Placeholder lộ đáp án Bảng B (Minh):* Ô nhập Bảng B có `placeholder="VD: a, c"` trùng khít đáp án Cột 1 → Đã đổi thành `"Gõ ký hiệu (a–f)"`.
   - *Lộ giải thích đáp án ngay khi vừa làm sai lần 1 (Nam):* Trước đây hễ có kết quả chấm là hiện ngay `Giải thích sau Kiểm tra: ... chọn ý b` ở Bước 1 trước khi học sinh kịp sửa → Nay chỉ tự mở khi học sinh đã trả lời **đúng**, hoặc sau khi mở Bước 2 và chủ động bấm `🔓 Xem đáp án & giải thích`.
   - *Từ `assist` ở Hộp từ Trang 12 hiện nhầm câu hỏi Đoạn `[D]` Trang 9 (Lan):* Đã biên soạn mục từ riêng cho Hộp từ Phần C Trang 12 (`p012-w-bank-assist`, `p012-w-bank-intelligent`) và ưu tiên khớp `controlId` chính xác trước `lemma`.

5. **Ba lỗi chấm câu tự viết tiếng Anh ở hai đầu phổ năng lực Giỏi & Trung bình (Minh `B1+` & Nam `A1+` phát hiện):**
   - *Bắt nhầm cụm danh từ chuẩn `"make contact with"` ở Unit 4A (Minh):* Đã tách regex L1 của `contact` để chỉ chặn khi `contact` làm động từ đi với `with` (`*contacts/contacted/contacting with`, `*I usually contact with...`), đồng thời công nhận `make [direct/first] contact with` ở Mức 3.
   - *Bắt nhầm câu hỏi đảo ngữ `"Are dolphins very intelligent?"` ở Unit 1A (Minh):* Đã neo regex thiếu `to be` vào đầu câu/đầu mệnh đề phụ và bổ sung mẫu câu đảo ngữ + thì hoàn thành (`have assisted`).
   - *Câu 3 chữ lỗi L1 `"Dolphins very intelligent"` bị chặn bởi kiểm tra độ dài `< 4 từ` nên mất lời giảng thiếu `to be` (Nam):* Đã ưu tiên quét luật L1 của Auditor ngay từ câu `>= 2 từ` trước bước kiểm tra độ dài trong `evaluateTransferSentence`.

6. **Tinh chỉnh riêng cho từng nhóm học sinh & kết nối Giáo viên 1–1:**
   - **Cho học sinh Giỏi (Minh):** Thêm nút 1 chạm `⚡ Em đã biết nghĩa — Mở nhanh Họ từ & Cụm học thuật` ở Bước 1, bổ sung trọn vẹn `9/9` bản thiết kế giải phẫu câu (`sentenceBlueprints`) trên Trang 9 và làm giàu cụm từ học thuật (`highly intelligent species`, `give assistance to`).
   - **Cho học sinh Khá (Lan):** Thêm ô nhập ghi chú câu hỏi gửi giáo viên ngay khi bấm `🙋 Ghim hỏi Thầy/Cô` và đồng bộ tức thì sang tab `👩‍🏫 Lớp 1–1 & Ký ức` (`spatial-pins-handoff`), Việt hóa toàn bộ mã kỹ thuật (`ANTECEDENT_ROLE_CONFUSION` → `"Bẫy nhầm chủ thể thực hiện hành động trong cùng đoạn"`, `p010-a-03` → `"Trang 10 · Câu 3"`), và mở đủ trọn câu mở đoạn cho `⚡ Đèn Skim 20s`.
   - **Cho học sinh Trung bình (Nam):** Gắn nhãn nhắc nhở ngay sát nút `✓ Kiểm tra` + viền vàng trên các ô bỏ trống khi bấm nộp thiếu, hiện phản hồi ấm áp khi đoán nhầm Bước 1, thêm nút `🐢 0.85x` trên cả Bàn Đọc Học sinh, và dịch chuyển nút `✓ Kiểm tra` Bài A Trang 9 / Phần A Trang 12 vào khoảng trắng sạch (`0%` đè chữ `Teamwork` hay `(1–5).`).

---

## 3. Kết quả kiểm thử & Đo lường thực tế

| Hạng mục kiểm chứng | Câu lệnh thực thi | Exit code | Kết quả đo được |
|---|---|---:|---|
| Biên dịch gói tọa độ & kiểm định P1–P8 | `.\.venv\Scripts\python.exe src/pedagogy-demo/scripts/compile_unit1a_spatial.py` & `audit_pedagogy_pack.py` | `0` | `p009` (`22.8 KB`), `p010` (`9.8 KB`), `p012` (`5.9 KB` — đều `< 24 KB`); `PASS` cả 3 gói `1A, 1B, 4A` |
| Cổng hình học P9, trần thuật ngữ P10 & Quorum 4 Reviewer | `.\.venv\Scripts\python.exe .agents/skills/pedagogy-independent-reviewer/scripts/verify_pedagogy_review.py ...` | `0` | `PASS` (`0.000000` chồng lấn cùng kênh, khớp `SHA-256`, `Q = 0.9908 >= 0.85`) |
| Định dạng, Kiểu tĩnh TS, ESLint & Đóng gói | `npm.cmd --prefix src/pedagogy-demo run format:check / typecheck / lint / build` | `0` | `0` lỗi kiểu tĩnh / lint; bản dựng production `251ms` (`188.8 KB` gzip JS) |
| Kiểm thử đơn vị (bao gồm hồi quy câu 3 từ L1 & câu nâng cao B1+) | `npm.cmd --prefix src/pedagogy-demo run test:unit` | `0` | `12/12 PASS` (`215.1ms`) |
| Kiểm thử trình duyệt thật Playwright E2E | `npm.cmd --prefix src/pedagogy-demo run test:e2e` | `0` | `5/5 PASS` (`7.8s`) |
| Kiểm tra toàn cục dự án & liên kết tài liệu | `.\.venv\Scripts\python.exe scripts/check_project.py` | `0` | `PASS` toàn bộ schema, negative checks, đồ thị task và liên kết Markdown |

---

## 4. Rủi ro còn lại & Bước tiếp theo

- **Rủi ro còn lại:** Các trang sách thương mại (`.jpg`, `.mp3`, `.mp4`, `.pdf`) và ảnh chụp thử nghiệm vẫn được giữ nghiêm ngặt trong `.local/` (đã gitignore, `0` tệp bản quyền đưa lên Git).
- **Bước tiếp theo khi chủ dự án phê duyệt:** Mở rộng biên soạn bằng bộ kỹ năng `pedagogy-multi-book-auditor` + `pedagogy-independent-reviewer` sang các bài tiếp theo của *Reading Explorer 1–4* và nhóm *Cambridge Starters / Movers / Flyers / KET / PET*, hoặc tích hợp lớp overlay `[0, 1]^4` vào ứng dụng lớp học chính (`src/`).
