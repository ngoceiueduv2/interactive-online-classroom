# Đặc tả Kỹ thuật Giao diện & Tương tác Không gian của Tutor trên Trang Sách (`Tutor Spatial UI Specification`)

**Trạng thái:** Đặc tả kỹ thuật chính thức (`v1.0`) — Cơ sở tích hợp vào `src/client/src/features/document/`
**Tài liệu liên kết:** [scripted-adaptive-pedagogy.md](scripted-adaptive-pedagogy.md) · [multi-book-auditor-and-reviewer-architecture.md](multi-book-auditor-and-reviewer-architecture.md) · [adaptive-pedagogy-integration-plan.md](adaptive-pedagogy-integration-plan.md) · [book-authoring-rules.md](../authoring/book-authoring-rules.md) · [learning-ux.md](../specs/learning-ux.md)

---

## 1. Tiên đề Kiến trúc Bất biến

1. **`0%` OCR trên Web & Runtime:** Trình duyệt và API thời gian thực tuyệt đối không chạy OCR, không phân tích ảnh và không tách chữ từ ảnh trang sách. Toàn bộ vùng bấm (`TutorControl`) được **Offline Auditor** biên soạn, làm sạch và kiểm định hình học sẵn trên hệ tọa độ chuẩn hóa `[0, 1]^4` giống hệt [page-metadata.schema.json](../../contracts/schemas/page-metadata.schema.json).
2. **Nhận diện `O(1)` (`< 0.1 ms`) & Chống giả mạo ngữ cảnh (`Zero Client Text Spoofing`):** Mỗi vùng chạm mang một `controlId` bất biến. Khi học sinh thao tác, trình duyệt tra cứu trực tiếp `controlsById.get(controlId)` trong `O(1)` và chỉ gửi `(lessonId, version, pageId, controlId)` lên máy chủ. Máy chủ tự ánh xạ sang kịch bản bảo mật trong `<Content__RubricRoot>` — học sinh không thể chỉnh sửa chuỗi văn bản gửi lên để lừa AI giải hộ bài chưa nộp.
3. **Không khóa ô đáp án (`Zero AnswerField Hijack`):** Các công cụ con trỏ của Tutor vận hành qua trạng thái độc lập `tutorLens`, giữ nguyên `tool === "select"` của [VectorLayer.tsx](../../src/client/src/features/document/VectorLayer.tsx) và đặt `AnswerField` ở tầng `z-index` cao hơn lớp điểm chạm Tutor. Học sinh bấm vào ô điền từ hoặc phương án `A/B/C/D` luôn nhập được bài ngay lập tức dù quên tắt công cụ Tutor.
4. **Không bóp hẹp trang sách trên laptop `1366×768` (`Zero 3-Column Squeeze`):** Không mở cột thứ 3 `.tutorOutlet` cạnh trang sách. Tương tác tại chỗ dùng **Thẻ Neo Cạnh Vùng Bấm (`Viewport-Clamped Popover`)** + lớp **`<svg>` Dây Nối (`0 MP` canvas)**; phần Phân tích Lịch sử & Nhắc nhở gắn vào **Tab `[🧭 Gia sư]`** bên trong cột phải sẵn có qua `discussionOutlet` ([LearningDocument.tsx](../../src/client/src/features/document/LearningDocument.tsx)).
5. **Nhường quyền tức thì trong lớp 1–1:** Ngay khi Giáo viên hiện diện trong phòng (`!selfStudy`), toàn bộ Popover tự học và thông báo nhắc nhở của Tutor tự động thu gọn trong `< 100 ms`; chỉ giữ lại lớp huy hiệu **Bản đồ Nhiệt Bàn Giáo Viên (`Teacher Ghost Heatmap`)** hiển thị riêng trên màn hình của Giáo viên.

---

## 2. Mô hình Dữ liệu Vùng Tương tác Dựng Sẵn (`TutorControl`)

### 2.1. Quy trình Biên soạn Không gian Offline (`Offline Spatial Compiler`)

