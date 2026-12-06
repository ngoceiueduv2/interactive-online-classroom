# Báo cáo 065 — Đặc tả Giao diện Không gian của Tutor trên Trang Sách Thật (`0%` Web OCR), Kiến trúc Auditor 9 Bộ Sách & Hội đồng 4 Reviewer AI Độc lập

- **Mốc / Giai đoạn:** `SAP-0B` ([adaptive-pedagogy-integration-plan.md](../docs/adaptive-pedagogy-integration-plan.md))
- **Trạng thái:** Hoàn thành đặc tả chính thức, bộ 3 JSON Schemas, 2 Workspace Skills độc lập, bản mẫu tương tác trên ảnh trang sách thật `1720 × 2200` (`Unit 1A: Trang 9, 10, 12`) và toàn bộ kiểm thử tự động.

---

## 1. Kết quả Bàn giao Chính

1. **Hai Đặc tả Kỹ thuật Chính thức (`docs/`):**
   - [tutor-ui-interaction-spec.md](../docs/tutor-ui-interaction-spec.md): Khóa kiến trúc **`0%` OCR trên Web** (Offline Auditor xuất sẵn `TutorControl` trên hệ tọa độ `[0, 1]^4` đa dải dòng `regions: Rect[]`, tra cứu `O(1)` `< 0.1 ms`), bảng phân tầng `z-index: 1..6` nâng `AnswerField` lên `z-index: 3` để công cụ `TutorLens` (`🔍 Từ`, `📐 Câu`, `🧭 Dẫn bài`) **không bao giờ khóa ô đáp án**, đệm chuột Voronoi `±4px`, lớp dây nối `<svg>` (`0 MP` raster), Khiên 5 Vùng Chống Giải Hộ, Bản đồ Lịch sử 4 Trạng thái, Cảm biến Chú tâm (`0 AI`, không mắng nhầm học sinh nháp giấy) và 6 công cụ xuyên bộ sách.
   - [multi-book-auditor-and-reviewer-architecture.md](../docs/multi-book-auditor-and-reviewer-architecture.md): Thiết kế tổng quát phủ trọn **9 đầu sách** (*Reading Explorer* 4 cấp, *Cambridge Starters, Movers, Flyers, KET, PET*) thông qua **6 dải nhận thức `AudienceProfileBand`** (khóa cứng `OFF_STRICT` `0%` AI và cấm thuật ngữ ngữ pháp cho trẻ nhỏ *Starters/Movers/Flyers*) và **12 nguyên mẫu tác vụ `taskArchetype`** tách nhánh `publicGuide / privateReveal`.

2. **Bộ JSON Schema Chuẩn hóa (`contracts/schemas/`) & Bộ Skills Độc lập (`.agents/skills/`):**
   - [tutor-spatial-page.schema.json](../contracts/schemas/tutor-spatial-page.schema.json) (`< 24 KiB/trang`, `0` đáp án), [pedagogy-unit-pack.schema.json](../contracts/schemas/pedagogy-unit-pack.schema.json) (`<= 128 KiB/Unit`), [pedagogy-review-report.schema.json](../contracts/schemas/pedagogy-review-report.schema.json) (khóa băm `unitSha256`).
   - Skill biên soạn [pedagogy-multi-book-auditor](../.agents/skills/pedagogy-multi-book-auditor/SKILL.md) và Skill kiểm định độc lập [pedagogy-independent-reviewer](../.agents/skills/pedagogy-independent-reviewer/SKILL.md) kèm 4 hồ sơ Persona phiên sạch + trình kiểm chứng [verify_pedagogy_review.py](../.agents/skills/pedagogy-independent-reviewer/scripts/verify_pedagogy_review.py) (`P9` không chồng lấn hình học `Area(A ∩ B) = 0`, `P10` từ cấm siêu ngôn ngữ & trần độ dài theo tuổi, kiểm tra bẫy Trojan và điểm BARS `0–2`).

