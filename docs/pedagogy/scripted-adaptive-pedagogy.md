# Đặc tả Kiến trúc & Mô hình Toán học: Hệ thống Sư phạm Thích ứng có Kịch bản (Scripted Adaptive Pedagogy)

Tài liệu này xác lập kiến trúc chuẩn, phân vai **Auditor – Tutor – AI**, hệ thống công thức trạng thái, quan hệ dữ liệu MariaDB (`011_adaptive_pedagogy.sql`), ranh giới bảo mật chống lộ đáp án và quy tắc chiếu tọa độ trang sách cho **Hệ thống Sư phạm Thích ứng có Kịch bản (SAP)** — nền tảng nâng cấp thay thế luồng Tutor hỏi-đáp tĩnh trước đây ([english-tutor-design.md](english-tutor-design.md)) khi tích hợp vào `ILW.Api` và `src/client`.

Mọi quyết định thiết kế trong tài liệu này bám chặt vào hai trụ cột gốc:
1. **Nguyên lý sư phạm nội tại của bộ sách *National Geographic Reading Explorer 1 (Third Edition)*:** Khởi động thị giác & dự đoán (*Warm Up / Before You Read*) $\to$ Đọc liền mạch văn bản kèm chú thích chân trang & sơ đồ trực quan (*Reading Passage*) $\to$ Đối chiếu bằng chứng & phân giải phương án nhiễu (*Reading Comprehension*) $\to$ Chiến lược đọc tường minh của từng bài (*Reading Skill*: Skimming, Scanning, Main Ideas, Concept Map, Pronoun Reference...) $\to$ Tư duy phản biện (*Critical Thinking*) $\to$ Từ vựng trong ngữ cảnh, cấu tạo từ & cụm cố định (*Vocabulary Practice: Context, Word Parts, Collocations*) $\to$ Mở rộng đa phương thức (*National Geographic Video*).
2. **Kinh nghiệm thực chiến của giáo viên dạy 1–1 học sinh Việt Nam (`A2+ → B1`):** Dự liệu trước các lỗi giao thoa tiếng mẹ đẻ (L1 interference như `*contact with someone`, `*very whole`, `*are alike humans`), bắt đúng điểm gãy tư duy thay vì giảng tràn lan, bảo vệ mạch đọc không bị đứt quãng và khép kín vòng lặp **Tự học ở nhà $\leftrightarrow$ Buổi học 1–1 với Giáo viên thật**.

Bản mẫu kiểm chứng độc lập nằm tại [src/pedagogy-demo](../../src/pedagogy-demo/README.md). Rà soát khoảng cách và lộ trình ghép vào hệ thống chính xem tại [adaptive-pedagogy-integration-plan.md](adaptive-pedagogy-integration-plan.md).

---

## 1. Kiến trúc Phân vai 3 Tầng & Giao thức Chỉ dẫn Tất định `Auditor → Tutor → AI`

### 1.1. Bản chất Phân vai & Luồng Tri thức Sư phạm

Hệ thống **không** để AI tự ứng biến không kiểm soát, nhưng cũng **không** trói cứng học sinh trong một cây kịch bản chết. Thay vào đó, **Tutor** là bộ điều phối lai (*Hybrid Scripted + AI-Capable Tutor*) vận hành theo giáo án và bộ quy tắc tất định do **Auditor** biên soạn, đồng thời biết chính xác khi nào cần triệu tập **AI** để xử lý cái mới hoặc tạo ra cái mới cho học sinh:

```mermaid
flowchart TB
  subgraph Offline["Tầng 1 · AUDITOR (Offline · Tổ trưởng Chuyên môn soạn Giáo án)"]
    BOOK[" Nguyên lý sách Reading Explorer 1 + Kinh nghiệm GV thực chiến"] --> AUD["Agent Auditor (4 Pha)"]
    IDX["book_cumulative_index.json (1A → 12B · 240 từ)"] <--> AUD
    AUD --> CRIT["Critic Gate (8 Vị từ P1..P8)"]
    CRIT --> PACK["v<ver>.pedagogy/<unit>.json\n(Kịch bản + Ghi chú & Luật tất định cho Tutor)"]
  end

  subgraph Runtime["Tầng 2 · TUTOR (Online · Giáo viên Đứng lớp Giữ Nhịp & Ra Quyết định)"]
    PACK --> TUTOR["Tutor Orchestrator (< 5ms cho nhánh tất định)"]
    MEM[("Hồ sơ Ký ức Học sinh\n(MariaDB 011)")] <--> TUTOR
    TUTOR -->|"Nhánh Tất định (~80-85% lượt · 0 AI)"| DET["Thực thi Kịch bản + Luật L1 + Bậc cứu trợ Step 1→2"]
    TUTOR -->|"Nhánh Cần AI (~15-20% lượt mở · Truyền kèm Ghi chú của Auditor)"| AIGATE["Cổng Điều phối AI"]
  end

  subgraph Semantic["Tầng 3 · SEMANTIC & GENERATIVE AI (Trợ giảng Xử lý & Tạo Nội dung Mới)"]
    AIGATE -->|"Chế độ AI-1: Hiểu nội dung mới của HS"| COMP["Đoán nghĩa tự do lạ / Câu tự viết sáng tạo / Câu hỏi tò mò mở"]
    AIGATE -->|"Chế độ AI-2: Tạo nội dung mới cho HS"| GEN["Sinh ví dụ song song mới / Câu gỡ vướng tương đương khi hết Step 2"]
    COMP --> GUARD["Hậu kiểm Chống lộ bài & Phù hợp CEFR"]
    GEN --> GUARD
  end
```

---

