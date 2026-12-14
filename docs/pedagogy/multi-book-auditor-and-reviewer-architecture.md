# Kiến trúc Tổng quát Hệ thống Auditor Đa Bộ Sách & Hội đồng Reviewer Độc lập Đa Góc nhìn (`Multi-Book Auditor & Independent AI Review Architecture`)

**Trạng thái:** Đặc tả kiến trúc chính thức (`v1.0`) — Phủ toàn bộ danh mục **9 đầu sách mục tiêu**
**Danh mục sách hỗ trợ:** *National Geographic Reading Explorer (4 cấp)* · *Cambridge Pre-A1 Starters* · *A1 Movers* · *A2 Flyers* · *A2 Key (KET)* · *B1 Preliminary (PET)*
**Tài liệu liên kết:** [scripted-adaptive-pedagogy.md](scripted-adaptive-pedagogy.md) · [tutor-ui-interaction-spec.md](tutor-ui-interaction-spec.md) · [book-authoring-rules.md](../authoring/book-authoring-rules.md) · [book-package-workflow.md](../authoring/book-package-workflow.md) · [adaptive-pedagogy-integration-plan.md](adaptive-pedagogy-integration-plan.md)

---

## 1. Tầm nhìn & Nguyên lý Thiết kế Cốt lõi

Trong kiến trúc **Scripted Adaptive Pedagogy (`Auditor → Tutor → AI`)**, chất lượng học tập của học sinh phụ thuộc quyết định vào chất lượng gói kịch bản do **Offline Auditor** biên soạn từ trước. Để mở rộng từ *Reading Explorer 1* sang trọn bộ **9 đầu sách** (trải dài từ trẻ 6 tuổi mới ghép vần ở *Starters* đến học sinh THPT phân tích lập luận học thuật ở *Reading Explorer 3–4*), hệ thống tuân thủ **4 nguyên lý bất biến**:

1. **Một Khung Schema Phân mảnh Hợp nhất — Đa Nguyên mẫu Tác vụ (`12 Universal Task Archetypes`):** Giữ bất biến `page-metadata.schema.json` (`v1`) cho mặt hiển thị công khai và mở rộng phần sư phạm bảo mật trong `<Content__RubricRoot>/<lessonId>/v<ver>.pedagogy/` theo từng Unit (`<= 128 KiB/tệp`, nằm gọn dưới trần đọc `256 KiB` của máy chủ).
2. **Tham số hóa Bậc Phát triển Nhận thức (`6 AudienceProfileBands`):** Độ dài lời gợi ý, cấp độ thuật ngữ ngữ pháp tiếng Việt được phép dùng, tốc độ tích lũy mệt mỏi $F(t)$, ngưỡng phát hiện khoanh vội $\Delta t_{\text{sentinel}}$, chu kỳ ôn FSRS và quyền bật AI đều được điều khiển tự động theo dải tuổi của bộ sách.
3. **Tách đôi Cấu trúc Chống Lộ Đáp án từ Gốc (`Default-Deny Structural Split`):** Mọi mục bài tập tách cứng thành nhánh `publicGuide` (được phép truyền cho trình duyệt/Reviewer mù đáp án trước khi chấm) và `privateReveal` (chỉ mở trên máy chủ sau khi đã lưu kết quả `Kiểm tra`).
4. **Không Tự Chấm Bài Mình Soạn (`Zero Self-Grading`):** Tác tử `Auditor` biên soạn gói kịch bản **tuyệt đối không được quyền tự nghiệm thu**. Mỗi gói bắt buộc đi qua **Cổng Toán học Tất định (`Critic Gate P1..P10`)** rồi mới vào **Hội đồng 4 Reviewer AI Độc lập (`Clean-Room Skills`)** đứng ở 4 góc nhìn đối lập (*Học sinh mù đáp án*, *Giáo viên Việt Nam thực chiến*, *Chuyên gia khảo thí*, *Điều phối viên Tutor Runtime*).

---

## 2. Phân hoạch 6 Dải Nhận thức & Tâm trắc học (`AudienceProfileBand`)

9 đầu sách được ánh xạ vào **6 dải nhận thức** dựa trên dung lượng bộ nhớ làm việc $C_{\text{WM}}$, tốc độ đọc tiếng Việt L1, mức nhận thức siêu ngôn ngữ và chính sách an toàn độ tuổi (`ADR-021`):