```mermaid
flowchart LR
  subgraph Offline["1. OFFLINE AUDITOR (Chuẩn bị trước 100%)"]
    IMG["Ảnh trang gốc (VD: 1720×2200)\n+ OCR tham chiếu local + layout.json"] --> CLEAN["Làm sạch nhiễu in ấn:\n• Gọt số mũ chú thích (signal² → signal)\n• Tách từ dính gạch ngang (things—such)\n• Cắt dải dòng quanh ảnh & cột đôi"]
    CLEAN --> CRITIC["Critic Gate P9 (Hình học tĩnh):\n• Area(A ∩ B) = 0 cùng lớp kind\n• Kiểm tra biên [0,1]^4 ở Fit/200%"]
    CRITIC --> PUB["Gói Tọa độ Công khai (< 24 KB/trang)\nv<ver>.spatial/<pageId>.json\n(Chỉ chứa hình học & nhãn truy cập)"]
    CRITIC --> PRIV["Gói Sư phạm Bảo mật (< 256 KiB/gói)\n<Content__RubricRoot>/*.pedagogy.json\n(Kịch bản 3 nấc + L1 + Ghi chú AI)"]
  end

  subgraph Web["2. RUNTIME WEB WORKBENCH (0% OCR)"]
    PUB --> DOM["PedagogyHitLayer (placement([0,1]^4))\n+ Bảng băm Map<controlId, TutorControl>"]
    DOM -->|"Click / Phím Enter"| HIT["Nhận controlId trong O(1)"]
    HIT -->|"Tất định (90%+)"| POP["Vẽ dây nối <svg> tới linkedRegions\n+ Mở Popover neo cạnh vùng bấm"]
    HIT -->|"Đầu vào mới / Sinh câu mới"| API["POST (pageId, controlId, studentInput)\n→ AI-1 / AI-2 có kiểm soát trên Server"]
  end
```

### 2.2. Giải quyết Triệt để Bẫy "Hộp Chữ Nhật Đơn" bằng Đa Dải Dòng (`regions: Rect[]`)

Trên sách in 2 cột (*Reading Explorer*, *KET*, *PET*) hoặc đoạn văn lượn quanh ảnh minh họa (ví dụ đoạn `[D]` trang 9 *The Incredible Dolphin*), một câu hoặc cụm từ vắt qua nhiều dòng **tuyệt đối không được biểu diễn bằng 1 `Rect` bao ngoài duy nhất** (vì hộp bao sẽ đè lên cuối câu trước ở dòng đầu và đầu câu sau ở dòng cuối).

- Mỗi `TutorControl` lưu mảng **`regions: Rect[]`** gồm các dải chữ nhật bám khít từng dòng của riêng đơn vị đó (`1 Rect` cho từ đơn trên 1 dòng; `2–5 Rect` cho cụm từ/câu vắt dòng hoặc vắt cột).
- Khi học sinh rê chuột vào bất kỳ mảnh `Rect` nào của `controlId`, giao diện tô sáng đồng thời toàn bộ `regions[]` mang cùng `controlId` bằng `mix-blend-mode: multiply`, tạo cảm giác một dải bút dạ quang liền mạch mà vẫn giữ nguyên độ đen sắc nét của chữ in.
- **Định lý Không Chồng Lấn Offline (`Critic Gate P9`):** Với mọi cặp control khác nhau $c_i \neq c_j$ thuộc cùng một lớp công cụ `kind`:
  $$\sum_{r_a \in c_i.\text{regions}} \sum_{r_b \in c_j.\text{regions}} \text{Area}(r_a \cap r_b) = 0$$

### 2.3. Cấu trúc Hợp đồng Công khai trên Trang (`TutorSpatialPage`)

Schema chính thức đặt tại [tutor-spatial-page.schema.json](../../contracts/schemas/tutor-spatial-page.schema.json):