### 1.2. Vai trò Mở rộng của **AUDITOR**: Không chỉ viết lời thoại mà viết **Luật & Ghi chú Tất định cho Tutor (`tutorDirectives` & `tutorNotes`)**

Để Tutor hạn chế tối đa việc phải gọi AI cho những tình huống mà một giáo viên giàu kinh nghiệm hoàn toàn lường trước được, mỗi gói `v<ver>.pedagogy/<unitCode>.json` do Auditor xuất ra bắt buộc đính kèm **Ghi chú & Quy tắc Tất định cho Tutor** ở 3 cấp độ:

1. **Cấp Bài học (`unitTutorDirectives`):**
   - `bookSkillFocus`: Chiến lược đọc trọng tâm của Unit theo đúng trang *Reading Skill* của sách (VD: Unit 1A dạy *Skimming for Gist* dựa vào tiêu đề, tiêu đề phụ `Communication / Play / Teamwork`, ảnh và câu đầu đoạn; Unit 4A dạy *Summarizing: Using a Concept Map*).
   - `passageStructureNote`: Mối quan hệ lập luận giữa các đoạn `[A]–[D]` để Tutor chỉ hướng dò bài mà không làm lộ đáp án.
   - `aiSystemGuardNote`: Chỉ dẫn sư phạm cốt lõi truyền kèm vào System Prompt mỗi khi Tutor phải gọi AI trong Unit này (giới hạn CEFR, giọng điệu, danh sách khái niệm khóa không được tiết lộ).

2. **Cấp Từ vựng (`lexicalBlueprint[].tutorNotes`):**
   - `l1InterferenceRules`: Danh sách quy tắc bắt lỗi giao thoa tiếng Việt $\to$ tiếng Anh **hoàn toàn tất định** bằng biểu thức mẫu (`pattern` $\to$ `diagnosticVi` + `correctionExampleEn`).
     - *Ví dụ thực tế từ kinh nghiệm đứng lớp:*
       - Từ `contact` (`4A`): Học sinh Việt Nam rất hay viết `*"I contact with my teacher"` (dịch từng chữ *"liên lạc với"*). Auditor ghi sẵn luật `pattern: "\\bcontact(?:s|ed|ing)?\\s+with\\b"` $\to$ Tutor bắt lỗi ngữ pháp ngoại động từ tức thì trong `1ms` mà **không cần gọi AI**!
       - Từ `alike` (`1A`/`1B`): Học sinh hay đặt trước danh từ `*"alike animals"`. Luật `pattern: "\\balike\\s+(?:animals?|people|things|dolphins|planets)\\b"` $\to$ Tutor nhắc ngay quy tắc tính từ vị ngữ đứng sau `be`!
       - Từ `powerful` vs `whole` (`4A`): Học sinh viết `*"very whole"` $\to$ Tutor giải thích ngay sự khác biệt giữa tính từ phân bậc (*gradable*) và tính từ tuyệt đối (*non-gradable*).
   - `knownMisconceptionKeywords`: Các cách đoán sai phổ biến bằng lời (ngoài 2 phương án nhiễu trắc nghiệm) đã gắn sẵn lời bắc cầu `bridgeVi` để Tutor phản hồi tất định trước khi phải nhờ tới AI.
   - `parallelExampleSeed`: Khung tình huống gợi ý chuẩn của Auditor để nếu học sinh vẫn chưa hiểu và cần AI sinh thêm ví dụ mới, AI sẽ bám đúng nghĩa đang học trong bài (tránh việc từ đa nghĩa như `circle` đang học nghĩa động từ *"bay quanh quỹ đạo"* mà AI lại đặt câu danh từ *"vẽ hình tròn"*!).

3. **Cấp Câu hỏi Đọc hiểu & Bài tập Từ vựng (`questionDiagnostics[].tutorNotes` & `vocabPracticeGuides[].tutorNotes`):**
   - `bookSkillLinkVi`: Chỉ rõ cách áp dụng chính kỹ năng ở trang *Reading Skill* của Unit đó vào câu hỏi hiện tại.
   - `step2DeterministicRescueVi`: **Gợi ý tất định Bậc 2** (thu hẹp xuống đúng câu hoặc cặp từ đối lập) khi học sinh đã xem `socraticStep1Vi` mà vẫn chọn sai lần đầu — giúp Tutor dẫn dắt trọn vẹn chuỗi **2 bậc Socratic hoàn toàn bằng kịch bản (`0 AI`)**.
   - `aiRemediationSpec`: Chỉ dẫn cấu trúc (loại bẫy cần tái tạo, chủ đề thay thế an toàn không trùng câu đang chấm) để chỉ khi học sinh **vẫn vướng sau cả Bậc 2**, Tutor mới gọi AI sinh 1 câu luyện tương đương mới giúp em gỡ điểm mù tư duy.

---

### 1.3. Vai trò, Nhiệm vụ & Ma trận Quyết định Dùng AI của **TUTOR**

**Nhiệm vụ cốt lõi của Tutor:** Đóng vai người giáo viên trực tiếp ngồi cạnh học sinh — nắm chắc giáo án của Auditor, theo dõi sát trạng thái nhận thức và lịch sử lỗi của riêng học sinh đó, ưu tiên giải quyết bằng quy tắc sư phạm tất định, và **chỉ triệu tập AI khi thực sự đối mặt với nội dung mới từ học sinh hoặc cần kiến tạo nội dung mới cho học sinh**.

#### Hàm Phân định Ranh giới Tất định vs AI Đơn trị ($\mathcal{D}_{\text{Tutor}}$)