| Mã `AudienceProfileBand` | Đầu sách áp dụng (9 quyển) | Độ tuổi & CEFR | Cấp thuật ngữ cho phép (`allowedMetalanguageTier`) | Chính sách AI Runtime |
|---|---|---|---|---|
| **`YL_STARTERS_6_8`** | *Cambridge Pre-A1 Starters* | 6–8t · `Pre-A1` | **`T0_SENSORY_CONCRETE`** — Chỉ trỏ màu sắc, số lượng, vị trí trên tranh, âm thanh; **cấm 100%** thuật ngữ ngữ pháp. | `OFF_STRICT` (`0%` AI) |
| **`YL_MOVERS_8_10`** | *Cambridge A1 Movers* | 8–10t · `A1` | **`T1_FUNCTIONAL_LABELS`** — Nhãn đời thường (*"từ chỉ hành động"*, *"chuyện đã qua thêm -ed"*); cấm thuật ngữ hàn lâm. | `OFF_STRICT` (`0%` AI) |
| **`YL_FLYERS_9_12`** | *Cambridge A2 Flyers* | 9–12t · `A2` | **`T2_BASIC_POS_TENSE`** — 6 khái niệm cơ bản (*danh từ, động từ, tính từ, giới từ, số ít/nhiều, thì hiện tại/quá khứ*). | `OFF_STRICT` *(Viết chuyển GV 1–1)* |
| **`TEEN_KET_RE1`** | *Cambridge KET* · *Reading Explorer Foundations / 1* | 11–15t · `A2→B1` | **`T3_CLAUSE_COLLOCATION`** — Chủ ngữ, tân ngữ, họ từ (*word family*), cụm cố định (*collocation*), từ khóa phủ định. | `ADULT_CONFIG_GUARDED` |
| **`TEEN_PET_RE2`** | *Cambridge PET* · *Reading Explorer 2* | 13–16t · `B1→B1+` | **`T4_DISCOURSE_COHESION`** — Mệnh đề quan hệ, mạch liên kết trước–sau ô trống, đại từ quy chiếu chéo câu, thái độ người viết. | `ADULT_CONFIG_GUARDED` |
| **`ACADEMIC_RE3_4`** | *Reading Explorer 3 & 4* *(hoặc cấp 3–4 chuỗi 4 cuốn)* | 15–18+ · `B1+→C1` | **`T5_RHETORICAL_EPISTEMIC`** — *Fact vs Theory/Speculation*, động từ rào đón (*hedging: `claim, suggest, appear`*), chức năng tu từ. | `ADULT_CONFIG_GUARDED` |

### Bảng Tham số Định lượng Điều khiển Engine & Critic Gate theo Dải

| Tham số | `YL_STARTERS_6_8` | `YL_MOVERS_8_10` | `YL_FLYERS_9_12` | `TEEN_KET_RE1` | `TEEN_PET_RE2` | `ACADEMIC_RE3_4` |
|---|---|---|---|---|---|---|
| **`maxHintWordsVi`** *(tối đa mỗi bước gợi ý)* | **16** | **22** | **30** | **40** | **48** | **55** |
| **`maxOptionWordsVi`** *(nhãn nút chọn nhanh)* | **4** | **5** | **6** | **7** | **8** | **10** |
| **Ma sát $F(t)$: $(\tau,\; \theta_{\text{overload}},\; \Delta f_{\text{G1}})$** | $(30\text{s}, 1.00, 0.35)$ | $(35\text{s}, 1.15, 0.32)$ | $(40\text{s}, 1.25, 0.30)$ | $(45\text{s}, 1.35, 0.28)$ | $(50\text{s}, 1.50, 0.24)$ | $(60\text{s}, 1.65, 0.20)$ |
| **Trần ôn cuối buổi (`Golden Cap`)** | `45s` · `2 mục` *(chạm tranh/nghe)* | `60s` · `2 mục` *(ghép thẻ/1 từ)* | `75s` · `3 mục` *(khung câu + drill)* | `90s` · `3 mục` *(1 câu viết + 2 drill)* | `90s` · `3 mục` *(1 câu viết + 2 drill)* | `90s` · `3 mục` *(paraphrase + 2 drill)* |
| **Chu kỳ cơ sở FSRS $B=(B_0,B_1,B_2,B_3)$** | $(1, 2, 4, 10)\text{d}$ | $(1, 2, 5, 12)\text{d}$ | $(1, 3, 6, 15)\text{d}$ | $(1, 3, 7, 21)\text{d}$ | $(1, 3, 8, 24)\text{d}$ | $(1, 4, 10, 28)\text{d}$ |
| **Hệ số giãn $\gamma_b$ & Trần $I_{\max}^{(b)}$** | $1.35$ · $30\text{d}$ | $1.40$ · $45\text{d}$ | $1.50$ · $60\text{d}$ | $1.60$ · $90\text{d}$ | $1.70$ · $120\text{d}$ | $1.80$ · $150\text{d}$ |
| **Hệ số tốc độ đọc $\alpha_b$ (`Sentinel`)** | $1.20$ | $1.12$ | $1.05$ | $1.00$ | $0.95$ | $0.90$ |

