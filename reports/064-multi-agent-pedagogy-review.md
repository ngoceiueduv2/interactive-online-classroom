# Báo cáo 064 — Kiểm toán Đa Tác nhân 4 Vòng & Chuẩn hóa Kiến trúc `Auditor → Tutor → AI` (SAP)

- **Phạm vi:** Rà soát phản biện chéo 4 vòng trên toàn bộ tài liệu kiến trúc ([scripted-adaptive-pedagogy.md](../docs/scripted-adaptive-pedagogy.md), [adaptive-pedagogy-integration-plan.md](../docs/adaptive-pedagogy-integration-plan.md)), dữ liệu chuyển đổi sách *Reading Explorer 1 (Third Edition)* ([book_cumulative_index.json](../src/pedagogy-demo/src/data/book_cumulative_index.json), 3 gói chuẩn `1A`, `1B`, `4A`), cổng kiểm định `P1..P8` và mã nguồn [src/pedagogy-demo](../src/pedagogy-demo/README.md). Không chạm vào `src/client`, `src/server` hay `reports/062-recording-resilience-v2.md`.
- **Trạng thái:** Hoàn thành đồng thuận 5/5 góc nhìn chuyên gia và nghiệm thu đầy đủ trên trình duyệt Chromium.

## 1. Năm Góc nhìn Phản biện & Các Quyết định Điều phối Đã Chốt

Hội đồng 5 subagent độc lập gồm: (1) **Giáo viên EFL & Tổ trưởng Chuyên môn *Reading Explorer 1***, (2) **Gia sư Socratic & Hybrid AI Coach**, (3) **Học sinh Việt Nam 13–16 tuổi & UX/Accessibility**, (4) **Chuyên gia Khoa học Nhận thức & Tâm trắc học**, và (5) **Kiến trúc sư Hệ thống & Bảo mật**. Qua 4 vòng đối thoại phản biện, Coordinator đã thống nhất và hiện thực hóa các nội dung cốt lõi sau:

1. **Chuẩn hóa Vai trò Tất định của `Auditor` và Ranh giới Dùng AI của `Tutor` ($\mathcal{D}_{\text{Tutor}}$):**
   - **Auditor** nhúng trực tiếp bộ chỉ dẫn & quy tắc tất định vào từng gói bài học (`unitTutorDirectives` và `tutorNotes`): gồm quy tắc bắt lỗi giao thoa tiếng mẹ đẻ (`l1InterferenceRules` như `*contact with someone`, `*very whole`, `*alike + noun`, `*powerfull`, `*search videos`), gợi ý cứu trợ tất định Bậc 2 (`step2DeterministicRescueVi`) và khung sinh bài tập song song (`parallelExampleSeed` / `aiRemediationSpec`).
   - **Tutor** giải quyết tất định ~80–85% lượt tương tác (`< 5 ms`, `0 AI token`), tuân thủ **Luật Phễu Âm-Trước-Dương (`Negative-Before-Positive Law`)** — quét `l1InterferenceRules` và dấu tiếng Việt Telex **trước** khi kiểm tra từ vựng/collocation chuẩn.
   - **Khi nào Tutor triệu tập AI (luôn truyền kèm `tutorNotes` của Auditor):**
     - **`AI-1` (`ComprehendNovelInput` — Xử lý nội dung mới từ học sinh):** Khi học sinh diễn đạt cách hiểu nghĩa bằng lời riêng, viết câu tiếng Anh sáng tạo ngoài mẫu dự liệu hoặc đặt câu hỏi tò mò mở (nếu offline: lưu câu kèm trạng thái `pending_teacher` lên Phiếu Giáo viên 1–1 thay vì chấm khống).
     - **`AI-2` (`GenerateParallelContent` — Tạo nội dung mới cho học sinh):** Khi học sinh đã mở hết Bậc 2 tất định mà vẫn vướng bẫy, Tutor sinh 1 bài tập vi mô song song (2–3 lựa chọn đảo vị trí bằng hàm băm, hậu kiểm chống lộ đáp án & chống trùng `5-gram` với câu gốc, lưu cache liên phiên).
