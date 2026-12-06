# Báo cáo 063 — Demo Hệ thống Sư phạm Thích ứng có Kịch bản (Reading Explorer 1)

- **Phạm vi:** Project demo độc lập tại [src/pedagogy-demo](../src/pedagogy-demo/README.md), kèm bộ tài liệu đặc tả nền tảng tại [scripted-adaptive-pedagogy.md](../docs/scripted-adaptive-pedagogy.md) và lộ trình tích hợp 6 giai đoạn tại [adaptive-pedagogy-integration-plan.md](../docs/adaptive-pedagogy-integration-plan.md). Tách biệt hoàn toàn với Tutor hỏi-đáp tĩnh kiểu cũ ([english-tutor-design.md](../docs/english-tutor-design.md)) và không chạm vào mã `src/client` / `src/server` nơi luồng ghi hình V2 đang thực hiện.
- **Trạng thái:** Hoàn thành demo & kiểm chứng thực tế trên trình duyệt Chromium với bộ tư liệu nguồn `Reading Explorer 1 (Third Edition)`.

## 1. Kết quả triển khai nhìn thấy

1. **Khai thác trọn bộ tư liệu nguồn `Reading Explorer 1` (Offline Auditor + Local HTTP Range Bridge):**
   - Công cụ biên soạn offline [compile_re1_pedagogy.py](../src/pedagogy-demo/scripts/compile_re1_pedagogy.py) đọc trực tiếp PDF sách học sinh (176 trang), Teacher's Guide & Answer Key (72 trang), danh mục từ vựng mục tiêu theo Unit/CEFR và 12 tệp lời thoại video để sinh [book_cumulative_index.json](../src/pedagogy-demo/src/data/book_cumulative_index.json) gồm **24 bài đọc (`1A`–`12B`) và 240 từ mục tiêu** kèm tần suất lặp lại ở các Unit kế tiếp (VD: `special` lặp ở 8 bài sau, `system` ở 6 bài, `intelligent` ở 4 bài).
   - Plugin Vite cục bộ trong [vite.config.ts](../src/pedagogy-demo/vite.config.ts) phục vụ trang sách gốc (`/api/re1/page/:n`), audio bài đọc (`/api/re1/audio/:file`) và video National Geographic (`/api/re1/video/:file`) qua `HTTP 206 Partial Content` mà không đưa tài sản thương mại vào Git.