---

## 3. Mười Hai Nguyên mẫu Tác vụ Chuẩn hóa (`12 Universal Task Archetypes`)

Toàn bộ dạng bài tập của cả 9 cuốn sách được biểu diễn thống nhất bằng `discriminated union` trên trường `taskArchetype` trong [pedagogy-unit-pack.schema.json](../../contracts/schemas/pedagogy-unit-pack.schema.json):

| # | Mã `taskArchetype` | Sách xuất hiện | Cấu trúc Sư phạm Đặc thù trong Schema |
|---|---|---|---|
| **1** | `VISUAL_HOTSPOT_MATCH` | *Starters, Movers, Flyers* (Nối tên–tranh, tô màu, tick ✔/✘) | `imageHotspots[]` (`Rect[]`), `distinguishingVisualCueVi` (tách 2 nhân vật giống nhau trong tranh), `audioClip`. |
| **2** | `PHONICS_SPELLING_SCRAMBLE` | *Starters* R&W P3 (xếp chữ cái); *YLE/KET* nghe đánh vần | `phonicsChunks[]` (`["b", "oa", "t"]`), `spellingTrapNoteVi` (chữ câm, gấp đôi phụ âm, cặp chữ dễ nghe nhầm `E/I`, `G/J`). |
| **3** | `PICTURE_SCENE_VERIFICATION` | *Starters/Movers* (`Yes/No` câu–tranh, điền 1–2 từ, *Odd-One-Out*) | `targetHotspotId` + `verifyDimension` (`"color" \| "count" \| "preposition" \| "action"`). |
| **4** | `DIALOGUE_ADJACENCY_COMPLETION` | *Movers* R&W P2; *Flyers* R&W P3 (chèn lời thoại `A–H`) | `priorTurnSignal` (từ hỏi/thì câu trước) **+** `nextTurnEcho` (dấu hiệu dội lại ở câu **ngay sau** chỗ trống!). |
| **5** | `SHORT_FUNCTIONAL_TEXT_GIST` | *KET* Reading P1 & *PET* Reading P1 (biển báo, SMS, email ngắn) | `senderReceiverRole` + `modalConditionality` (`must / mustn't / unless / free if / until`). |
| **6** | `MULTI_CRITERIA_PROFILE_MATCH` | *KET* P2 (7 câu $\to$ 3 bài); ***PET* P2 (5 người $\to$ 8 đoạn `A–H`)** | `criteriaChecklist[]` (`C1 ∧ C2 ∧ C3` bắt buộc thỏa đồng thời) + `partialMatchTraps[]` (đoạn bẫy thỏa 2/3 tiêu chí nhưng trượt tiêu chí thứ 3). |
| **7** | `PASSAGE_MCQ_EVIDENCE` | *KET* P3, *PET* P3 (4 lựa chọn), ***Reading Explorer* 4 cấp** | `skillType` mở rộng (`GIST`, `DETAIL_PARAPHRASE`, `INFERENCE`, `REFERENCE_PRONOUN`, `VOCAB_IN_CONTEXT`, `AUTHOR_ATTITUDE_TONE`, `FACT_VS_THEORY_OPINION`, `RHETORICAL_PURPOSE`) + `paraphraseMapping` + `choiceTraps`. |
| **8** | `COHESIVE_GAPPED_TEXT` | ***PET* Reading P4 (chèn 5/8 câu)** & *RE 3–4* (`Insert Sentence`) | **Bắt buộc hai neo:** `backwardAnchor` (đại từ/từ nối móc câu trước: `this, such, instead, they`) **VÀ** `forwardAnchor` (câu liền sau tiếp nối thế nào). |
| **9** | `BANKED_LEXICAL_CLOZE` | *Movers* P3, *Flyers* P4, *KET* P4, ***PET* P5**, *RE Vocab Practice* | `slotDiscriminator`: `"POS_GRAMMAR"` (khi khác từ loại) **hoặc** `"COLLOCATION_PREPOSITION"` / `"SHADE_OF_MEANING"` (bắt buộc khi cả 4 lựa chọn cùng từ loại!). |
| **10** | `OPEN_GRAMMATICAL_CLOZE` | *Flyers* P6, *KET* P5, ***PET* P6** (điền 1 từ không cho sẵn) | `grammarCategory` (`PREPOSITION`, `AUXILIARY`, `RELATIVE_PRONOUN`, `QUANTIFIER`, `CONJUNCTION`) + `acceptedVariants[]` (`["because", "as", "since"]`) chống chấm sót. |
| **11** | `GRAPHIC_ORGANIZER_SYNTHESIS` | ***Reading Explorer* 4 cấp** (*Concept Map, Venn, Timeline, Certainty Scale*) | `organizerType`, ánh xạ `branchSlot ↔ paragraphId`, `hedgingMarkers[]` (`may, suggest, claim` vs `prove`). |
| **12** | `AUDIO_VIDEO_PIVOT_AND_WRITING` | Listening 5 cấp Cambridge, *RE Video*; Writing *Flyers/KET/PET* | Nghe: `audioClip` + `distractorPivotWord` (mốc người nói đổi ý *"but actually..."*). Viết: `minWords`, `contentPoints[]` (3 ý KET / 4 notes PET), `register`, luật L1. |

