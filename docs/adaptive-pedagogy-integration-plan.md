# Rà soát Thực trạng & Kế hoạch Tích hợp: Hệ thống Sư phạm Thích ứng có Kịch bản (SAP)

Tài liệu này tổng hợp kết quả kiểm toán đa góc nhìn (Giáo viên Đứng lớp 1–1, Gia sư Socratic/AI, Học sinh A2+–B1, Chuyên gia Khoa học Nhận thức và Kiến trúc sư Hệ thống), xác định rõ phân ranh **Kịch bản Tất định của Auditor vs Hỗ trợ AI của Tutor**, đối chiếu những gì đã làm tại [src/pedagogy-demo](../src/pedagogy-demo/README.md) và lập kế hoạch tích hợp 6 giai đoạn (`SAP-0` → `SAP-5`) vào `ILW.Api` cùng `src/client`.

Đặc tả kiến trúc, ma trận quyết định AI và hệ thống công thức chuẩn xem tại [scripted-adaptive-pedagogy.md](scripted-adaptive-pedagogy.md).

---

## 1. Nguyên tắc Cốt lõi Khóa Hướng Tích hợp (`Auditor → Tutor → AI`)

1. **Bám rễ vào Sư phạm của Sách & Kinh nghiệm Giáo viên Thực chiến:**
   - Mọi kịch bản phải tôn trọng cấu trúc dạy học nguyên bản của *Reading Explorer 1* (Dự đoán từ ảnh & tiêu đề $\to$ Đọc liền mạch kết hợp chú thích/sơ đồ $\to$ Đọc hiểu đối chiếu dẫn chứng $\to$ Kỹ năng đọc tường minh của Unit $\to$ Luyện từ vựng theo Ngữ cảnh / Cấu tạo từ / Cụm từ đi kèm $\to$ Video National Geographic).
   - **Auditor** biên soạn sẵn **Ghi chú & Quy tắc Tất định cho Tutor (`unitTutorDirectives` & `tutorNotes`)**: bao gồm quy tắc bắt lỗi giao thoa tiếng Việt sang tiếng Anh (`l1InterferenceRules` như `*contact with`, `*very whole`, `*alike + noun`), lỗi hiểu nhầm phổ biến, gợi ý Bậc 2 tất định (`step2DeterministicRescueVi`) và hạt giống ví dụ chuẩn (`parallelExampleSeed`).
2. **Ranh giới Rõ ràng khi nào Tutor KHÔNG dùng AI và khi nào Tutor DÙNG AI:**
   - **KHÔNG dùng AI (~80–85% lượt):** Điều phối hộp số từ vựng (`GEAR_1/2/3A/3B`), kiểm soát Ngân sách Ma sát $F(t)$, Seriousness Gate, dẫn dắt 2 bậc Socratic cho bài đọc hiểu/điền từ, bắt các lỗi L1 đã được Auditor ghi luật sẵn, Khởi động 45s và các Micro-Drill cuối bài.
   - **DÙNG AI có dẫn đường (~15–20% lượt mở — luôn truyền kèm `tutorNotes` của Auditor):**
     - *Chế độ AI-1 (Xử lý nội dung mới từ học sinh):* Hiểu câu đoán nghĩa tự do bằng lời riêng ngoài danh mục từ khóa, chấm và chuốt câu tiếng Anh cá nhân sáng tạo của học sinh, giải đáp câu hỏi tò mò mở về chủ đề bài đọc.
     - *Chế độ AI-2 (Tạo nội dung mới cho học sinh):* Sinh mới 1 câu ví dụ song song hoặc 1 câu luyện tập tương đương cùng dạng bẫy/cấu trúc khi học sinh đã đi hết cả 2 bậc gợi ý tất định của Auditor mà vẫn cần thêm điểm tựa thực hành.

---

## 2. Bảng Đối chiếu Thực trạng: Những gì Đã làm vs Các Nâng cấp & Khoảng cách Tích hợp

### 2.1. Hạng mục hoàn thành & củng cố ngay trong `src/pedagogy-demo` (`SAP-0`)