2. **Cổng Kiểm định Phản biện Chéo — Critic Gate ([audit_pedagogy_pack.py](../src/pedagogy-demo/scripts/audit_pedagogy_pack.py) & [pedagogyCritic.ts](../src/pedagogy-demo/src/engine/pedagogyCritic.ts)):**
   - Biên soạn đầy đủ 3 gói chuẩn [pedagogy.schema.json](../src/pedagogy-demo/schemas/pedagogy.schema.json): [unit-1A](../src/pedagogy-demo/pedagogy-packs/unit-1A.v1.pedagogy.json) (*The Incredible Dolphin*), [unit-1B](../src/pedagogy-demo/pedagogy-packs/unit-1B.v1.pedagogy.json) (*Master of Disguise* + Video *A Chameleon's Colors*) và [unit-4A](../src/pedagogy-demo/pedagogy-packs/unit-4A.v1.pedagogy.json) (*Life Beyond Earth?*).
   - Chặn tự động 4 nhóm lỗi biên soạn: bịa trích dẫn (`clueQuoteExact` / `evidenceQuoteExact` lệch chữ gốc), lộ đáp án hoặc nghĩa đích ở gợi ý bước 1, vượt trần 3 mục `GEAR_2` trên một đoạn văn hoặc câu chọn quá 7 chữ, và dùng từ học thuật B2/C1 trong `simpleEnglish`.
3. **Bàn Đọc Thích ứng & Máy trạng thái Tutor Engine ngoài React ([tutorEngine.ts](../src/pedagogy-demo/src/engine/tutorEngine.ts)):**
   - **Thẻ nổi neo sát dòng (`AnchoredLexicalCard`) + Ngân sách Ma sát Nhận thức (`frictionBudget.ts`):** Trần 1 lần dừng suy luận sâu trên mỗi đoạn văn hoặc trong 45 giây; từ thứ hai tự động hạ xuống `GEAR_1_INSTANT_FLOW` (3 giây) để bảo vệ mạch đọc.
   - **Hộp số 4 trạng thái thực thi:** `GEAR_1` (giải nhanh 3s), `GEAR_2` (tô sáng `clueQuoteExact` màu vàng + **Bộ lọc Thái độ Nghiêm túc `< 1.2s`** không trách mắng + mở khóa **Hypercorrection** ngay khi đoán sai nghiêm túc), `GEAR_3A` (đánh thức ký ức câu chuyện xuyên Unit `1A` → `1B` → `4A` kèm nút cứu trợ êm ái), và `GEAR_3B` (click lại trong buổi → tung mẹo ghim trí nhớ `mnemonicReclickVi` và ghim lên Ưu tiên #1 cuối bài).
   - **Đọc hiểu, Điền từ, Cuối bài 90s & Khởi động 45s:** Cảnh báo sớm theo hồ sơ bẫy `recent_trap_types` (`WRONG_PARAGRAPH_MIX`, `LEXICAL_TRAP_EXACT_WORDS`, `OPPOSITE_MEANING`), gợi ý vị trí từ loại trước ngữ nghĩa, khóa cứng tối đa **3 Mảnh ghép Vàng** cuối bài (mở đặt câu cá nhân chấm bằng Semantic AI) và tối đa **2 câu truy xuất ngược** (`as____`) đầu buổi mới.
   - **Thiết kế lưu trữ tối giản:** [011_adaptive_pedagogy.sql](../src/pedagogy-demo/sql/011_adaptive_pedagogy.sql) tương thích cấu trúc `009_solo_study.sql` / `StudyLearningStore.cs`.

## 2. Bằng chứng kiểm thử & Đo hiệu năng

| Hạng mục kiểm thử | Câu lệnh thực thi | Kết quả & Số đo thực tế |
|---|---|---|
| Kiểm định Critic Gate & xuất Preview GV | `.\.venv\Scripts\python.exe src/pedagogy-demo/scripts/audit_pedagogy_pack.py` & `compile_re1_pedagogy.py` | Exit `0` · `3/3` gói đạt (`1A`, `1B`, `4A` — 40 mục từ vựng, 9 ma trận bẫy câu hỏi, 6 bài điền từ); tổng hợp `24/24` bài đọc và `240` từ mục tiêu. |
| Kiểm tra kiểu tĩnh, Lint, Format & Build | `npm.cmd --prefix src/pedagogy-demo run typecheck` · `lint` · `format:check` · `build` | Exit `0` · `0` lỗi TypeScript/ESLint/Prettier · Vite bundle build trong `205 ms` (`CSS 4.97 kB gzip`, `JS 122.05 kB gzip`). |
| Unit Tests (Logic Sư phạm & Ngân sách Ma sát) | `npm.cmd --prefix src/pedagogy-demo run test:unit` | Exit `0` · `5/5 PASS` trong `115.7 ms` · Thời gian xử lý mỗi quyết định của Tutor Engine đo được `0.23 ms – 1.25 ms` (`0 token`). |
| Kiểm thử Trình duyệt Thực tế (Playwright Chromium) | `npm.cmd --prefix src/pedagogy-demo run test:e2e` | Exit `0` · `3/3 PASS` trong `5.1 s` · Xác nhận tô sáng manh mối, Seriousness Gate `< 1.2s`, tự động hạ cấp giữ mạch đọc, `GEAR_3A`/`3B`, `HTTP 206` audio stream, nâng `mastery_level = 3` và phòng thí nghiệm bắt lỗi Critic Gate. |
| Kiểm tra toàn vẹn liên kết & hợp đồng Repo | `.\.venv\Scripts\python.exe scripts/check_project.py` | Exit `0` · Toàn bộ schema, đồ thị task và liên kết Markdown nội bộ hợp lệ. |

## 3. Phát hiện trong quá trình kiểm thử & Cách xử lý

- **Phát hiện 1 (Critic Gate bắt lỗi tải nhận thức):** Bản nháp đầu của `unit-1B` (`hide`) và `unit-4A` (`powerful`) có 1 lựa chọn đoán nhanh dài 8 từ tiếng Việt, vượt ngưỡng đọc lướt 7 từ. **Xử lý:** Rút gọn còn 5–6 từ tự nhiên, tái kiểm tra đạt 100%.
- **Phát hiện 2 (Playwright E2E phát hiện trải nghiệm Khởi động 45s):** Khi học sinh gõ đúng từ `assist` ở màn Khởi động 45 giây, việc cập nhật ngay `nextReviewAt` (+7 ngày) khiến thẻ biến mất tức thì trước khi học sinh kịp đọc lời khen xác nhận. **Xử lý:** Cố định danh sách 2 thẻ khởi động trong phiên cho tới khi học sinh đóng khung hoặc chuyển bài, giúp phản hồi thị giác rõ ràng và mượt mà.

## 4. Hướng tích hợp tiếp theo (khi chủ dự án duyệt đưa vào luồng chính)

1. Áp dụng migration [011_adaptive_pedagogy.sql](../src/pedagogy-demo/sql/011_adaptive_pedagogy.sql) nối tiếp `010_cloud_recordings.sql` và bổ sung truy vấn đọc/ghi vào `StudyLearningStore.cs` (xem cập nhật kiểm toán đa tác nhân tại [Báo cáo 064](064-multi-agent-pedagogy-review.md)).
2. Chạy pipeline `compile_re1_pedagogy.py` sinh trọn bộ `v1.pedagogy.json` cho 21 bài đọc còn lại của `Reading Explorer 1` kèm bước duyệt nhanh `pedagogy-preview/unit-*.md` cho giáo viên chuyên môn.