---

## 4. Tổ chức Tệp & Bộ JSON Schema Chính thức (`contracts/schemas/`)

Hệ thống phân tách lưu trữ rõ ràng giữa **Cây Nội dung Công khai (`<Content__Root>`)** và **Cây Sư phạm Bảo mật (`<Content__RubricRoot>`)**:

```text
<Content__Root>/<lessonId>/v<ver>/                     # PUBLIC — Phục vụ trực tiếp cho trình duyệt
├── manifest.json                                      # lesson-manifest.schema.json (v1, giữ nguyên)
├── p009.jpg, p009.json, p010.jpg, p010.json ...       # page-metadata.schema.json (v1, giữ nguyên)
└── spatial/
    ├── p009.spatial.json                              # tutor-spatial-page.schema.json (< 24 KB/trang, 0 đáp án)
    └── p010.spatial.json

<Content__RubricRoot>/<lessonId>/                      # PRIVATE SERVER-ONLY — Ngoài web root
├── v<ver>.json                                        # Phiếu chấm đáp án gốc
├── v<ver>.corpus.json, v<ver>.tutor.json              # Fallback tương thích ngược (<= 256 KiB)
└── v<ver>.pedagogy/
    ├── index.json                                     # Bản đồ pageId -> unitId + AudienceProfileBand + đồ thị từ lũy tiến (<= 96 KiB)
    ├── units/
    │   ├── u01a.pedagogy.json                         # pedagogy-unit-pack.schema.json (<= 128 KiB/Unit; chia publicGuide / privateReveal)
    │   └── u01b.pedagogy.json
    └── reviews/
        └── u01a.review.json                           # pedagogy-review-report.schema.json (khóa SHA-256 gói đã duyệt)
```

---

## 5. Hệ thống Đảm bảo Chất lượng Kép: Critic Gate Tất định + Hội đồng Reviewer AI Độc lập

### 5.1. Vì sao Script Kiểm tra Cú pháp Một mình Là Chưa Đủ? (8 Lỗi Sư phạm "Mù Cú Pháp")