| Trường | Kiểu | Ý nghĩa kỹ thuật & sư phạm |
|---|---|---|
| `controlId` | `string` | Định danh ổn định theo trang (VD: `"p009-w-assist"`, `"p009-s-d03"`, `"p010-q05"`). |
| `kind` | `"word" \| "sentence" \| "coach" \| "hotspot"` | Lớp công cụ kích hoạt control này trên thanh `TutorLens`. |
| `label` | `string` | Nhãn ngắn cho `aria-label` và chú giải con trỏ (VD: `"Từ vựng: assist"`, `"Câu D3"`). |
| `regions` | `Rect[]` | Mảng các hộp chuẩn hóa `{ x, y, width, height } ∈ [0, 1]^4` rời nhau theo dòng. |
| `parentSentenceId` | `string?` | Cho phép leo thang 1 chạm từ thẻ **Từ** sang giải phẫu **Cả câu chứa từ đó**. |
| `relatedFieldIds` | `string[]?` | Liên kết với `fieldId` của `page-metadata.json` để kích hoạt **Khiên 5 Vùng Chống Lộ Đáp Án** và **Bản đồ Nhiệt Giáo viên**. |
| `protectionZone` | `"PASSAGE" \| "QUESTION_STEM" \| "CHOICE_OPTION" \| "WORD_BANK" \| "ILLUSTRATION"` | Xác định vùng bảo vệ trước khi bài tập liên quan được bấm `Kiểm tra`. |
| `audioClip` | `{ trackId, startSec, endSec }?` | Mốc phát âm thanh cắt đoạn chính xác (tốc độ `1.0x` / `0.85x`). |
| `linkedRegions` | `LinkedRegion[]?` | Các tọa độ `[0, 1]^4` để Tutor vẽ dây nối `<svg>` (`role: "clue" \| "antecedent" \| "footnote" \| "heading" \| "chart-slot" \| "cross-page-evidence"`, hỗ trợ `pageId` xuyên trang). |

**Ngân sách mật độ trên mỗi trang (`Curated Density Budget`):**
- `word`: `10–20` từ/cụm từ trọng tâm có kịch bản đầy đủ + các từ nội dung phụ đã gán sẵn `parentSentenceId` (tổng tệp không gian `< 24 KB/trang`, không tạo rác DOM).
- `sentence`: `12–24` câu đã tách dải dòng sạch sẽ; trong đó `4–6` câu phức bản lề có kịch bản giải phẫu 3 bước dựng sẵn, các câu còn lại có sẵn lát cắt mệnh đề và hỗ trợ `AI-1` theo `controlId`.
- `coach` & `hotspot`: Gắn tại tiêu đề bài tập, từng câu hỏi, nhánh sơ đồ tư duy (*Graphic Organizer*), hoặc `6–12` điểm chạm trên tranh minh họa (*Starters / Movers / Flyers*).

---

## 3. Phân tầng `z-index`, Bắt Điểm Chạm & Thanh Công cụ `TutorLens`

### 3.1. Bảng Phân tầng `z-index` Bất biến trong `.sheet` (`PageWorkbench.tsx`)

Để khắc phục triệt để lỗi `.inputFrame` / `label.option` để `z-index: auto` bị vùng Tutor đè mất click hoặc `tool !== "select"` khóa `data-editable`, trật tự chồng lớp trong `.sheet` được khóa cứng như sau:

| Tầng `z-index` | Thành phần DOM trên `.sheet` | Quy tắc `pointer-events` | Bảo chứng tương tác |
|---|---|---|---|
| **`z-index: 6`** | `TutorAnchoredPopover` (Thẻ Gia sư đang mở) | `auto` | Luôn nổi trên cùng, tự kẹp trong khung nhìn (`viewport-clamped`). |
| **`z-index: 5`** | `.audioButton` (Nút Play MP3 gắn ký hiệu tai nghe) | `auto` | Thắng mọi `sentence` / `coach` ở đầu đoạn văn. |
| **`z-index: 4`** | `.cursor` (Con trỏ đồng bộ Giáo viên) & `TutorSvgTetherLayer` | `none` | Lớp `<svg>` vẽ mũi tên/cung nối hoàn toàn trong suốt với chuột (`0 MP` raster). |
| **`z-index: 3`** | **`.inputFrame`, `label.option` (`AnswerField`)**, `.exerciseCheck`, `.answerGrade`, `.annotation` | `auto` khi `tool === "select"` | **Ô nhập từ và nút khoanh tròn `A/B/C/D` luôn thắng tuyệt đối lớp điểm chạm Tutor bên dưới.** |
| **`z-index: 2`** *(khi `tool !== "select"`)* | `.vectors` (`VectorLayer`: bút vẽ, dạ quang, tẩy) | `auto` | Khi học sinh dùng bút vẽ vào `.ink` hoặc gạch chân bài đọc, toàn bộ `PedagogyHitLayer` tự chuyển về `pointer-events: none` để nét vẽ không đứt quãng. |
| **`z-index: 2`** *(khi `tool === "select"` & `selfStudy`)* | `PedagogyHitLayer` (chỉ bật các `TutorControl` khớp `tutorLens`) | Theo `tutorLens` (Mục 3.2) | Tương tác tức thì `O(1)`, không bao giờ tranh chấp giữa *Từ* và *Câu*. |

### 3.2. Hành vi của Thanh `TutorLens` & Đệm Chuột Cắt Trung Trực (`Voronoi Hit Padding`)

Thanh công cụ hiển thị cụm chuyển đổi nhẹ dành riêng cho chế độ tự học:
- **`👁️ Làm bài` (`tutorLens = "off"` — Mặc định):**
  - Mặt trang sách sạch 99% như sách in.
  - Chỉ các từ vựng mục tiêu (`isTargetVocab`) có gạch chân chấm mảnh tinh tế dưới chân chữ (bấm trực tiếp mở thẻ Từ, bên trong có nút **`[📖 Giải phẫu cả câu này]`** nối sang `parentSentenceId`).
  - Các `TutorControl` ẩn khỏi luồng phím `Tab` (`tabIndex = -1`) để học sinh bấm `Tab` nhảy mượt giữa Câu 1 $\to$ Câu 2 $\to$ Câu 3.
- **`🔍 Giải thích từ` (`tutorLens = "word"`):** Chỉ các control `kind === "word"` bật `pointer-events: auto`, `tabIndex = 0` và hiện viền gợi ý mờ (`mix-blend-mode: multiply`).
- **`📐 Giải thích câu` (`tutorLens = "sentence"`):** Chỉ các control `kind === "sentence"` bật nhận chuột; rê chuột tới đâu cả mảng `regions[]` của câu đó sáng màu xanh ngọc nhạt trước khi bấm (*WYSIWYG Hover Preview*).
- **`🧭 Dẫn bài & Sơ đồ` (`tutorLens = "coach"`):** Bật các điểm dẫn dắt từng bước trên câu hỏi, bảng phân loại, sơ đồ tư duy và điểm chạm tranh (`hotspot`).

**Toán học Đệm Bắt Chuột trên Màn hình Nhỏ (`Voronoi-Clamped Hit Padding`):**
Trên màn hình `1366×768` ở chế độ *Vừa trang*, dòng chữ chỉ cao `~9.5–11 CSS px`. Vùng bắt chuột của mỗi dải `r ∈ control.regions` được nới động thêm $\pm 4\text{ CSS px}$ theo trục dọc và $\pm 3\text{ CSS px}$ theo trục ngang, nhưng bị **cắt chặn cứng tại đường trung trực (`midpoint`) với dải dòng liền kề trên/dưới và biên ngoài của mọi `AnswerField`**:
$$y_{\text{hit}}^{\text{top}}(r) = \max\!\left(r.y - \delta_y,\; \frac{r.y + r_{\text{prev}}.y_{\text{bottom}}}{2}\right), \qquad y_{\text{hit}}^{\text{bottom}}(r) = \min\!\left(r.y_{\text{bottom}} + \delta_y,\; \frac{r.y_{\text{bottom}} + r_{\text{next}}.y}{2}\right)$$
Nhờ đó chiều cao bắt chuột hiệu dụng đạt `~17–18 CSS px` mà xác suất bấm trượt sang dòng kế bên bằng `0%`.

---

