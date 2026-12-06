# Scripted Adaptive Pedagogy Demo · Reading Explorer 1

Project demo độc lập trong `src/pedagogy-demo/` minh họa kiến trúc **Hệ thống Sư phạm Thích ứng có Kịch bản (Scripted Adaptive Pedagogy)** cho bộ sách *National Geographic Reading Explorer 1 (Third Edition)* — tách biệt hoàn toàn với Tutor hỏi-đáp tĩnh kiểu cũ và không đụng chạm luồng `recording` đang chạy song song ở `src/client` / `src/server`.

- **Tài liệu nền tảng để tích hợp vào dự án chính:** [Đặc tả kiến trúc & công thức toán học](../../docs/scripted-adaptive-pedagogy.md) · [Đặc tả giao diện Tutor trên trang sách thật](../../docs/tutor-ui-interaction-spec.md) · [Kiến trúc Auditor 9 bộ sách & Hội đồng Reviewer độc lập](../../docs/multi-book-auditor-and-reviewer-architecture.md) · [Kế hoạch tích hợp](../../docs/adaptive-pedagogy-integration-plan.md) · [Báo cáo nghiệm thu 065](../../reports/065-spatial-tutor-ui-and-multibook-auditor.md)

## 1. Kiến trúc Phân vai 3 Tầng

1. **Tầng 1 — Offline Auditor (`scripts/compile_re1_pedagogy.py` & `scripts/audit_pedagogy_pack.py`):**
   - Khai thác trực tiếp tư liệu nguồn tại `D:\Downloads\Reading Explorer 3ed 1` (PDF sách học sinh 176 trang, Teacher's Guide & Answer Key 72 trang, danh sách 240 từ mục tiêu CEFR A2–B2, 24 track MP3 và 12 video MP4 kèm transcript).
   - Xây dựng lũy tiến [book_cumulative_index.json](src/data/book_cumulative_index.json) từ `Unit 1A` đến `Unit 12B` (24 bài đọc, 240 từ vựng mục tiêu và bản đồ tái xuất hiện xuyên Unit).
   - Chạy **Cổng Kiểm định Phản biện 8 Vị từ (`P1..P8`)** đối chiếu [pedagogy.schema.json](schemas/pedagogy.schema.json): khớp nguyên từ `surfaceForm` & trích dẫn nguyên văn `clueQuoteExact`/`evidenceQuoteExact`, chặn lộ đáp án & lộ nhãn trên nút `microDrill`, giới hạn tối đa 3 từ `GEAR_2`/đoạn, kiểm soát từ vựng `simpleEnglish` ở ngưỡng A1–A2, chống thiên lệch vị trí đáp án và kiểm định an toàn biểu thức chính quy chống ReDoS (`P8`).
2. **Tầng 2 — Online Tutor Engine ([tutorEngine.ts](src/engine/tutorEngine.ts), [frictionBudget.ts](src/engine/frictionBudget.ts), [learnerMemoryStore.ts](src/engine/learnerMemoryStore.ts)):**
   - Máy trạng thái tất định ngoài vòng đời React (`< 5ms`, `0 AI token` cho ~80–85% lượt tương tác) thực thi bộ quy tắc `unitTutorDirectives` & `tutorNotes` (`l1InterferenceRules`, `step2DeterministicRescueVi`) của Auditor.
   - **Ngân sách Ma sát Nhận thức $F(t)$ & Seriousness Gate Bất đối xứng:** Neo phân rã theo thời điểm đóng thẻ; khen ngay học sinh đọc nhanh chọn đúng ($\ge 650\text{ ms}$) nhưng nhắc nhẹ khi bấm sai vội vàng ($< \Delta t_{\text{delib}}$).
   - **Bậc thang 1 Nút Cứu trợ, Ôn 90s Cuối bài (`1 câu viết + 2 micro-drill`) & Cầu nối Giáo viên 1–1:** Tách `remediationHits` khỏi `correctFirstTry`, khóa hồi quy FSRS tối đa 1 bậc/phiên (chu kỳ tới 90 ngày) và tích hợp Phiếu Triage 3 phút + Ghim từ nóng cho Giáo viên 1–1.
3. **Tầng 3 — Hybrid Semantic & Generative AI ([semanticAiBridge.ts](src/engine/semanticAiBridge.ts)):**
   - **AI-1 (`ComprehendNovelInput`):** Hiểu cách đoán nghĩa tự do lạ, chấm câu tiếng Anh sáng tạo nằm ngoài mẫu của Auditor và trả lời câu hỏi tò mò mở (nếu offline: ghim `pending_teacher` lên Phiếu Giáo viên 1–1).
   - **AI-2 (`GenerateParallelContent`):** Sinh bài tập vi mô song song (2–3 lựa chọn có cache & hậu kiểm `5-gram`) khi học sinh đã mở hết Bậc 2 tất định mà vẫn cần thêm ví dụ thực hành.

## 2. Chạy Demo & Kiểm thử

```powershell
# 1. Biên dịch Sổ tay Toàn sách, Tọa độ Không gian [0,1]^4 (0% Web OCR) & chạy Critic Gate P1..P10 + Quorum
.\.venv\Scripts\python.exe src/pedagogy-demo/scripts/audit_pedagogy_pack.py
.\.venv\Scripts\python.exe src/pedagogy-demo/scripts/compile_unit1a_spatial.py
.\.venv\Scripts\python.exe .agents/skills/pedagogy-independent-reviewer/scripts/verify_pedagogy_review.py --spatial src/pedagogy-demo/spatial-pages/p009.spatial.json src/pedagogy-demo/spatial-pages/p010.spatial.json src/pedagogy-demo/spatial-pages/p012.spatial.json --unit src/pedagogy-demo/pedagogy-packs/unit-1A.v2.pedagogy.json --review src/pedagogy-demo/pedagogy-packs/unit-1A.v2.review.json

# 2. Kiểm tra định dạng, kiểu tĩnh, lint, build và chạy Unit Tests
npm.cmd --prefix src/pedagogy-demo run format:check
npm.cmd --prefix src/pedagogy-demo run typecheck
npm.cmd --prefix src/pedagogy-demo run lint
npm.cmd --prefix src/pedagogy-demo run build
npm.cmd --prefix src/pedagogy-demo run test:unit

# 3. Chạy kiểm thử trình duyệt thực tế (Playwright E2E, gồm cả Bàn học trên Ảnh Trang Sách Thật ?tab=spatial)
npm.cmd --prefix src/pedagogy-demo run test:e2e

# 4. Mở giao diện trải nghiệm tại http://localhost:5185/?tab=spatial
npm.cmd --prefix src/pedagogy-demo run dev
```

Gói mở rộng cơ sở dữ liệu hữu hạn chống deadlock tương thích `StudyLearningStore.cs` nằm tại [011_adaptive_pedagogy.sql](sql/011_adaptive_pedagogy.sql). Giữ nguyên tắc [AGENTS.md](../../AGENTS.md): toàn bộ PDF, MP3 và MP4 thương mại tại `D:\Downloads\Reading Explorer 3ed 1` được phục vụ qua cầu nối HTTP Range cục bộ trong [vite.config.ts](vite.config.ts) và không đưa vào Git.