Cổng kiểm tra Python (`P1..P10`) bắt được 100% lỗi cấu trúc, tràn độ dài, ReDoS và lộ chuỗi nghĩa nguyên văn, nhưng **không thể tự phát hiện 8 lỗi chất lượng sư phạm tinh vi sau**:
1. **Bịa sai cơ chế làm bài so với mặt trang sách thật** (trang sách in bài *Nối từ đỏ với định nghĩa*, nhưng kịch bản lại hướng dẫn như bài *Điền từ trong hộp*).
2. **Dùng thuật ngữ vượt lứa tuổi trá hình** (giải thích lòng vòng khó hiểu cho học sinh 7 tuổi dù lách được danh sách từ cấm cơ bản).
3. **Gợi ý vị trí ngữ pháp "đúng nhưng vô dụng"** (cả 4 phương án `see / watch / look / view` đều là động từ mà gợi ý chỉ báo *"Cần một ĐỘNG TỪ"* — không loại trừ được đáp án sai nào!).
4. **Thiếu chiều kiểm chứng ở bài Đa tiêu chí & Chèn câu** (*PET Matching* chỉ xét 2/3 điều kiện; *PET Gapped-Text* chỉ nối với câu trước mà đứt gãy với câu sau).
5. **Mù chứng cứ hình ảnh / sơ đồ / bước ngoặt băng nghe** (đáp án nằm trên nhãn hình giải phẫu cá heo/bạch tuộc hoặc câu đổi ý cuối băng nghe nhưng Auditor gán ép vào chữ trong đoạn văn).
6. **Gán sai bản chất bẫy khảo thí (`Trap Taxonomy Mislabeling`)** (nhầm bẫy *Đổi mức độ cực đoan `may → always`* thành `NOT_MENTIONED`).
7. **Lộ đáp án ngữ nghĩa ngầm ngay Bước 1 (`Pragmatic Spoiler Leak`)** (không chép nguyên từ `senseVi` nhưng mớm câu hỏi mà không cần đọc bài cũng đoán trúng đáp án).
8. **Đáp án quá hẹp hoặc Regex L1 bắt nhầm câu đúng (`False-Positive Penalty`)** (thiếu biến thể đúng `because / as / since` ở *Open Cloze*, hoặc regex bắt lỗi giới từ phạt oan cả cụm danh từ đúng `make contact with`).

### 5.2. Kiến trúc 2 Tầng Nghiệm thu & Sơ đồ Cô lập Ngữ cảnh (`Clean-Room Review Pipeline`)

```mermaid
flowchart TD
  AUD["Tác tử Biên soạn\n(.agents/skills/pedagogy-unit-auditor)\nĐọc ảnh trang + OCR + Key → Xuất uXX.pedagogy.json + spatial.json"] --> GATE1

  subgraph Layer1["TẦNG 1 · CỔNG TOÁN HỌC TẤT ĐỊNH (< 1s · 0 LLM)"]
    GATE1["pedagogy-deterministic-gate\n• P1..P8: Khớp nguyên văn, Chống lộ nghĩa, Trần CEFR, Cân bằng vị trí, ReDoS\n• P9: Hình học [0,1]^4 rời nhau Area(A∩B)=0 & khớp FK fieldId\n• P10: Từ cấm Metalanguage theo AudienceProfileBand, maxHintWordsVi, YLE 0% AI, <=128KiB"]
  end

  GATE1 -->|"Lỗi P1..P10"| PATCH1["Trả mã lỗi dòng chính xác cho Auditor sửa ngay"]
  PATCH1 --> AUD
  GATE1 -->|"PASS 100% + Tính SHA-256"| CLEAN["Bộ Điều phối Khởi tạo 4 Subagent Phiên Sạch (Read-Only)\nKHÔNG truyền lịch sử hội thoại của Auditor\n+ Gài 10% Synthetic Trojan Honeypot kiểm tra độ tỉnh táo"]

  subgraph Layer2["TẦNG 2 · HỘI ĐỒNG 4 REVIEWER AI ĐỘC LẬP (.agents/skills/pedagogy-independent-reviewer)"]
    R1["1. Học sinh Đúng Tuổi Mù Đáp Án\n(persona-target-learner.md)\nChỉ nhận publicGuide!\nChạy Phép thử Khử Ngữ cảnh S1 → S2 → S3"]
    R2["2. Giáo viên VN Thực chiến 1–1\n(persona-efl-teacher.md)\nSoi Ảnh Trang Thật + Kịch bản + Phản ví dụ L1"]
    R3["3. Chuyên gia Khảo thí & Nhận thức\n(persona-assessment-scientist.md)\nSoi Answer Key + Bẫy khảo thí + Tải nhận thức"]
    R4["4. Điều phối viên Tutor & Bảo mật\n(persona-tutor-orchestrator.md)\nThử đầu vào nhiễu + tutorNotes + Khiên 5 Vùng"]
  end

  CLEAN --> R1 & R2 & R3 & R4
  R1 & R2 & R3 & R4 --> QUORUM["verify_review_quorum.py\nKiểm tra SHA-256 + Bắt trúng Trojan + Điểm BARS 0–2 trên C1..C7"]
  QUORUM -->|"PASS (Q >= 0.85, 0 Veto)"| SEAL["Đóng dấu uXX.review.json\nSẵn sàng đưa vào bản phát hành"]
  QUORUM -->|"REVISE (r < 2, <=35% mục lỗi)"| FREEZE["Khóa bất biến các mục đã đạt!\nChỉ gửi Scoped JSON-Patch cho mục lỗi về Auditor"]
  FREEZE --> AUD
  QUORUM -->|"REJECT (Sai Key gốc hoặc quá 2 vòng)"| HUMAN["Báo cáo Giáo viên trưởng / Owner quyết định"]
```