## 4. Kịch bản Sư phạm Tất định theo Công cụ & Khiên 5 Vùng Chống Lộ Đáp Án

### 4.1. Luồng dẫn dắt của 3 Công cụ Con trỏ

1. **Công cụ `🔍 Giải thích từ`:**
   - **Nấc 1 (Tự suy luận qua manh mối):** Lớp `<svg>` vẽ dây cung màu vàng nối từ hộp từ đang chọn tới `linkedRegions[role="clue" | "footnote"]`; hiện câu hỏi gợi mở ngắn ($\le \text{maxHintWordsVi}$ theo dải tuổi).
   - **Nấc 2 (Chốt nghĩa & Chặn bẫy L1):** Áp dụng luật *Negative-Before-Positive* (chặn nghĩa tiếng Việt dễ dịch sai trước, chốt nghĩa chuẩn ngữ cảnh sau) + nút `🔊` phát âm + hình ảnh ghi nhớ.
   - **Nấc 3 (Mở rộng & Leo thang):** Họ từ (`wordFamilyNote`), nút `[📖 Giải phẫu cả câu này]`, hoặc gọi `AI-1` (chấm câu đặt thử của học sinh) / `AI-2` (sinh 1 câu ví dụ song song mới).
2. **Công cụ `📐 Giải thích câu`:**
   - **Bước 1 (Tách cụm nhịp đọc `/` & Trụ câu):** Hiển thị câu đã tách nhịp bằng dấu `/` (`[When there are fish near a boat,] / [dolphins signal to the fishermen] / [to put their nets in the water.]`) và hỏi học sinh xác định trục chính `Ai làm gì?` (`S–V`).
   - **Bước 2 (Nối đại từ & Bản lề ngữ pháp):** Vẽ cung `<svg>` nét đứt nối đại từ quy chiếu (`They`, `it`, `which`, `such`) ngược về `linkedRegions[role="antecedent"]` ở câu trước; giải thích cấu trúc bản lề đúng bậc thuật ngữ `allowedMetalanguageTier` của bộ sách.
   - **Bước 3 (Tổng hợp ý sát mạch đoạn):** Chốt ý câu trong quan hệ với câu chủ đề của đoạn; mở ô hỏi thêm `AI-1` nếu học sinh tự gõ bản dịch thử để kiểm tra độ sát nghĩa.
3. **Công cụ `🧭 Dẫn dắt bài & Sơ đồ`:**
   - Hỗ trợ đầy đủ **12 `taskArchetype`** xuyên 9 bộ sách (xem chi tiết tại [multi-book-auditor-and-reviewer-architecture.md](multi-book-auditor-and-reviewer-architecture.md)):
     - **Bước 1 (Soi đề & Điều kiện bẫy):** Tô sáng từ khóa điều kiện trên câu hỏi (`NOT`, `probably`, `main purpose`, `must / unless`, giới hạn `ONE WORD`, hoặc 3 tiêu chí `C1 ∧ C2 ∧ C3` ở bài nối người *PET*).
     - **Bước 2 (Khoanh vùng chứng cứ — Không chỉ tận chữ đáp án):** Mở **Cửa sổ Đối chiếu Xuyên Trang (`Cross-Page Evidence Peek`)** hoặc tô vùng đoạn văn / nhánh sơ đồ / vùng tranh chứa thông tin.
     - **Bước 3 (Bắc cầu Paraphrase / Loại suy sau lần thử đầu):** Chỉ rõ cặp diễn đạt tương đương (`inQuestion ↔ inPassage`) hoặc quy tắc vị trí từ loại hai bên ô trống `___`.

### 4.2. Ma trận Khiên 5 Vùng Chống Lộ Đáp Án (`5-Zone Anti-Spoiler Shield`)

Mọi yêu cầu mở `TutorControl` đều kiểm tra trạng thái chấm của `relatedFieldIds` (`isSubmitted = gradeByField.has(fieldId)`):