| Nhóm hạng mục | Nội dung đã thực hiện & hiệu chỉnh sau kiểm toán chuyên gia |
|---|---|
| **Dữ liệu chuyển đổi `Reading Explorer 1`** | Sửa chuẩn `bookPages`, tách riêng `passagePages` (loại bỏ nhiễu đề bài `"Circle..."`, `"PREDICTING"` và hộp từ vựng bài trước), chuẩn hóa 24 tên kỹ năng theo đúng *Scope & Sequence* trang 5, xử lý đầy đủ 8 cụm từ ghép (`in reality`, `pay attention`, `take part`...) và bất quy tắc (`hide/hid/hidden`, `forget/forgot`) cho đủ `24` bài đọc / `240` từ mục tiêu trong `book_cumulative_index.json`. |
| **Ba gói chuẩn mẫu (`1A`, `1B`, `4A`) & Critic Gate ($P_1^* \dots P_8^*$)** | Bổ sung đủ **5/5 câu Reading Comprehension** mỗi bài (15 câu phủ đủ 6 kỹ năng), đủ 10/10 từ mục tiêu của `4A` (`whole`, `search`), nhúng đầy đủ `tutorDirectives` & `tutorNotes` (`l1InterferenceRules` phủ kín từ dễ sai L1, `step2DeterministicRescueVi` & `aiRemediationSpec` cho 15/15 câu RC + `vocabPracticeGuides`), dọn sạch chú thích lộ bẫy trên nút `microDrill`, cân bằng vị trí đáp án ($P_7^*$) và kiểm định an toàn biểu thức chính quy ($P_8^*$). |
| **Engine điều phối Lai (`TutorEngine` + `AI Bridge`)** | Hiện thực hàm phân nhánh đơn trị $\mathcal{D}_{\text{Tutor}}$ (quét lỗi L1 tiêu cực $\mathcal{R}^-$ **trước** mẫu tích cực $\mathcal{R}^+$; hỗ trợ cả `AI-1` hiểu nội dung mới và `AI-2` sinh bài tập vi mô song song có cache + chống trùng `5-gram`), cổng Seriousness Gate bất đối xứng (`650ms` sàn phản xạ + `1400–2300ms` cho câu chọn sai), chuỗi Markov có khóa hồi quy phiên & `review_streak` tới 90 ngày, tách `remediationHits` khỏi `correctFirstTry`, dải điểm $U(x)$ 4 tầng rời nhau và cấu trúc cuối bài **1 câu viết + 2 Micro-Drill (`81s <= 90s`)**. |
| **Trải nghiệm Học sinh (`1366×768` + IME) & Cầu nối Giáo viên 1–1** | Thu gọn thanh điều khiển chuyên gia vào ngăn kéo riêng, tách đồng hồ 1Hz không gây re-render toàn trang, neo thẻ ngay sau câu chứa từ/manh mối, bắt lỗi bộ gõ Telex trong ô tiếng Anh không phạt oan, khôi phục I/O `pipeline` an toàn trong `vite.config.ts` và bổ sung bảng xem trước **Phiếu Triage 3 phút & Nút Ghim từ của Giáo viên 1–1**. |

---

### 2.2. Năm Khoảng cách Hệ thống sẽ thực hiện khi ghép vào `ILW.Api` & `src/client` (`SAP-1` → `SAP-5`)

| Mã | Hạng mục chỉ có thể hoàn tất trên Hệ thống Chính (`ILW`) | Giải pháp kiến trúc đã khóa |
|---|---|---|
| **I1** | **Bảo mật `Split-Projection` 4 lớp trên Server (`PedagogyContent.cs`)** | Giữ gói `.pedagogy/<unitCode>.json` (`< 64 KiB`/tệp) trong `<Content__RubricRoot>`. Trước khi `RevealAsync` xác nhận nộp bài hợp lệ, máy chủ lọc bỏ: (1) `choiceTraps` & `targetLemma`, (2) cờ `isCorrect` trong `quickGuessOptions` / `videoExcerpt`, (3) `evidenceQuoteExact` & `paraphraseMapping`, và (4) nghĩa/họ từ của các mục nằm trong `wordBank` hoặc câu `VOCAB_IN_CONTEXT` chưa chấm trong cùng Unit. |
| **I2** | **Ánh xạ Hộp Tọa độ OCR lên mặt Trang Ảnh JPEG `1720 × 2200` (`ADR-005`, `ADR-006`)** | Chạy `scripts/align_pedagogy_ocr.py` xuất `wordRegions` (chỉ 10–15 từ mục tiêu/trang) và `clueLineRegions` chuẩn hóa $[0, 1]^4$; hiển thị trực tiếp trên khung trang duy nhất của `LessonReader` để không vượt ngân sách `8.0 MP` của `LessonPages.ts`; định vị thẻ theo khung nhìn `scrollerRect` với fallback sang `tutorOutlet`. |
| **I3** | **Lưu trữ MariaDB `011_adaptive_pedagogy.sql` Không Phình & Không Deadlock** | Đánh số `011` (sau `010_cloud_recordings.sql`); dùng 4 bảng hữu hạn (`student_lexical_memory`, `student_skill_profile` có tách `remediation_attempts/hits`, `student_question_first_attempts`, `student_pedagogy_ops` tự tỉa 7 ngày); chạy giao dịch `ReadCommitted` khóa dòng cha `students.student_id` (`< 2ms`), cô lập cột ghi `teacher_pinned`, và bổ sung kiểm tra 4 bảng vào `ClassroomStore.IsReadyAsync` (`/health/ready`). |
| **I4** | **Đồng bộ Quyền Lớp 1–1 & Handoff sang Giáo viên (`ADR-019`, `ADR-021`)** | Nối `member.TutorInterrupted` vào `CancellationToken` *trước* `CommitAsync`; tự lưu nháp câu đang gõ trước khi đóng thẻ khi giáo viên vào phòng; cung cấp `ReadTeacherPedagogyTriage` và `PinLexicalItemForStudent` cho vai trò `teacher`. |
| **I5** | **Chuẩn hóa Cổng AI & An toàn Regex trên `TutorProvider.cs`** | Mở rộng `TutorProvider.cs` nhận schema phẳng 2 chế độ (`ComprehendNovelInput` và `GenerateParallelContent`) đính kèm `tutorNotes`; dùng `RegexOptions.NonBacktracking` (`25ms` timeout) cho luật L1; lưu `IMemoryCache` theo khóa `(lessonId, lessonVersion, unitCode, targetId, trapOrSenseKey)`, hậu kiểm `5-gram` + `ANSWER_LEAK_RE`, lọc `part.thought != true`, cắt trần input $\le 220$ ký tự, giới hạn `<= 12` lệnh AI/giờ/học sinh và tắt gọi AI ngoài đối với gói sách trẻ nhỏ (`Movers/Flyers`). |