Với mỗi sự kiện tương tác $e$, đầu vào học sinh $x_{\text{student}}$ (cắt trần $\le 220$ ký tự trước khi so mẫu), lịch sử hỗ trợ trên mục hiện tại $h$, tập quy tắc bắt lỗi tiêu cực $\mathcal{R}_{\text{Auditor}}^-$ (`l1InterferenceRules`, phủ định đảo nghĩa, dấu Telex tiếng Việt) và tập quy tắc khớp chuẩn tích cực $\mathcal{R}_{\text{Auditor}}^+$ (`acceptedFreeGuessKeywords`, `acceptedCollocationPatterns`), hàm $\mathcal{D}_{\text{Tutor}}$ được định nghĩa **đơn trị tuyệt đối** theo thứ tự ưu tiên trên xuống:

$$\mathcal{D}_{\text{Tutor}}(e, x_{\text{student}}, h, \mathcal{R}_{\text{Auditor}}) = \begin{cases} \text{AI\_GENERATE\_NOVEL\_CONTENT} & \text{nếu } e = \text{REQUEST\_PARALLEL\_DRILL} \;\land\; h.\text{exhaustedStep2} = \text{true} \\ \text{SCRIPT\_DETERMINISTIC} & \text{nếu } e \in E_{\text{closed}} \;\lor\; \text{Match}(x_{\text{student}}, \mathcal{R}_{\text{Auditor}}^-) \neq \varnothing \;\lor\; \bigl(\text{Match}(x_{\text{student}}, \mathcal{R}_{\text{Auditor}}^+) \neq \varnothing \land \text{Match}(x_{\text{student}}, \mathcal{R}_{\text{Auditor}}^-) = \varnothing\bigr) \\ \text{AI\_COMPREHEND\_NOVEL\_INPUT} & \text{ngược lại (khi } x_{\text{student}} \text{ là câu/ý tự do hợp lệ nằm ngoài } \mathcal{R}_{\text{Auditor}}^- \cup \mathcal{R}_{\text{Auditor}}^+\text{)} \end{cases}$$

> [!IMPORTANT]
> **Bất biến Thứ tự Phễu Tất định (`Negative-Before-Positive Law`):** Khi chấm câu tự viết hoặc đoán nghĩa tự do, Tutor bắt buộc quét $\mathcal{R}_{\text{Auditor}}^-$ (`l1InterferenceRules` và phủ định đảo nghĩa) **trước** $\mathcal{R}_{\text{Auditor}}^+$ (`acceptedCollocationPatterns`). Điều này ngăn chặn triệt để trường hợp câu sai giao thoa L1 (như `*"I contact with my special friend"` hoặc `*"Dolphins are very intelligent"` thiếu động từ khi vế sau sai) lọt qua mẫu khớp rộng mà không được sửa lỗi.

#### Nhịp Mở khóa Bậc thang "Mỗi Thời điểm Chỉ 1 Nút Cứu trợ" & Schema Tương tác `AI-2`
1. **Chống ngợp thị giác cho học sinh A2+–B1:**
   - **Mới vào câu hỏi:** Chỉ hiển thị 1 nút duy nhất `🧭 Gợi ý tìm chỗ đọc` (`socraticStep1Vi`).
   - **Sau khi chọn sai lần 1:** Mở 1 nút cứu trợ tất định `🔍 Vẫn phân vân? Soi sát câu chốt hơn nhé` (`step2DeterministicRescueVi`).
   - **Sau khi đã mở Bậc 2 mà vẫn sai lần 2 (hoặc vừa vượt qua câu sau $\ge 2$ lần sập bẫy):** Mở nút tự nguyện `🌱 Thử thêm 1 câu mini tương tự cho quen tay?` kích hoạt `AI-2`.
2. **Schema phẳng 1 chạm cho `AI-2` (`GenerateParallelContent`):** Thay vì sinh đoạn văn giải thích thụ động, `AI-2` trả về một bài tập vi mô phẳng gồm `bridgeVi` ($\le 120$ ký tự), `parallelTextEn` ($\le 220$ ký tự, trần từ vựng A2), `evidenceQuoteEn` ($\le 90$ ký tự, chuỗi con bắt buộc của `parallelTextEn`), `actionPromptVi`, `optionA`, `optionB`, `optionC` (rỗng nếu 2 cực Từ vựng; 3 lựa chọn nếu Đọc hiểu), `correctKey` (`"A"|"B"|"C"` — Tutor đảo vị trí nút bằng hàm băm để xóa thiên lệch chọn A của LLM) và `takeawayVi` ($\le 160$ ký tự). Kết quả bài `AI-2` ghi riêng vào `remediation_attempts / remediation_hits`, **không** trộn vào `correct_first_try` của câu chuẩn trong sách.

#### Bảng Phân định Tường minh: Khi nào KHÔNG dùng AI vs Khi nào DÙNG AI