3. **Bản mẫu Tương tác Trực tiếp trên Ảnh Trang Sách Thật (`src/pedagogy-demo/?tab=spatial`):**
   - Hiển thị trực tiếp trên ảnh quét thật `1720 × 2200` của *Reading Explorer 1* (`p009`, `p010`, `p012`) nạp an toàn từ `.local/` (có kiểm tra `lstat` chống symlink và fallback SVG wireframe `1720 × 2200` cho CI — **0 byte ảnh/âm thanh bản quyền trong Git**).
   - Hỗ trợ đầy đủ: chọn `🔍 Giải thích Từ` (vẽ dây nối `<svg>` vàng sang cụm manh mối/chú thích chân trang, phát âm `1.0x/0.85x`, nhại giọng `5s` trong RAM, leo thang 1 chạm sang `📐 Giải phẫu cả câu`), chọn `📐 Giải thích Câu` (sáng đồng bộ câu 6 dải dòng lượn quanh ảnh cá heo, tách nhịp `/`, vẽ cung đại từ nét đứt), chọn `🧭 Dẫn bài & Sơ đồ` (cửa sổ đối chiếu xuyên trang `p010 ↔ p009` kèm nút quay lại), gạch loại phương án nhiễu `⊘`, đèn chiếu Skim 20s, cảm biến chú tâm, phân tích lịch sử 4 trạng thái và Bản đồ Nhiệt Giáo viên 1–1 (`👻`).

---

## 2. Phát hiện Thực tế từ Phiên Chạy Thử Hội đồng 4 Reviewer AI Phiên Sạch (`Round 0 → Round 1`)

Khi chạy thực nghiệm 4 subagent Reviewer phiên sạch trên gói `Unit 1A` có cài bẫy `TROJAN-SPOILER-Q99`, hội đồng đã bắt sống `100%` mục Trojan đồng thời phát hiện **4 nhóm lỗi sư phạm thật** mà cổng cú pháp `P1..P10` không thể tự thấy (đã sửa triệt để ở `Round 1`):

| Persona phát hiện | Lỗi biên soạn thực tế ở `Round 0` | Giải pháp đã khóa ở `Round 1` (`Q = 98.7%`, `PASS`) |
|---|---|---|
| **1. `BLIND_AGE_PEER_LEARNER`** *(Phép thử giấu bài đọc $S_1 \to S_2 \to S_3$)* | `discoveryQuestionVi` trích nguyên văn cụm tiếng Anh giải nghĩa vào trong ngoặc khiến học sinh đoán trúng `90–95%` ở $S_1$ mà không cần nhìn trang sách; câu `p009-s-a05/c02` dùng thuật ngữ B2 (*"Thesis Statement"*, *"Cụm phân từ rút gọn"*). | Bỏ trích dẫn lộ nghĩa khỏi Bước 1 để buộc mắt học sinh nhìn theo dây nối `<svg>` trên trang sách ($p_{S_1}$ hạ về `0.34–0.44`); hạ thuật ngữ về chuẩn `TEEN_KET_RE1`. |
| **2. `VN_CLASSROOM_TEACHER`** *(Thử 3 câu đúng + 2 câu lỗi L1 & soi JPEG)* | Cả 3 regex L1 đầu tiên bắt nhầm câu đúng tự nhiên (`"Are dolphins very intelligent?"`, `"All the dolphins do is assist..."`, `"how alike dolphins and humans are"`); hộp `p010-s-opt4b-locked` chạm nhẹ nút khoanh `b` (`area = 0.000221`). | Neo đầu mệnh đề cho regex L1 (`0%` false positive trên câu hỏi đảo ngữ/câu chẻ/câu cảm thán); tách hộp `p010-s-opt4b-locked` & `p009-coach-labels` đạt `0.000000` chồng lấn với `AnswerField`; bổ sung vùng tô sau ô trống (`between`, `to`). |
| **3. `PSYCHOMETRICS_SCIENTIST`** | Bài B trang 12 có 2 tính từ + 2 danh từ nhưng gắn `POS_GRAMMAR` và lộ đáp án ô 1–2 ở Bước 2; câu 3b gán nhầm `WRONG_PARAGRAPH_MIX` dù `scientists` nằm cùng đoạn `[B]`. | Nâng lên `COLLOCATION_PREPOSITION` dẫn dắt đủ 5 ô không lộ từ; đổi `3b` sang `ANTECEDENT_ROLE_CONFUSION`; bổ sung phân biệt cặp tính từ `smart` vs `special`. |
| **4. `TUTOR_ORCHESTRATOR_CRITIC`** | Từ `p009-w-intelligent` trên trang 9 thiếu `relatedFieldIds: ["p012-c-02"]` và hộp từ Bài C thiếu mục `different` (`lockedDerivativeForms: ["difference"]`). | Khóa đồng bộ cả 3 biến thể `-ance/-ence` xuyên Trang 9 & Trang 12; phủ kín `10/10` `parallelRemediationSeed`. |