| Vùng bảo vệ (`protectionZone`) | Trạng thái `Chưa bấm Kiểm tra` (`!isSubmitted`) | Trạng thái `Đã bấm Kiểm tra` (`isSubmitted`) |
|---|---|---|
| **Zone 1 · `CHOICE_OPTION`** *(Phương án A/B/C/D)* | **Khóa giải thích nghĩa phương án.** Mời học sinh dùng nút `⊘` gạch loại phương án nhiễu và tự chọn trước. | Mở trọn vẹn giải phẫu bẫy (`trapType` + lý do đúng/sai từng phương án). |
| **Zone 2 · `WORD_BANK`** *(Hộp từ cho sẵn)* | **Chỉ mở từ loại cơ bản & phát âm** (nếu bài kiểm tra nghĩa); **ẩn hoàn toàn biến thể hậu tố** nếu là bài *Word Forms* (`assist → assistance`). | Mở đầy đủ nghĩa, họ từ, cụm từ cố định (`give assistance to`). |
| **Zone 3 · `QUESTION_STEM`** *(Thân câu hỏi / Câu có ô trống)* | **Cấm dịch nguyên câu chứa ô trống.** Tự chuyển sang **Prompt/Slot Coach**: soi từ khóa đề bài hoặc từ đứng sát trước/sau `___`. | Dịch chuẩn, phân tích cấu trúc và cho làm 1 câu tương tự (`AI-2`). |
| **Zone 4 · `PASSAGE` trùng `evidenceQuoteExact` chưa nộp** | **Chặn dịch thẳng cả câu sang tiếng Việt & ẩn `wordFamilyNote` trùng đáp án.** Chỉ chạy Bước 1 tách trục `S–V–O` để học sinh tự đọc hiểu rút ra đáp án. | Mở khóa hoàn toàn cả 3 bước giải thích câu và dây nối đối chiếu. |
| **Zone 5 · `PASSAGE` thông thường / `ILLUSTRATION` nền** | Mở bình thường theo bậc `Gear 1 / Gear 2 / Gear 3` của động cơ SAP. | Mở bình thường. |

---

## 5. Phân tích Lịch sử Làm bài & Chẩn đoán 4 Trạng thái (Tab `[🧭 Gia sư]`)

Bảng lịch sử tổng hợp trạng thái bền vững từ MariaDB kết hợp hàng đợi chưa đồng bộ `state.drafts` (tránh báo thiếu nhầm khi rớt mạng tạm thời), phân thành **4 nhóm hành động rõ ràng**:

1. **🟢 Đã vững độc lập (`Independent Mastery`):** Các câu/bài đạt `correct_first_try` mà không cần mở gợi ý bậc sâu $\to$ Ghi nhận ngắn gọn theo kỹ năng đã làm chủ.
2. **⚪ Bài còn thiếu — Phân tách chính xác 3 trường hợp:**
   - **Đã điền nháp nhưng quên bấm `Kiểm tra`** (`draft != "" && !checked`) $\to$ Hiện nút nhắc vàng **`[✓ Chấm ngay Phần B (đã điền 3/3)]`**.
   - **Câu chấm máy còn bỏ trống thật sự** (`draft == ""`) $\to$ Hiện nút **`[↗ Nhảy tới Câu 4 · Trang 10]`**.
   - **Câu tự luận / vẽ `.ink` / nói chờ Giáo viên (`requiresTeacher`)** $\to$ Hiển thị nhãn trung tính *"Đã lưu — chờ Thầy/Cô nhận xét trong lớp"*, **tuyệt đối không tính vào bài thiếu hay bài sai**.
3. **🔴 Điểm yếu cần cải thiện — Gom theo "Gốc rễ Bẫy Tư duy" (`Trap/Skill Root-Cause Clustering`):**
   - Gom toàn bộ lỗi sai xuyên các trang/Unit theo mã chẩn đoán (`NEGATIVE_STEM_TRUE_DETAIL`, `TOO_BROAD_OR_NARROW`, `WRONG_PARAGRAPH_MIX`, `POS_SUFFIX_CONFUSION`, `L1_PREPOSITION_DROP`...).
   - Chỉ rõ quy luật sai (VD: *"Em nắm từ vựng tốt nhưng sai 3/4 câu có từ phủ định `NOT` hoặc câu Suy luận `Inference`"*) kèm nút 1 chạm: **`[↗ Mở lại Câu 2 Trang 10 để gỡ]`** hoặc **`[🌱 Luyện 1 câu ngắn gỡ riêng bẫy Inference]`** (`AI-2`).