| Tình huống sư phạm trên lớp tự học | Dùng Kịch bản Tất định hay AI? | Lý do sư phạm & Kỹ thuật |
|---|---|---|
| **1. Mở thẻ từ `GEAR_1`, trắc nghiệm `GEAR_2`, ký ức `GEAR_3A`, phân cực `GEAR_3B`, điều tiết Ngân sách Ma sát $F(t)$ & Seriousness Gate** | **KHÔNG DÙNG AI** *(100% Tất định)* | Phản hồi dưới `5ms` giữ nguyên nhịp mắt đang đọc; nội dung đã qua Critic Gate kiểm duyệt 100%. |
| **2. Gợi mở Đọc hiểu 2 bậc (`Step 1` $\to$ `Step 2`), giải phẫu phương án nhiễu `A/B/C` và gợi ý vị trí từ loại `Vocabulary Practice`** | **KHÔNG DÙNG AI** *(100% Tất định)* | Đảm bảo chuẩn xác tuyệt đối theo đáp án *Teacher's Guide* và tuyệt đối không ảo giác hay lộ đáp án. |
| **3. Học sinh gõ đoán nghĩa / đặt câu vướng đúng lỗi giao thoa L1 hoặc mẫu đúng/sai đã có trong `tutorNotes` của Auditor** | **KHÔNG DÙNG AI** *(100% Tất định)* | Auditor đã đúc kết sẵn kinh nghiệm của giáo viên (VD bắt ngay `*contact with`, `*very whole`, phủ định `không...`, bẫy bộ gõ Telex `asít`). |
| **4. [AI Chế độ 1 — Xử lý nội dung mới] Học sinh diễn đạt cách hiểu nghĩa bằng lời riêng hoặc viết câu tiếng Anh sáng tạo nằm ngoài các mẫu dự liệu của Auditor** | **DÙNG AI HỖ TRỢ** *(Truyền kèm `tutorNotes`)* | Ngôn ngữ tự nhiên của học sinh đa dạng vô hạn; AI giúp hiểu đúng ý sáng tạo của em, khen đúng chỗ và bắc cầu mềm mại về chuẩn ngữ pháp/ngữ nghĩa của bài. |
| **5. [AI Chế độ 1 — Xử lý nội dung mới] Học sinh đặt câu hỏi tò mò ngoài kịch bản về kiến thức khoa học/ngôn ngữ từ bài đọc hoặc ảnh National Geographic** | **DÙNG AI HỖ TRỢ** *(Truyền kèm đoạn đọc & khóa chống lộ bài)* | Nuôi dưỡng trí tò mò học thuật (*Explorer mindset*) của bộ sách mà kịch bản cố định không thể đoán hết mọi câu hỏi của trẻ. |
| **6. [AI Chế độ 2 — Tạo nội dung mới] Học sinh đã xem hết cả `Step 1` + `Step 2` của Auditor (hoặc quên lại 1 từ $\ge 3$ lần) mà vẫn chưa thông, cần 1 ví dụ song song mới hoặc 1 câu luyện tương đương mới** | **DÙNG AI HỖ TRỢ** *(Sinh theo khung `parallelExampleSeed` / `aiRemediationSpec`)* | Không lặp lại mãi lời giải thích cũ đã thất bại; AI tạo mới 1 câu ví dụ/câu thử vừa sức gắn với ngữ cảnh khác câu đang chấm để học sinh tự thực hành lại từ góc nhìn mới. |

#### Bốn Rào chắn Bắt buộc khi Tutor gọi AI (`AI Safety & Pedagogy Envelope`)
1. **Luôn đóng gói Ghi chú của Auditor làm Kim chỉ nam:** Mọi lệnh gọi AI bắt buộc đính kèm `unitTutorDirectives.aiSystemGuardNote` + `item.tutorNotes` (`senseVi`, `parallelExampleSeed` hoặc `aiRemediationSpec`). AI đóng vai trợ giảng thực thi đúng phương pháp của Auditor, không tự ý giảng lệch nghĩa khác của từ.
2. **Chống lộ đáp án hai đầu, Cache liên phiên & Trần Tốc độ (`Pre/Post Guard & Cache`):** Không gửi đáp án của các câu chưa chấm vào ngữ cảnh; kết quả trả về từ AI phải vượt qua bộ lọc hậu kiểm (`ANSWER_LEAK_RE`, kiểm tra không trùng bất kỳ `5-gram` nào với câu gốc đang khóa, kiểm tra bất biến số lượng phương án `optionCount`, và kiểm tra `evidenceQuoteEn ⊂ parallelTextEn`). Các bài tập song song `AI-2` đã hậu kiểm hợp lệ được lưu cache theo khóa `(lessonId, lessonVersion, unitCode, targetId, trapOrSenseKey)`, giới hạn tối đa `1` lần sinh/mục/phiên và `<= 12` lệnh AI/giờ/`student_id`.
3. **Ngắt tức thì nhường quyền Giáo viên thật (`ADR-019`, `ADR-021`):** Chỉ mở khi `selfStudy == true`; gắn `CancellationToken` nối với `member.TutorInterrupted` để hủy ngay lập tức nếu giáo viên bước vào phòng 1–1.
4. **Hạ cánh mềm khi không có AI / hết quota / lớp nhỏ tuổi (`Movers/Flyers`):** Nếu môi trường tắt AI hoặc hết hạn mức, Tutor tự động chuyển mượt về `step2DeterministicRescueVi` của Auditor và gắn cờ `pending_teacher_review = TRUE` để chuyển tiếp câu viết sáng tạo của học sinh lên **Phiếu Triage đầu giờ** của Giáo viên 1–1!

---

## 2. Hệ thống Công thức Toán học & Quan hệ Trạng thái (Đã Hiệu chuẩn Đa Góc nhìn)

### 2.1. Phương trình Ngân sách Ma sát Nhận thức $F(t)$ (Neo theo Thời điểm Đóng Thẻ)

Gọi $t_{\text{open}}$ là thời điểm học sinh bấm mở một từ thuộc đoạn văn $p$ (có độ dài $L_p$ từ tiếng Anh), và $t_{\text{lastClose}}$ là thời điểm học sinh đóng/hoàn tất thẻ tương tác gần nhất trước đó. Thế năng ma sát trên bộ nhớ làm việc phân rã trong khoảng thời gian đọc liền mạch $\Delta t_{\text{flow}} = \max(0, t_{\text{open}} - t_{\text{lastClose}})$ với hằng số $\tau = 45\text{ s}$:

$$F(t_{\text{open}}^-) = F(t_{\text{lastClose}}^+) \cdot \exp\!\left(-\frac{\max(0, t_{\text{open}} - t_{\text{lastClose}})}{45}\right)$$

Khi thực thi cấp hộp số $g$, hệ thống nạp xung ma sát đã hiệu chuẩn $\Delta f^*(g)$:

$$\Delta f^*(g) = \begin{cases} 1.00 & g = \text{GEAR\_2\_GUIDED\_DISCOVERY} \\ 0.45 & g = \text{GEAR\_3A\_EPISODIC\_RECALL} \\ 0.40 & g = \text{GEAR\_3B\_MNEMONIC\_LOCK} \\ 0.28 & g = \text{GEAR\_1\_INSTANT\_FLOW} \end{cases}$$

*(Với $\Delta f^*(\text{GEAR\_1}) = 0.28$, nếu học sinh gặp đoạn khó phải bấm tra dồn dập 5–6 từ liên tiếp cách nhau 2.5 giây, $F(t^-)$ tích lũy vượt ngưỡng $\theta_{\text{overload}} = 1.35$, tự động chặn câu hỏi `GEAR_2` để không làm sập bộ nhớ làm việc).*

Trần số lần dừng sâu thích ứng theo độ dài đoạn văn $L_p$:

$$\text{MaxDeepStops}(p) = \text{clamp}\!\left(\left\lfloor \frac{L_p}{95} \right\rfloor,\; 1,\; 2\right)$$

$$\text{AllowDeepStop}(p, t_{\text{open}}) \iff \bigl(S_p < \text{MaxDeepStops}(p)\bigr) \;\land\; \bigl(t_{\text{open}} - t_{\text{lastDeepClose}} \ge 45\text{ s}\bigr) \;\land\; \bigl(F(t_{\text{open}}^-) < 1.35\bigr)$$

---

### 2.2. Ô-tô-mát Định tuyến Hộp số $\Gamma$ (Tách Pha Định tuyến và Pha Ghi nhận)

Thứ tự ưu tiên toàn phần ($\succ$):

$$\text{GUARD\_LOCKED\_BLANK} \;\succ\; \text{GEAR\_3B} \;\succ\; \text{GEAR\_3A} \;\succ\; \text{GEAR\_1} \;\succ\; \text{GEAR\_2}$$

- **`GUARD_LOCKED_BLANK`:** Kiểm tra giao của `(lemma ∪ inflections)` với toàn bộ `wordBank` và câu hỏi `VOCAB_IN_CONTEXT` của các bài tập chưa bấm **Kiểm tra** trong cùng Unit. Nếu trùng, chỉ hiện gợi ý chiến lược ngữ cảnh mà không mở nghĩa đích và không tăng `window_clicks`.
- **Chỉ ghi nhận đã xem nghĩa (`meaningViewed`):** Nếu học sinh mở thẻ `GEAR_2` rồi bấm `Escape` đóng ngay khi chưa trả lời, không đánh dấu đã xem nghĩa để lần bấm lại kế tiếp không bị đẩy nhầm sang `GEAR_3B`.
- **Kiểm tra khớp đoạn cho từ xuất hiện nhiều nơi:** Nếu từ $w$ được bấm ở đoạn $p'$ không chứa `clueQuoteExact` đã biên soạn của nó thì lần chạm đầu tại $p'$ tự động phục vụ `GEAR_1_INSTANT_FLOW`.

---

### 2.3. Cổng Thái độ Nghiêm túc Bất đối xứng theo Kết quả (Outcome-Asymmetric Seriousness Gate)

Sau khi hoán vị xác định vị trí 3 lựa chọn theo hàm băm `hash(studentId, unitCode, lemma)` (xóa bỏ thiên lệch vị trí đáp án, đưa xác suất bấm mù trúng về $c = 1/3$), định nghĩa hai ngưỡng sinh lý:
1. **Sàn phản xạ cơ học – thị giác:** $\Delta t_{\text{reflex}} = 650\text{ ms}$ (áp dụng cho **mọi** cú click).
2. **Ngưỡng đọc suy ngẫm khi chọn sai/đối phó:**
   $$\Delta t_{\text{delib}}(w) = \text{clamp}\bigl(900 + 30 \cdot N_{\text{q,vi}} + 25 \cdot N_{\text{opt,vi}},\; 1400,\; 2300\bigr)\text{ ms}$$

Hàm quyết định $\Sigma(r, \Delta t, k)$ (với $k \in \{0, 1\}$ là cờ đã nhắc nhẹ và khóa chống nháy đúp $600\text{ ms}$ sau khi nhắc):

$$\Sigma(r, \Delta t, k) = \begin{cases} \text{SERIOUSNESS\_NUDGE} & \text{nếu } \bigl(k = 0 \land \Delta t < 650\text{ ms}\bigr) \;\lor\; \bigl(k = 0 \land (\neg\text{isCorrect}(r) \lor \mathcal{E}(r) = 1) \land \Delta t < \Delta t_{\text{delib}}(w)\bigr) \;\lor\; \bigl(k = 1 \land t - t_{\text{nudge}} < 600\text{ ms}\bigr) \\ \text{CORRECT\_DISCOVERY} & \text{nếu không rơi vào nhánh trên và } \text{isCorrect}(r) = 1 \\ \text{HYPERCORRECTION\_UNLOCK} & \text{ngược lại} \end{cases}$$