---

## 3. Kế hoạch Triển khai Tích hợp (`SAP-0` → `SAP-5`)

1. **`SAP-0` *(Hoàn thành)*:** Đặc tả toán học & quy tắc phân vai `Auditor – Tutor – AI`, chuẩn hóa chỉ mục 24 bài / 240 từ của *Reading Explorer 1*, nâng cấp 3 gói mẫu (`1A`, `1B`, `4A`) + Critic Gate 8 vị từ (`P1..P8`) + bản demo tham chiếu đã qua kiểm toán 4 vòng đa tác tử.
2. **`SAP-1` *(Hợp đồng Chung & Trình Gắn Tọa độ OCR)*:** Đưa `pedagogy-unit.schema.json` vào `contracts/schemas/`, xây dựng `scripts/align_pedagogy_ocr.py` khớp tọa độ từ trên ảnh `1720 × 2200` và kiểm tra tự động trong `scripts/check_project.py`.
3. **`SAP-2` *(MariaDB `011` & Backend `ILW.Api`)*:** Sau khi nhánh Ghi hình V2 hoàn tất commit hiện hành, thêm `deploy/migrations/011_adaptive_pedagogy.sql`, `PedagogyContent.cs` (`Split-Projection`), mở rộng `StudyLearningStore.cs`, `ClassroomStudyHub.cs` (cả nhánh học sinh tự học lẫn nhánh Triage/Pin của giáo viên) và `TutorProvider.cs` (2 chế độ AI có kèm `tutorNotes`).
4. **`SAP-3` *(Frontend Overlay & Non-React Engine trong `src/client`)*:** Tích hợp `PedagogyPageOverlay.tsx` và `anchorLayout.ts` vào `PageWorkbench.tsx` / `LearningDocument.tsx`, giữ nghiêm trần `8 MP` canvas, phím tắt/IME an toàn và tương thích ngược với các lớp đang gắn bản sách cũ (`ADR-025`).
5. **`SAP-4` *(Biên soạn Trọn sách `reading-explorer-1/v10` & Duyệt Chuyên môn)*:** Chạy pipeline sinh đủ 24 tệp Unit (`1A`–`12B`), qua cổng `P1..P8` + `align_pedagogy_ocr.py`, giáo viên trưởng duyệt trên hồ sơ `pedagogy-preview/*.md`, sau đó nhân rộng sang `KET`.
6. **`SAP-5` *(Nghiệm thu Hai Ngữ cảnh Chrome, Độ bền Mạng & Đồng thời Media)*:** Kiểm thử tích hợp đầy đủ trên MariaDB thật và hai phiên Chrome giáo viên – học sinh (gồm ca ngắt tức thì khi giáo viên vào phòng, chống lộ đáp án trên mạng, phục hồi sau mất kết nối và chạy song song với WebRTC + Ghi hình).