4. **🟡 Đúng nhờ gợi ý & Từ vựng đến hạn ôn (`Scaffolded Success & FSRS Due`):**
   - Các mục chỉ đúng sau khi mở Nấc 2–3 hoặc từ vựng đến chu kỳ rơi rụng FSRS $\to$ Gom vào thẻ **`[⚡ Ôn nhanh 30–60 giây]`** cuối buổi.

> **Giới hạn chống quá tải:** Mỗi thời điểm chỉ hiển thị tối đa **3 Thẻ Hành động Ưu tiên Nhất (`Top-3 Next Best Actions`)**, phần chi tiết còn lại thu gọn trong danh sách mở rộng.

---

## 6. Bộ Cảm biến Chú tâm & Thái độ Học tập (`Behavioral Sentinel`, `0 AI`)

Sử dụng phương trình ngưỡng thời gian theo **Dải tuổi $b$** và **Kiểu tác vụ $\kappa_{\text{task}}$**:
$$\Delta t_{\text{sentinel}}(b, q) = \text{clamp}\Bigl(\tau_{\text{base}}(\kappa_{\text{task}}) \cdot \alpha_b + \beta_b \cdot N_{\text{stim}}(q),\; \Delta t_{\text{floor}}(\kappa_{\text{task}}),\; \Delta t_{\text{ceil}}(\kappa_{\text{task}})\Bigr)$$

Bộ cảm biến tách biệt rạch ròi **5 kịch bản hành vi** để không bao giờ trách nhầm học sinh giỏi hoặc làm nản lòng học sinh đang cố gắng:

| Kịch bản hành vi | Điều kiện kích hoạt tất định | Can thiệp trên UI (Đúng điểm chuyển tiếp, không cắt ngang khi đang gõ) |
|---|---|---|
| **1. Quên câu trống khi bấm `Kiểm tra`** | Bấm `Kiểm tra` khi bài có $\ge 1$ trường chấm tự động đang rỗng. | Thanh nhắc nhỏ ngay cạnh nút `Kiểm tra`: *"Còn Câu 4 chưa chọn đáp án. Em điền nốt nhé?"* (`[↗ Tới Câu 4]` · `[Vẫn chấm]`). |
| **2. Dò mìn nút `Kiểm tra` (`Check-Spam`) / Khoanh bừa không đọc** | Bấm lại `Kiểm tra` sau `< 8s` kể từ lần sai trước mà chưa mở vùng đọc, HOẶC tổng thời gian làm $< \sum_q \Delta t_{\text{sentinel}}(b, q)$ đi kèm tỷ lệ sai $\ge 60\%$. | **Khóa dịu nút `Kiểm tra` `6–8 giây`**, mời học sinh mở thẳng đoạn dẫn chứng của câu sai đầu tiên (`[🧭 Soi đoạn dẫn chứng Câu 2]`). |
| **3. Làm nhanh nhưng ĐÚNG cao (*Làm sẵn ra sách giấy*)** | Thời gian nhập $< \Delta t_{\text{sentinel}}$ NHƯNG điểm lần đầu **$\ge 70\%$**. | **Không cảnh báo!** Khen ngợi làm bài chắc chắn. |
| **4. Cố gắng thật sự nhưng bài khó (*Earnest Struggle*)** | Thời gian suy nghĩ trung bình $\ge 6\text{ s/câu}$, có tra từ/câu nhưng vẫn sai $\ge 50\%$. | **Tuyệt đối không nhắc "thiếu chú tâm"!** Động viên nhẹ nhàng, tự mở Bước 1 dẫn dắt cho câu dễ gỡ nhất và hạ ngưỡng mệt mỏi $F(t)$. |
| **5. Chuyển trang bỏ quên cả cụm bài** | Lật qua $\ge 2$ trang bài tập liên tiếp có `0` tương tác trong chế độ tự học. | Hiện 1 chip nhỏ góc trên thanh trang (tự ẩn sau 6s, tối đa 1 lần/10 phút): *"Trang 10 còn Bài A chưa làm — bấm để quay lại khi sẵn sàng nhé."* |