- **Bảo vệ học sinh giỏi đọc nhanh:** Nếu học sinh đã suy luận nghĩa từ câu tiếng Anh trên trang sách trước khi bấm từ và chọn **ĐÚNG** ở `900 ms` ($\ge 650\text{ ms}$), hệ thống mở nghĩa khen ngay mà không nghi oan; đồng thời áp dụng **giảm chấn độ tin cậy** (nâng $m \leftarrow \max(m, 2)$ nhưng chưa cộng `discovery_hits` nếu $\Delta t < \Delta t_{\text{delib}}$) để lượt truy xuất ngược `Mask(w)` buổi sau kiểm chứng lại.

---

### 2.4. Chuỗi Markov Thông thạo Có Khóa Hồi quy Phiên & Giãn cách FSRS-Lite (Trần 90 Ngày)

1. **Khóa hồi quy tối đa 1 bậc mỗi phiên ($\rho_{\text{session}}(w) \in \{0, 1\}$):** Tránh hiện tượng học sinh click tra lại cùng một từ 3–4 lần trong một bài làm $m$ tụt liên tiếp từ `3` về `1`:
   $$m_{t+1} = \begin{cases} \max(1, m_t - 1),\; \rho_{\text{session}} \leftarrow 1,\; s \leftarrow 0 & \text{khi } e \in \{\text{GEAR\_3B\_RECLICK},\; \text{GEAR\_3A\_RESCUE},\; \text{WARMUP\_MISS}\} \land \rho_{\text{session}} = 0 \\ 3,\; s \leftarrow s + \mathbb{I}[e = \text{WARMUP\_HIT}] & \text{khi } e = \text{ACTIVE\_PRODUCTION\_VERIFIED} \;\lor\; (e = \text{WARMUP\_HIT} \land m_t \ge 2 \land s \ge 1) \\ \max(m_t, 2),\; s \leftarrow s + \mathbb{I}[e = \text{WARMUP\_HIT}] & \text{khi } e \in \{\text{GEAR\_2\_CORRECT},\; \text{GEAR\_3A\_UNAIDED},\; \text{WARMUP\_HIT}\} \\ \max(m_t, 1) & \text{khi } e = \text{GEAR\_2\_HYPERCORRECTION} \end{cases}$$
   *(Lưu ý: Sự kiện `ACTIVE_PRODUCTION_VERIFIED` ngay cuối buổi học đầu tiên nâng $m \leftarrow 3$ nhưng giữ nguyên $s = 0$ để kỳ ôn đầu neo đúng mốc `21` ngày; chỉ truy xuất thành công liên buổi đến hạn `WARMUP_HIT` với $\Delta t_{\text{elapsed}} \ge 0.8 I_{\text{prev}}$ mới tăng `review_streak` $s \leftarrow s + 1$, mở rộng chu kỳ mượt qua `21 → 34 → 54 → 86 → 90` ngày).*

2. **Phương trình khoảng giãn cách $I$ (đồng bộ và mở rộng mượt trên mốc 45–90 ngày):**
   $$I(m, s, r_{\text{hit}}, c_{\text{session}}) = \text{clamp}\!\left(\text{round}\!\left(B_m \cdot 1.6^{\min(4, s)} \cdot (0.70 + 0.60 \cdot r_{\text{hit}}) \cdot 0.5^{\mathbb{I}[c_{\text{session}} \ge 2]}\right),\; 1,\; 90\right)\text{ ngày}$$
   với $B = (1, 3, 7, 21)$ ngày và $s$ là `review_streak`.

---

### 2.5. Dải Điểm Phân tầng Tuyệt đối $U(x)$ & Kiến trúc "81 Giây $\le$ 90 Giây" Cuối bài

Để triệt tiêu hoàn toàn hiện tượng đảo trọng số và đảm bảo thời gian làm bài thực tế cuối giờ không vượt quá 90 giây:

1. **Bốn dải điểm rời nhau (Disjoint Lexicographic-Safe Bands):**
   - **Dải 1 — Từ phải click lại $\ge 2$ lần trong buổi ($[200, 260)$):**
     $$U_{\text{vocab}}^{(2+)}(w) = 200 + 8 \cdot \min(3, c_{\text{session}}(w) - 2) + 6 \cdot (3 - m_w) + 4 \cdot \ln\bigl(1 + N_{\text{future}}(w)\bigr)$$
   - **Dải 2 — Kỹ năng đọc hiểu dính bẫy trong buổi ($[130, 185)$, chỉ xét khi $\text{traps}_{\text{session}}(\kappa) \ge 1$):**
     $$U_{\text{skill}}(\kappa) = 130 + 12 \cdot \min\bigl(3, \text{traps}_{\text{session}}(\kappa)\bigr) + 4 \cdot \ln\bigl(1 + N_{\text{future}}(\kappa)\bigr)$$
   - **Dải 3 — Từ đã click 1 lần trong buổi và $m_w < 3$ ($[60, 105)$):**
     $$U_{\text{vocab}}^{(1)}(w) = 60 + 8 \cdot (3 - m_w) + 5 \cdot \ln\bigl(1 + N_{\text{future}}(w)\bigr)$$
   - **Dải 4 — Tối đa 1 từ neo chủ điểm khi học sinh đọc trôi chảy 0 lượt click ($[0, 45)$):**
     $$U_{\text{vocab}}^{(0)}(w) = 6 \cdot (3 - m_w) + 5 \cdot \ln\bigl(1 + N_{\text{future}}(w)\bigr)$$

