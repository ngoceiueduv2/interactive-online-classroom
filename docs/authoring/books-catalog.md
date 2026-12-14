# Danh mục 2 bộ sách hiện hành

Hệ thống hiện triển khai **2 bộ sách tương tác chính**, lưu tập trung ngoài Git tại `.local/content/` (trên máy local) hoặc `<Content__Root>` và `<Content__RubricRoot>` (trên máy chủ IIS/Plesk). Mỗi phiên bản sách là bất biến (`vN`) và tuân thủ [quy tắc biên soạn](book-authoring-rules.md) cùng [quy trình đóng gói](book-package-workflow.md).

## 1. Reading Explorer 1, Third Edition (`reading-explorer-1/v13`)

- **Đường dẫn nội dung**: `<Content__Root>/reading-explorer-1/v13/` (`~703 MB`: 176 trang JPEG `1.720 × 2.200 px`, 24 track bài đọc MP3, 12 video Unit MP4 `531 MiB`, 688 tệp phát âm từ/cụm từ `vocab-*.mp3`, 176 tệp `pNNN.json`, 35 tệp `pNNN-spatial.json`, `manifest.json`).
- **Đường dẫn dữ liệu bảo mật**: `<Content__RubricRoot>/reading-explorer-1/` gồm `v13.json` (phiếu chấm), `v13.hints.json`, `v13.corpus.json`, `v13.tutor.json`, và `v13.glossary.json` (từ điển ngữ cảnh dùng chung khóa theo nghĩa).
- **Quy mô tương tác hiện hành**:
  - **12 Unit / 24 bài đọc** (`1A`–`12B`), `882` ô bài tập, `858` mục chấm tự động, `166` trang corpus và `225` hướng dẫn bài tập Tutor.
  - **35 trang bài đọc tương tác** (`pNNN-spatial.json` theo [tutor-spatial-page.schema.json](../../contracts/schemas/tutor-spatial-page.schema.json)): **626 câu** đã căn mốc `[startSec, endSec]` chính xác từng 5 ms (kết hợp Whisper ASR + đường bao biên độ giải mã PCM trên Chromium, không mất âm đầu), **120 phân đoạn** trên Top Audio Taskbar và `spanPageIds` cho 11 bài đọc trải 2 trang.
  - **Hỗ trợ từ & cụm từ 4 mức (`Level 1–4`)**: **910 vùng từ/cụm từ** (`L1 = 240` từ mục tiêu đỏ, `L2 = 276`, `L3 = 240`, `L4 = 154`, trong đó có `209` cụm từ đa từ bất khả quy), liên kết tới **689 mục giải nghĩa** chống trùng lặp trong `v13.glossary.json` ([lesson-glossary.schema.json](../../contracts/schemas/lesson-glossary.schema.json)) và **688 tệp phát âm** `vocab-*.mp3`.
  - Chế độ mặc định hệ thống: `Study:DefaultLexicalSupportLevel = 2` (học sinh điều chỉnh 0–4 trong **Cài đặt lớp học**), cổng chờ xem nghĩa tiếng Việt `Study:WordVietnameseDelaySeconds = 15` (chỉ bật tra từ khi học sinh tự học).
- **Nguồn biên soạn local**: `.local/authoring/reading-explorer-1/` (chứa OCR, dữ liệu Whisper/5 ms và bộ script biên dịch `compile_re1_v13.py` đọc trực tiếp media từ `.local/content/`).

## 2. KET Student Book (`ket-student-book/v13`)

- **Đường dẫn nội dung**: `<Content__Root>/ket-student-book/v13/` (`~355 MB`: 154 trang ảnh, 154 tệp `pNNN.json`, 105 track MP3, `manifest.json`).
- **Đường dẫn dữ liệu bảo mật**: `<Content__RubricRoot>/ket-student-book/` gồm `v13.json`, `v13.hints.json`, `v13.corpus.json`, `v13.tutor.json`.
- **Quy mô tương tác hiện hành**:
  - Đủ **154 trang**: 14 Unit, 7 phần ôn tập, phần ngữ pháp tham chiếu, từ vựng, Writing bank và Speaking bank (`32` mốc mục lục).
  - **2.049 trường trả lời**, **349 nút Kiểm tra**, **105 MP3** với **128 điểm bấm Play** đặt đúng vị trí ký hiệu tai nghe in trên sách.
  - Bài có đáp án cố định dùng chấm tự động (`accepted` cho điền ngắn/số/chọn một/chọn nhiều); bài viết và nói mở dùng `criteria` để giáo viên chấm và nhận xét trực tiếp.

## 3. Gắn sách & Kiểm định gói

1. Trong trang quản trị `/admin` → **Quản lý link → Tài liệu của lớp**, chọn bản mới nhất hợp lệ của sách và bấm **Gắn tài liệu**. Danh mục quản trị tự động ưu tiên bản phát hành hợp lệ mới nhất của từng đầu sách; lớp đang học phiên bản cũ vẫn giữ nguyên bài làm của phiên bản đã gắn.
2. Trước khi đưa một phiên bản mới (`vN+1`) lên máy chủ, kiểm định gói bằng:
   ```powershell
   .venv\Scripts\python.exe scripts\audit_lesson_pack.py --manifest <Content__Root>\<book-id>\v<N>\manifest.json --rubric <Content__RubricRoot>\<book-id>\v<N>.json
   ```
3. Để chấm bài ngoại tuyến từ snapshot lớp học khi cần đối chiếu:
   ```powershell
   .venv\Scripts\python.exe scripts\grade_lesson.py --manifest <manifest.json> --rubric <rubric.json> --snapshots <snapshots.json>
   ```