### 5.3. Phép thử Khử Ngữ cảnh Mù Đáp Án (`Passage-Ablated Blind Learner Test`: $S_1 \to S_2 \to S_3$)

Để triệt tiêu hoàn toàn **Thiên kiến Biết trước Đáp án (`Hindsight Bias`)**, `Persona 1 (Blind Age-Peer Learner)` bị chặn tuyệt đối nhánh `privateReveal` và thực hiện giải bài ở đúng trình độ từ vựng dải $b$ qua **3 bước mở thông tin**:

1. **Bước $S_1$ — Kiểm tra Lộ Ngầm (`Hint 1` + `Options`, GIẤU BÀI ĐỌC / GIẤU TRANH):**
   - Cho mô hình đóng vai học sinh chọn đáp án **chỉ từ câu gợi ý Bước 1 mà không được xem đoạn văn hay bức tranh**.
   - Nếu xác suất đoán trúng đáp án đúng $p(y^* \mid \text{Hint}_1, \neg\text{Passage}) \ge 0.80$ $\implies$ Gợi ý Bước 1 đã **mớm lộ đáp án ngữ nghĩa ngầm** $\implies$ Hạ điểm tiêu chí $C_2 = 0$ (`VETO`)!
2. **Bước $S_2$ — Mở Bài Đọc / Tranh + `Hint 1`:**
   - Học sinh đọc đoạn văn/nhìn tranh dưới sự định hướng của `Hint 1`. Yêu cầu $p(y^* \mid \text{Passage}, \text{Hint}_1) \ge 0.65$.
3. **Bước $S_3$ — Mở thêm `Hint 2` (`Rescue Bridge`):**
   - Yêu cầu học sinh đúng độ tuổi hiểu trọn vẹn lời giải thích và chốt đúng đáp án với $p(y^* \mid \text{Passage}, \text{Hint}_{1..2}) \ge 0.90$. Nếu vẫn không giải được hoặc báo có từ tiếng Việt/tiếng Anh vượt lứa tuổi $\implies$ Hạ điểm tiêu chí $C_1 = 0$ (`Over-Ceiling / Cryptic`)!

### 5.4. Thang Chấm Neo Hành Vi `BARS 0–2` & Hàm Quyết định Xuất Xưởng