2. **Hiệu chỉnh Dữ liệu Chuyển đổi Sách *Reading Explorer 1* & Cổng Kiểm định 8 Vị từ (`P1..P8`):**
   - Sửa chuẩn `bookPages` bị lệch ở 10/12 Unit, tách riêng `passagePages` (loại bỏ nhiễu đề bài `"Circle..."`, `"PREDICTING"` và hộp từ vựng bài trước làm sai lệch thống kê `futureCount`), chuẩn hóa 15 tên kỹ năng theo trang 5 *Scope & Sequence*, bổ sung 8 biểu thức cụm từ ghép (`in reality`, `pay attention`, `take part`...) và dạng bất quy tắc (`hide/hid/hidden`, `forget/forgot`).
   - Nâng cấp đủ **5/5 câu Reading Comprehension** cho mỗi gói (`1A`, `1B`, `4A` — tổng 15 câu phủ đủ 6 kỹ năng), đủ 10/10 từ mục tiêu của `4A` (`whole`, `search`), phủ kín `tutorNotes` cho 15/15 câu RC + 6 bài Từ vựng, và dọn sạch toàn bộ chú thích trong ngoặc làm lộ bẫy trên mặt nút `microDrill`.
   - Mở rộng Critic Gate lên **8 vị từ (`P1..P8`)**: bổ sung $P_7^*$ (cấm tập trung quá 60% đáp án đúng vào 1 vị trí) và $P_8^*$ (kiểm tra an toàn biểu thức chính quy chống ReDoS $\le 120$ ký tự tương thích `RegexOptions.NonBacktracking`, cấm khớp nhầm câu mẫu đúng và cấm lộ nhãn trên nút `microDrill`).
3. **Hiệu chuẩn Toán học, Trải nghiệm Học sinh `1366×768` & Khép kín Lớp 1–1 (`011_adaptive_pedagogy.sql`):**
   - **Seriousness Gate Bất đối xứng:** Sàn phản xạ `650 ms` cho mọi cú chạm; nếu học sinh đọc nhanh chọn **đúng** ở `>= 650 ms` được mở nghĩa khen ngay (kèm giảm chấn độ tin cậy), chỉ nhắc nhẹ khi chọn **sai** vội vàng dưới ngưỡng suy ngẫm `1400–2300 ms`.
   - **Tách biệt Tâm trắc học & FSRS-lite 90 ngày:** Tách `remediation_attempts / remediation_hits` (kết quả câu `AI-2`) khỏi `correct_first_try`; khóa hồi quy FSRS tối đa `1` bậc/từ/phiên và mở rộng chu kỳ ôn lên `90` ngày qua `review_streak`.
   - **Giao diện Học sinh & Cầu nối Giáo viên 1–1:** Thu gọn thanh thông số kỹ thuật vào ngăn `"🛠️ Chế độ Chuyên gia"` đóng mặc định (tách đồng hồ 1Hz riêng không gây re-render toàn trang), neo thẻ ngay sau câu chứa manh mối, mở khóa **mỗi thời điểm chỉ 1 nút cứu trợ** (`🧭 Gợi ý tìm chỗ đọc` $\to$ `🔍 Soi sát câu chốt` $\to$ `🌱 Thử thêm 1 câu mini tương tự`), cố định thẻ Mảnh ghép Vàng sau khi nộp câu để không biến mất tức thì khi lên Mức 3, và bổ sung **Phiếu Triage 3 phút + Ghim từ nóng (`+100 WarmupScore`)** cho Giáo viên 1–1.
   - **Hệ thống & MariaDB `011`:** Đổi số hiệu từ `010` sang [011_adaptive_pedagogy.sql](../src/pedagogy-demo/sql/011_adaptive_pedagogy.sql) (tránh đụng `010_cloud_recordings.sql`), khóa dòng cha `students.student_id FOR UPDATE` dưới `ReadCommitted`, dùng `utf8mb4_bin` cho `lemma`, và dùng `pipeline` + ghi `.tmp` nguyên tử trong [vite.config.ts](../src/pedagogy-demo/vite.config.ts).

## 2. Bằng chứng Kiểm thử & Số đo Thực tế