2. **Phân bổ tác vụ đúng bản chất đo lường ($\hat{d}_{\text{total}} = 45\text{ s} + 2 \times 18\text{ s} = 81\text{ s} \le 90\text{ s}$):**
   - **Tối đa 01 mục `vocab` có $U(x)$ cao nhất** thực hiện **Đặt 1 câu tiếng Anh cá nhân** (kiểm tra trước bằng `l1InterferenceRules` + bộ nhận diện dấu tiếng Việt Telex + mẫu cụm từ của Auditor, sau đó gọi AI Chế độ 1 nếu câu sáng tạo mới; lưu vào `last_production_en` cho Giáo viên 1–1).
   - **Tối đa 02 mục còn lại** thực hiện **Micro-Drill 1 chạm (15–20 giây/mục)**: với `kind = "skill"` là bài phân biệt bẫy đọc hiểu vi mô (`skillMicroDrill` $\to$ cập nhật `student_skill_profile`, tuyệt đối không ghi sang bảng từ vựng); với `kind = "vocab"` thứ cấp là bài chọn cấu trúc/collocation chuẩn.

3. **Điểm ưu tiên Khởi động 45s đầu buổi (chuẩn hóa thứ nguyên ngày & giữ khoảng trắng cụm từ):**
   $$\text{WarmupScore}(w) = 100 \cdot \mathbb{I}[\text{teacher\_pinned}(w)] + \frac{t_{\text{start}} - \text{next\_review\_at}}{86\,400\text{ s}} + 2 \cdot (3 - m_w)$$
   Hàm tạo mặt nạ $\text{Mask}(w)$ tách theo từng từ thành phần và hiển thị rõ tổng số chữ cái (VD: `a s _ _ _ _ (6)`, `p a y   a t _ _ _ _ _ _ _ (3 + 9)`) để học sinh không đếm nhầm độ dài.

---

### 2.6. Phép Chiếu Hình học Trang sách & Định vị Theo Khung Nhìn Khả kiến (`ADR-005`, `ADR-006`)

1. **Giữ nghiêm trần bộ nhớ `8.0 MP` của `LessonPages.ts`:** Mỗi trang JPEG `1720 × 2200` chiếm `3.784 MP` (2 trang đã chiếm `7.57 MP`). Tuyệt đối không chèn thêm thẻ `<img>` trang phụ song song; mọi tương tác bám trực tiếp trên khung trang duy nhất của `LessonReader`.
2. **Định vị Thẻ Neo theo Khung Nhìn (`Viewport-Clamped Non-Occluding Law`):**
   Thay vì chỉ tính trên $[0, 1]$ của tờ giấy (dễ bị đè chữ ở mức zoom `50%` hoặc trôi khuất ở zoom `200%`), quy đổi dải cấm $Y_{\text{forbid}} = [\text{topPx}(\text{word} \cup \text{clue}),\; \text{bottomPx}(\text{word} \cup \text{clue})]$ sang tọa độ khung cuộn khả kiến `scrollerRect`:
   - Nếu `scrollerRect.bottom - forbidBottomPx >= cardHeightPx + 12` $\implies$ neo ngay dưới câu chứa dải cấm.
   - Ngược lại, nếu `forbidTopPx - scrollerRect.top >= cardHeightPx + 12` $\implies$ neo ngay trên câu chứa dải cấm.
   - Nếu cả hai phía trong khung nhìn đều hẹp hơn `cardHeightPx + 12` $\implies$ tự động chuyển thẻ sang ngăn neo cạnh trang (`tutorOutlet` / thanh neo đáy khung đọc), đảm bảo **không bao giờ che khuất chữ đang đọc ở mọi tỷ lệ thu phóng `50% / 100% / 200%`**.

---

## 3. Khép kín Vòng lặp với Giáo viên Thật trong Lớp 1–1 & Thiết kế MariaDB `011_adaptive_pedagogy.sql`

### 3.1. Ba Điểm chạm Sư phạm cho Giáo viên Đứng lớp 1–1
1. **Phiếu Triage 3 Phút Trước Giờ Học (`ReadTeacherPedagogyTriage`):** Hiển thị gọn cho giáo viên: (a) Câu tiếng Anh học sinh vừa tự viết ở cuối buổi tự học (`last_production_en`, đặc biệt các câu gắn cờ `pending_teacher_review`), (b) Các câu đọc hiểu học sinh chọn sai lần đầu (`first_choice` + mã bẫy `first_trap_type`), và (c) Các từ phải bấm cứu trợ `GEAR_3A` hoặc click lặp `GEAR_3B`.
2. **Lớp Chẩn đoán Mờ Chỉ-Giáo-Viên-Thấy (`Teacher Diagnostic Ghost Layer`):** Khi dạy trực tiếp trên trang sách, giáo viên có thể bật nhẹ chấm chỉ báo cạnh từ/câu hỏi học sinh từng vướng ở nhà để gọi đọc kiểm tra lại mà màn hình học sinh vẫn sạch tuyệt đối.
3. **Nút Giáo viên Ghim Từ Nóng (`Teacher Pin to Memory`):** Khi phát hiện học sinh phát âm sai hoặc hiểu nhầm một từ trên lớp (dù ở nhà em không bấm tra), giáo viên bấm 1 chạm đặt `teacher_pinned = TRUE` $\implies$ công thức $\text{WarmupScore}(w)$ cộng `+100` điểm, chắc chắn đưa từ đó vào 2 câu Khởi động 45s đầu buổi tự học kế tiếp!

### 3.2. Lược đồ MariaDB Hữu hạn Không Phình & Chống Deadlock (`deploy/migrations/011_adaptive_pedagogy.sql`)