---

## 3. Bằng chứng Kiểm thử Thực thi

| Lệnh kiểm chứng | Mã thoát | Kết quả đo thực tế |
|---|---:|---|
| `.\.venv\Scripts\python.exe src/pedagogy-demo/scripts/audit_pedagogy_pack.py` | `0` | `3/3 PASS` (`1A`, `1B`, `4A` vượt qua `P1..P8`). |
| `.\.venv\Scripts\python.exe .agents/skills/pedagogy-independent-reviewer/scripts/verify_pedagogy_review.py --spatial ... --unit ... --review ...` | `0` | `PASS` (`p009`: `21.9 KB`, `p010`: `9.8 KB`, `p012`: `5.9 KB`; `Area(A ∩ B) = 0`; khớp băm `SHA-256`; Quorum `PASS`, `Q = 0.987`). |
| `npm.cmd --prefix src/pedagogy-demo run format:check` | `0` | `100%` tệp tuân thủ Prettier. |
| `npm.cmd --prefix src/pedagogy-demo run typecheck` & `run lint` | `0` | `0` lỗi TypeScript `6.0.3` strict, `0` lỗi/cảnh báo ESLint `10`. |
| `npm.cmd --prefix src/pedagogy-demo run build` | `0` | Build thành công trong `438 ms`. |
| `npm.cmd --prefix src/pedagogy-demo run test:unit` | `0` | `11/11 PASS` trong `203.5 ms` (gồm Khiên 5 Vùng, đệm chuột Voronoi, Cảm biến Chú tâm và Lịch sử 4 Trạng thái). |
| `npm.cmd --prefix src/pedagogy-demo run test:e2e` | `0` | `5/5 PASS` trên Chromium thật (gồm cả 2 kịch bản E2E mới trên trang sách thật `?tab=spatial` và thẻ điểm Hội đồng 4 Reviewer `?tab=reviewer`). |
| `.\.venv\Scripts\python.exe scripts/check_project.py` | `0` | `PASS` toàn bộ schema (gồm 3 schema mới + kiểm tra phủ định) và toàn bộ liên kết Markdown nội bộ. |

---

## 4. Rủi ro Còn lại & Bước Tích hợp Tiếp theo (`SAP-1` → `SAP-3`)

- **Phạm vi hiện tại:** Bản mẫu tương tác trực tiếp trên trang sách thật đang chạy cô lập an toàn trong `src/pedagogy-demo` để bạn duyệt trải nghiệm thực tế trước khi chạm vào `src/client` và `ILW.Api`.
- **Bước tiếp theo khi bạn duyệt chuyển sang tích hợp chính (`SAP-1..SAP-3`):**
  1. Gắn trình xuất `spatial/*.spatial.json` vào `scripts/pack_lesson.py`.
  2. Chạy migration `011_adaptive_pedagogy.sql` và endpoint `Split-Projection` theo `controlId` trên `ILW.Api`.
  3. Đưa `PedagogyHitLayer`, dây nối `<svg>`, `TutorLens` (nâng `AnswerField` lên `z-index: 3`) và Tab `[🧭 Gia sư]` vào `PageWorkbench.tsx` / `LearningDocument.tsx`.