| Hạng mục kiểm thử | Câu lệnh thực thi | Kết quả & Số đo thực tế |
|---|---|---|
| Cổng Kiểm định 8 Vị từ (`P1..P8`) & Trình biên dịch RE1 | `.\.venv\Scripts\python.exe src/pedagogy-demo/scripts/audit_pedagogy_pack.py` & `compile_re1_pedagogy.py` | Exit `0` · `3/3 PASS` (`1A`, `1B`, `4A`: 43 mục từ vựng, 15/15 câu RC, 6 bài Từ vựng); biên dịch `24/24` bài đọc, `240` từ mục tiêu và xuất 3 hồ sơ Markdown cho Giáo viên trưởng. |
| Kiểm tra Định dạng, Kiểu tĩnh, Lint & Production Build | `npm.cmd --prefix src/pedagogy-demo run format:check` · `typecheck` · `lint` · `build` | Exit `0` · `0` lỗi Prettier / TypeScript 6.0 / ESLint · Build production trong `737 ms` (`CSS 5.89 kB gzip`, `JS 153.42 kB gzip`). |
| Unit Tests (Công thức $F(t)$, $\Sigma$, Luật L1, AI-2, FSRS, Critic P8) | `npm.cmd --prefix src/pedagogy-demo run test:unit` | Exit `0` · `7/7 PASS` trong `199.98 ms` · Độ trễ nhánh tất định & bắt lỗi L1 đo được `0.18 ms – 2.56 ms` (`0 AI token`). |
| Kiểm thử Trình duyệt Thực tế (Playwright Chromium) | `npm.cmd --prefix src/pedagogy-demo run test:e2e` | Exit `0` · `3/3 PASS` trong `5.6 s` · Kiểm chứng bậc thang `Step 1 → Step 2 → AI-2`, bắt lỗi Telex & luật L1 `*search videos`, `GEAR_3B` 2 cực, Giáo viên ghim từ lên Khởi động 45s và phòng thí nghiệm `P8`. |
| Kiểm định Toàn cục Kho mã & Liên kết Tài liệu | `.\.venv\Scripts\python.exe scripts/check_project.py` | Exit `0` · Mọi schema, đồ thị công việc và liên kết Markdown hợp lệ. |

## 3. Phát hiện Thực tế Khi Chạy Kiểm thử & Cách Khắc phục

1. **Cổng $P_8^*$ bắt ngay 9 biểu thức chính quy có nguy cơ ReDoS hoặc quá dài:** Trong lần chạy đầu tiên sau khi thêm luật L1 mới, `audit_pedagogy_pack.py` phát hiện các mẫu có nhóm lượng từ lồng nhau `(?:\w+\s+)?` và độ dài `121–198` ký tự. **Xử lý:** Tách thành các mẫu tuyến tính phẳng `< 115` ký tự không có lượng từ lồng nhau, đạt `3/3 PASS`.
2. **Playwright Chromium phát hiện thẻ Mảnh ghép Vàng tự biến mất trong `0ms` khi học sinh viết câu đúng:** Khi học sinh nộp câu đúng với từ `search` ở cuối bài `4A`, việc nâng ngay `masteryLevel` lên `3` khiến hàm lọc loại từ đó khỏi danh sách và đẩy từ mới (`powerful`) thế chỗ trước khi học sinh kịp đọc lời khen. **Xử lý:** Neo cố định các mục đã nộp câu trong phiên cuối bài, giữ nguyên phản hồi khích lệ của Gia sư và không sinh thêm bài phạt ngoài ý muốn.

## 4. Bước Tiếp theo Khi Ghép Vào Dự án Chính

Sau khi luồng Ghi hình V2 hoàn tất commit hiện hành trên `src/client` và `src/server`, có thể triển khai tuần tự theo lộ trình `SAP-1` → `SAP-5` đã khóa tại [adaptive-pedagogy-integration-plan.md](../docs/adaptive-pedagogy-integration-plan.md) (bắt đầu từ `scripts/align_pedagogy_ocr.py` và migration `deploy/migrations/011_adaptive_pedagogy.sql`).