*(Đặt số hiệu `011` nối tiếp `010_cloud_recordings.sql` hiện có; dùng `IsolationLevel.ReadCommitted` kèm khóa dòng cha `SELECT student_id FROM students WHERE student_id = @studentId FOR UPDATE` để triệt tiêu 100% InnoDB Gap-Lock Deadlock `1213` giữa đa tab và tách biệt cột ghi giữa hai vai trò `teacher` / `student`):*

- **`student_lexical_memory` (`(student_id, lemma)` PK, tối đa ~240 dòng/sách/học sinh):** `lemma VARCHAR(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin` (hỗ trợ cả từ mượn có dấu như `café` trong KET), `cue_vi VARCHAR(160)`, `first_lesson_id`, `first_unit_code`, `last_unit_code`, `total_clicks`, `window_clicks`, `discovery_attempts`, `discovery_hits`, `mastery_level`, `review_streak`, `last_rescue_unit`, `teacher_pinned BOOLEAN`, `last_production_en VARCHAR(280) NULL`, `last_production_status ENUM('verified', 'pending_teacher') NULL`, `last_clicked_at`, `next_review_at`.
- **`student_skill_profile` (`(student_id, skill_type)` PK, tối đa 6 dòng/học sinh):** `attempts`, `correct_first_try`, `trap_hits`, `remediation_attempts`, `remediation_hits` (tách riêng kết quả câu luyện song song `AI-2` khỏi `correct_first_try`), `recent_trap_types VARCHAR(160) ASCII CHECK (JSON_VALID(recent_trap_types))`.
- **`student_question_first_attempts` (`(document_id, question_id)` PK, tối đa ~120 dòng/sách):** `first_outcome ENUM('correct', 'incorrect', 'aided')`, `first_choice VARCHAR(16) NULL`, `first_trap_type VARCHAR(32) NULL`.
- **`student_pedagogy_ops` (`(document_id, operation_id)` PK, tự tỉa 7 ngày / 2.048 bản ghi):** `actor_role`, `fingerprint BINARY(32)`, `response_json VARCHAR(512)`, `applied_at`.

---

## 4. Tám Vị từ Kiểm định Cứng của Cổng Phản biện (Phase 3 Critic Gate $P_1^* \dots P_8^*$)

1. **$P_1^*$ (Token & BBox Exactness):** `surfaceForm` khớp nguyên từ theo biên chữ cái trong đoạn $p$; `clueQuoteExact` và `evidenceQuoteExact` khớp nguyên văn 100%; `targetLemma ∈ wordBank`; mọi hộp tọa độ $\hat{r}_i \in [0, 1]^4$ hợp lệ.
2. **$P_2^*$ (Comprehensive Zero Spoiler Leak):** Kiểm tra trên toàn bộ trường hiển thị trước khi chấm (`discoveryQuestionVi`, `seriousnessFallbackHintVi`, `socraticStep1Vi`, `step2DeterministicRescueVi`, `grammarSlotHintVi`, `meaningBridgeVi`) để chặn rò rỉ nghĩa tiếng Việt trong `senseVi` (kể cả từ đơn $\ge 3$ ký tự theo biên từ Unicode), chặn lộ `targetLemma`, chặn tiền tố kỹ thuật và chặn biểu thức chỉ định đáp án A/B/C/D.
3. **$P_3^*$ (Cognitive Load Cap):** Tối đa 3 mục `GEAR_2`/đoạn; mọi chuỗi tiếng Việt $\le 260$ ký tự; mỗi lựa chọn `quickGuessOptions` $\le 7$ từ.
4. **$P_4^*$ (Simple English Lexical Ceiling & Non-Circularity):** `simpleEnglish` không chứa gốc từ học thuật B1+/C1 ngoài ngưỡng giải thích và không lặp lại chính `lemma` đang định nghĩa.
5. **$P_5^*$ (Diagnostic & Drill Completeness):** Tập khóa `choiceTraps` trùng khít `options`, đúng 1 khóa `CORRECT` có `explanationVi`, mọi khóa sai có `coachingVi` đầy đủ ($\ge 10$ ký tự); mọi câu đọc hiểu có đủ `tutorNotes` (`bookSkillLinkVi`, `step2DeterministicRescueVi`, `aiRemediationSpec`); mọi ứng viên cuối bài `kind = "skill"` bắt buộc có `microDrill` hợp lệ.
6. **$P_6^*$ (Cumulative Order & Index Sync):** Mọi `priorEncounters` và `crossUnitLinks` chỉ trỏ về các Unit đứng trước trong `book_cumulative_index.json`; chỉ số `futureUnitsCount` khớp chính xác với thống kê corpus đã lọc sạch đề bài.
7. **$P_7^*$ (Anti-Position-Bias):** Phân bố vị trí đáp án đúng trong `quickGuessOptions` không được tập trung quá $60\%$ vào bất kỳ chỉ số đơn lẻ nào (`0`, `1` hoặc `2`).
8. **$P_8^*$ (Regex Safety & Micro-Drill Label Purity):** Mọi biểu thức trong `l1InterferenceRules[].pattern` và `acceptedCollocationPatterns[]` phải biên dịch hợp lệ, độ dài $\le 120$ ký tự, không chứa lượng từ lồng nhau (nested quantifiers), backreference hay lookaround gây ReDoS (tương thích `RegexOptions.NonBacktracking` + timeout `25ms` trên `.NET 10`), tuyệt đối không khớp chuỗi rỗng `""`, và `l1InterferenceRules` không được khớp nhầm `correctionExampleEn` hay `sampleModelAnswerEn`; đồng thời mọi `microDrill` phải có đúng `1` phương án `isCorrect = true` và nhãn `options[].label` không được chứa chú thích lộ bẫy dạng `[...]` hay giải thích tiếng Việt trong ngoặc `(...)`.