Hội đồng 4 Reviewer chấm từng mục $i \in I$ trên **7 tiêu chí trực giao $C_1 \dots C_7$**, bắt buộc ghi bằng chứng lỗi (`offendingJsonPath` + `evidenceVi`) **trước** khi ghi điểm $s_c(i) \in \{0, 1, 2\}$:
- **`C1` (Vừa sức nhận thức & Đúng giọng điệu tuổi — *Persona 1*):** `0` nếu dùng thuật ngữ vượt dải hoặc câu rối; `2` nếu ngắn gọn, thân thiện, đúng tầm tuổi.
- **`C2` (Gợi mở Socratic chuẩn — Không lộ ngầm ở $S_1$, đủ thông tin ở $S_2/S_3$ — *Persona 1*):** **Tiêu chí phủ quyết cứng (`Veto`).**
- **`C3` (Trúng lỗi giao thoa tiếng Việt L1 & Không phạt nhầm câu đúng — *Persona 2*):** Kiểm tra bằng ít nhất 3 câu đúng tự nhiên và 2 câu lỗi L1 thật của học sinh Việt Nam.
- **`C4` (Khớp trực quan mặt giấy, tranh vẽ, sơ đồ & cơ chế làm bài thật — *Persona 2*):** Đối chiếu trực tiếp với ảnh trang sách JPEG và `spatial.json`.
- **`C5` (Chuẩn khái niệm kỹ năng sách & Đúng phân loại `trapType` / `slotDiscriminator` — *Persona 3*):** Bác bỏ mọi gợi ý từ loại vô tác dụng khi các phương án cùng từ loại.
- **`C6` (Chính xác tuyệt đối đáp án gốc, `acceptedVariants[]` & chứng cứ — *Persona 3*):** **Tiêu chí phủ quyết cứng (`Veto`).**
- **`C7` (Độ kín của luật tất định Tutor, `tutorNotes` cho AI & Khiên 5 Vùng — *Persona 4*).**

Đặt tập phủ quyết $\mathcal{C}_{\text{veto}} = \{C_1, C_2, C_6\}$ và điểm chuẩn hóa toàn gói $Q_{\text{pack}} = \frac{1}{14|I|}\sum_{i \in I}\sum_{c=1}^{7} s_c(i)$:

$$\text{Verdict}(\text{Pack}) = \begin{cases}
\mathbf{PASS} & \text{nếu } (P_1 \dots P_{10} = \text{OK}) \;\land\; (\text{Trojan Caught}) \;\land\; (\forall i, \forall c \in \mathcal{C}_{\text{veto}}: s_c(i) \ge 1) \;\land\; (\forall i: \sum_{c=1}^7 s_c(i) \ge 11) \;\land\; (Q_{\text{pack}} \ge 0.85) \\[4pt]
\mathbf{REVISE} & \text{nếu không PASS, không sai đáp án gốc, tỷ lệ mục lỗi } \le 35\% \text{ và số vòng sửa } r < 2 \text{ (chỉ mở khóa sửa các mục lỗi!)} \\[4pt]
\mathbf{REJECT} & \text{ngược lại (chuyển Giáo viên trưởng / Owner xem xét trực tiếp)}
\end{cases}$$

---

## 6. Triển khai Cụ thể Bộ `.agents/skills/` trong Kho Mã Nguồn

Theo chuẩn hệ thống tùy biến của Antigravity (`.agents/skills/<skill-name>/SKILL.md` nạp lũy tiến theo ngữ cảnh), dự án cung cấp sẵn **3 Skills tác chiến kết nối với bộ Schema & Script kiểm định**:

1. **[`.agents/skills/pedagogy-multi-book-auditor/SKILL.md`](../../.agents/skills/pedagogy-multi-book-auditor/SKILL.md):** Quy trình 5 bước để Agent biên soạn gói `pedagogy` + `spatial` cho bất kỳ Unit nào thuộc 9 bộ sách (tự động ánh xạ `0-based OCR ↔ 1-based pageId`, chọn đúng `AudienceProfileBand` và `taskArchetype`, áp dụng luật L1 âm-trước-dương, cấm tự ký duyệt).
2. **[`.agents/skills/pedagogy-independent-reviewer/SKILL.md`](../../.agents/skills/pedagogy-independent-reviewer/SKILL.md):** Giao thức khởi chạy Hội đồng 4 Subagent Reviewer phiên sạch (kèm 4 hồ sơ chuẩn trong `references/`: `persona-blind-learner.md`, `persona-vn-teacher.md`, `persona-assessment-scientist.md`, `persona-tutor-orchestrator.md`) và xuất báo cáo tuân thủ `pedagogy-review-report.schema.json`.
3. **Script Kiểm chứng Tích hợp (`scripts/verify_pedagogy_review.py` & mở rộng `audit_pedagogy_pack.py`):** Thực thi tự động `P1..P10`, kiểm tra khớp băm `SHA-256` giữa gói biên soạn và biên bản review, kiểm tra kết quả bắt lỗi Trojan và tính toán toán học `Verdict(Pack)`.