---

## 7. Sáu Công cụ Mở rộng Đa Bộ Sách (Tuân thủ Trần Canvas `< 8.0 MP` của `AGENTS.md`)

1. **Cửa sổ Đối chiếu Xuyên Trang (`Cross-Page Evidence Peek` + Nút `[↩ Quay lại Câu X]`):**
   - Khi `linkedRegions` trỏ sang trang khác (VD: Câu hỏi ở `p010` trỏ về Đoạn `[D]` ở `p009`), thẻ gợi ý hiển thị ngay lát cắt ảnh đoạn văn từ trang nguồn qua `createImageBitmap` (`< 0.17 MP`) kèm đoạn chữ trích dẫn; nếu học sinh bấm nhảy hẳn sang `p009`, góc dưới luôn neo nút **`[↩ Quay lại Câu 5 · Trang 10]`**.
2. **Gạch loại phương án nhiễu (`Distractor Strikethrough` — Chuột phải hoặc nút `⊘`):**
   - Gạch ngang làm mờ các lựa chọn `A/B/C/D` học sinh đã tự loại trừ (lưu cục bộ theo phiên làm bài, không ảnh hưởng đáp án chính thức).
3. **Chạm Nghe Chuẩn & Gương Nhại Giọng Nội Bộ 5 Giây (`🔊` + `Local RAM Shadowing`):**
   - Phát đoạn cắt `audioClip` ở `1.0x` / `0.85x`; cho phép thu âm `5s` bằng `MediaRecorder` trong `Blob` bộ nhớ trình duyệt (`0` byte tải lên máy chủ, giải phóng URL ngay khi đóng thẻ) để học sinh nghe đối chiếu phát âm của chính mình.
4. **Thanh Kiểm diện Viết Tại Chỗ (`24px In-Place Writing HUD` cho Flyers / KET / PET):**
   - Gắn dưới ô `multiline`: đếm số từ trực tiếp đối chiếu ngưỡng đề bài (`20+` từ *Flyers*, `25+ / 35+` từ *KET*, `~100` từ *PET*) và danh sách kiểm diện đủ các ý bắt buộc (`contentPoints[]`) trước khi nhờ `AI-1` rà lỗi L1.
5. **Đèn Chiếu Đọc Lướt (`20s Skim Spotlight` cho RE1–4) & Kính Lúp Vùng Tranh (`Picture Spyglass` cho Starters/Movers/Flyers):**
   - *RE1–4:* Che mờ nhẹ phần thân đoạn trong 20 giây, chỉ giữ sáng tiêu đề, tiêu đề phụ, chú thích ảnh và `regions` câu đầu mỗi đoạn để luyện phản xạ *Skimming*.
   - *YLE:* Bấm vào các `hotspot` trên tranh lớn để nghe từ, xem câu hỏi phân biệt màu sắc/hành động/giới từ vị trí hoàn toàn tất định (`0%` AI cho trẻ 6–11 tuổi).
6. **Nút `[🙋 Ghim hỏi Thầy/Cô]` $\leftrightarrow$ Bản đồ Nhiệt Bàn Giáo Viên (`Teacher Ghost Heatmap`):**
   - Học sinh tự học có thể ghim bất kỳ `controlId` / `fieldId` nào còn thắc mắc kèm 1 dòng ghi chú ngắn.
   - Khi vào lớp 1–1, màn hình của riêng Giáo viên hiển thị các huy hiệu nhỏ ngay tại tọa độ đó trên trang sách (`🔥 Sai 3 lần`, `⚡ Khoanh vội`, `🙋 Em muốn hỏi`), giúp Giáo viên nắm trọn điểm nghẽn của học sinh chỉ sau 10 giây nhìn lướt trang sách.
