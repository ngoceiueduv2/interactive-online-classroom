# Thanh điều khiển đọc (Audio Taskbar), đọc theo câu/từ và tra từ cổng chờ có cấu hình

- Mốc: Tích hợp chọn lọc từ `src/pedagogy-demo` vào lớp học chính (`src/client` và `src/server/ILW.Api`), giữ tương thích schema hai chiều với bộ sách hiện hữu và hệ thống SAP tương lai. Trạng thái: **hoàn thành và đã kiểm thử tự động trên Chrome + MariaDB local**.

## Thay đổi người dùng nhìn thấy

| Hạng mục | Trước | Sau |
|---|---|---|
| Thanh điều khiển đọc (Top Audio Taskbar) | Chỉ có nút Play rời trên từng trang; lật sang trang 2 của bài đọc 2 trang thì audio bị hủy | Thanh gọn ở đầu `LessonReader`: cụm 3 nút gọn `[⏮ Trước]` · `[▶ Phát / ■ Dừng]` · `[⏭ Sau]`, thanh tua, chọn đoạn đọc (`segments`), công tắc 2 chế độ **`[Đọc cả bài \| Đọc từng câu]`** (tự chuyển highlight theo câu đang nói và tự lật sang trang 2 khi đọc cả bài; dừng đúng cuối câu và bấm `Phát` để lặp lại khi đọc từng câu), chỉnh tốc độ (`0.75x–1.25x`), duy trì mượt qua bài đọc 2 trang liên tục |
| Nút Play tại mỗi đoạn (Starters → PET) | Tự quản lý thẻ `<audio>` riêng theo từng trang | Giữ nguyên vị trí & nhãn truy cập tại biểu tượng tai nghe, hoạt động như **shortcut** điều khiển trực tiếp trung tâm Audio Taskbar và đồng bộ trạng thái |
| Click câu để nghe lại | Chưa có | Click vào câu trên trang sách để chọn (tô xanh lam đa dòng + vạch nhấn đứng đầu câu, lưu `activeSentenceId` làm điểm neo cho AI sau này) và phát đúng đoạn `[startSec, endSec]` |
| Đọc lại từ quan trọng & giải nghĩa khi tự học | Chưa có trên mặt trang sách | Chỉ bật khi học sinh tự học (`selfStudy`): từ quan trọng có gạch chân chấm mảnh; click mở popup hiển thị tức thì nghĩa tiếng Anh + ví dụ chuẩn bị sẵn, phát âm bằng tệp MP3 từ tách riêng (`wordAudioFile`, không cắt từ trong MP3 đoạn văn), sau thời gian chờ cấu hình (`Study:WordVietnameseDelaySeconds`, mặc định `15s`, đặt lại mỗi lần mở) mới mở nút xem nghĩa tiếng Việt |
| Xung đột chọn Từ vs chọn Câu & làm bài | Chưa có cơ chế ưu tiên | Khóa tầng `z-index`: `AnswerField & Kiểm tra (3) > Từ quan trọng (2, lớp trên) > Câu (2, lớp dưới)`; khử chồng lấn hover; nút `[🔈 Nghe cả câu]` ngay trong popup từ (tăng cỡ chữ rõ ràng cho từ loại, phiên âm IPA và câu ví dụ) mà không cần droplist chuyển chế độ chọn |
| Ghi chú trang học | Phải bấm Thêm / Sửa / Lưu ghi chú từng mục | 1 ô ghi chú theo trang (`Ghi chú trang này`) trình bày gọn dạng thẻ, tự động lưu sau ~450 ms (an toàn IME tiếng Việt, xóa trống sẽ tự xóa), đồng bộ thời gian thực và hiển thị riêng ghi chú của người còn lại trong lớp 1–1 |
| Tập trung trong lớp 1–1 & lịch sử xem | Không tách quyền tra từ và chưa lưu lịch sử tra từ/nghe câu | Khi Giáo viên vào lớp, popup và vùng bấm từ tự đóng tức thì để học sinh theo điều khiển Giáo viên (và trang học sinh tô sáng câu Giáo viên đang phát). Lịch sử mở từ, nghe lại và mở nghĩa tiếng Việt lưu bền vững trong `study_lookup_history`, xem lại được ở **Tiến độ tự học** |
| Migration khi deploy | Phải chạy tay SQL trên shared host | Tự động kiểm tra và áp dụng migration bổ sung (`013_reading_lookup_history.sql`) khi khởi động (`Database:AutoMigrate`, mặc định bật) và trong `Deploy-Iis.ps1 -Action Deploy` |

## Quyết định kỹ thuật & Schema hai chiều (`ADR-030`)

- **Schema công khai**: Dùng trực tiếp [tutor-spatial-page.schema.json](../contracts/schemas/tutor-spatial-page.schema.json) (thêm tùy chọn `segmentId`, `order`, `wordAudioFile`) qua trường tùy chọn `pages[].spatial` (tên tệp 1 dấu chấm `p009-spatial.json` khớp `LessonContent.AssetPattern()`). Mở rộng tương thích ngược [lesson-manifest.schema.json](../contracts/schemas/lesson-manifest.schema.json) (`spanPageIds`, `segments`, `markers[].startSec/endSec/segmentId`).
- **Schema bảo mật (`<Content__RubricRoot>`)**: `ReadingSupportContent.cs` đọc trực tiếp được cả [page-corpus.schema.json](../contracts/schemas/page-corpus.schema.json) mở rộng lẫn [pedagogy-unit-pack.schema.json](../contracts/schemas/pedagogy-unit-pack.schema.json) (`v<ver>.pedagogy.json`) và tách `meaningVi` chỉ trả về qua `RevealWordVietnamese` sau khi đạt thời gian chờ cấu hình.
- **MariaDB**: Thêm [013_reading_lookup_history.sql](../deploy/migrations/013_reading_lookup_history.sql) (giữ trống số `011` cho kế hoạch SAP toàn diện). Khóa chính `(document_id, page_id, control_id)` và cột `target_ref` (`lemma`) sẵn sàng ánh xạ 1:1 sang `student_lexical_memory` về sau.

## Kiểm thử đã chạy

Môi trường: Windows, .NET 10, Node 24, Chromium Playwright 1.65, MariaDB 11.4.12 local (DB thử nghiệm độc lập `ilw_reading_e2e_test`, khởi chạy với `Database__Initialize=false` và `Study__WordVietnameseDelaySeconds=4` để kiểm chứng trực tiếp tự động migrate khi khởi động và cổng chờ theo cấu hình). Dữ liệu tổng hợp (`contracts/examples/lesson-reading/v1`).

| Lệnh / Bộ kiểm thử | Kết quả |
|---|---|
| `.venv\Scripts\python.exe scripts/check_project.py` | Exit 0 · PASS (5 example packages, 10 page assets, 15 fields, kiểm tra `tutor-spatial-page` & `pedagogy-unit-pack`) |
| `.venv\Scripts\python.exe scripts/generate_lesson_fixture.py --check` | Exit 0 · PASS (3 synthetic PDF fixtures) |
| `npm.cmd --prefix src/client run typecheck` · `lint` · `format:check` · `build` | Exit 0 · 0 lỗi |
| `dotnet build src/server/ILW.Api/ILW.Api.csproj --no-restore` | Exit 0 · 0 warning, 0 error |
| Khởi động `ILW.Api` trên DB rỗng `ilw_reading_e2e_test` (`Database__Initialize=false`) + `/health/ready` | Log `Applied embedded database migrations.`, HTTP `200` |
| `tests/e2e/reading-taskbar-lookup.spec.ts` | PASS (8.4s): shortcut nút Play, chỉnh tốc độ `1.25x`, giữ audio xuyên trang 1 → trang 2, chọn `Đoạn B`, `AnswerField` không bị chặn, chế độ `Đọc từng câu` tự dừng tại `1.3s`, ưu tiên click Từ trên Câu, phát MP3 từ riêng (`vocab-intelligent.mp3`), khóa/mở nghĩa tiếng Việt theo cấu hình, đặt lại đếm ngược khi mở lại, thu gọn tức thì khi Giáo viên vào lớp, đồng bộ câu Giáo viên phát, lưu & tải lại lịch sử từ MariaDB |
| `tests/e2e/classroom.spec.ts --grep "plays a lesson track on both devices\|shares repeated audio markers"` | PASS (2/2, 6.2s): không hồi quy nghe chung 2 ghế, reload và nút Play lặp nhiều bài |
| `tests/e2e/lesson-assets.spec.ts` & `tests/e2e/tutor-reading-explorer.spec.ts` | PASS (3/3 chạy thực, 2 skipped do không gắn sách thương mại) |

## Phát hiện đã sửa trong quá trình kiểm thử

1. **Tạm dừng đúng mốc cuối đoạn trên `SetListeningRange`**: Kiểm tra biên ban đầu chặn `endPosition == position` khi gửi lệnh tạm dừng ở cuối câu; đã nới điều kiện cho trạng thái `playing = false` và gửi `endPosition = null` khi dừng.
2. **`<audio preload="none">` chờ `loadedmetadata`**: Trình duyệt Chrome không tải metadata cho tới khi gọi `load()` hoặc `play()`, khiến lệnh nhảy tới `startSec` bị treo; đã chuyển `preload = "metadata"` và gọi `load()` trước khi seek.
3. **Đồng bộ lại audio sau F5 (`student.page.reload()`)**: Khi `ListeningCue` về trước lúc `manifest.json` tải xong, controller bỏ qua cue; đã bổ sung `manifest` và `resolvedTracks` vào effect áp dụng `applyCue` để tự đồng bộ ngay khi manifest sẵn sàng.

4. **Khử triệt để lỗi mất âm đầu do MP3 seek drift + `Bit Reservoir` (`LessonAudioController.ts` & `v12`)**: Đo thực nghiệm trên Chromium cho thấy các tệp MP3 gốc của sách (`128 kbps`, `44.1 kHz`, không bảng `Xing/Info`, 100% frame tắt bit `padding` thành `417 B/frame`, `main_data_begin = 511 B`) bị `<audio>` nhảy lố `+2,30 ms/giây + ~35 ms` (`+240,4 ms` tại `"However"` ở `93,02s` và `+301,8 ms` tại `"Playing"` ở `129,66s`). Đã nâng cấp `LessonAudioController` tự động giải mã nền track `.mp3` đang mở bằng `OfflineAudioContext(1, 1, 44100)` sang `Blob` PCM WAV trong bộ nhớ (bộ đệm LRU tối đa 2 bài, tự thu hồi `URL.revokeObjectURL`, fallback an toàn sang URL gốc nếu lỗi) để giữ nguyên thẻ `<audio>` (bảo toàn cao độ khi đổi tốc độ `0.75x–1.25x` và `captureStream()` ghi hình) mà vẫn seek chính xác tới từng mẫu (`0,02 ms`). Đồng thời biên soạn bản **`reading-explorer-1/v12`** bằng đường bao `5 ms` giải mã trực tiếp trên Chromium với ngưỡng `-58 dB` bắt trọn phụ âm vô thanh (`/h/`, `/pl/`, `/t, k, s/`) và lùi `pre-roll` tối đa `180 ms` trong vùng im lặng sạch.

## Dữ liệu thực tế trọn sách Reading Explorer 1 (`v11` → `v13`)

Đã nâng cấp trọn bộ 12 Unit / 24 bài đọc (`1A`–`12B`) lên phiên bản bất biến **`reading-explorer-1/v13`** (lưu cục bộ ngoài Git trong `.local/reading-explorer-1/` và đồng bộ sẵn vào `.local/owner-preview-1899d97/site/`):
- **Căn âm chuẩn từng mẫu (`v12`/`v13`)**: 626 câu căn bằng `faster-whisper (small.en)` + đường bao `5 ms` giải mã trực tiếp trên Chromium (`-58 dB`, `pre-roll` tối đa `180 ms`), phát qua `blob:` PCM WAV đạt `Pearson r = 1.00000`, `0.0 ms` hụt âm đầu.
- **Hỗ trợ từ & cụm từ phân tầng khoa học 4 mức + Từ điển chung chống trùng lặp (`v13.glossary.json`)**:
  - Tổng `899` điểm bấm trên 35 trang bài đọc (`240` từ mục tiêu Mức 1 + `272` mục Mức 2 + `240` mục Mức 3 + `147` mục Mức 4, trong đó có **`208` cụm từ/collocations**), dùng chung chỉ **`679` mục từ điển khóa theo nghĩa** (`205.1 KiB`) và **`678` tệp MP3 phát âm dùng chung** (678/678 giải mã thành công trên Chromium).
  - Mức mặc định hệ thống **`Study:DefaultLexicalSupportLevel = 2`** (`20–24` mục/bài, đạt ngưỡng độ phủ 98% cho người học A2); học sinh có thể chuyển trực tiếp giữa **Tắt / Mức 1 / Mức 2 / Mức 3 / Mức 4** trong popup **Cài đặt lớp học** (`RoomSettings.tsx`) đã được thiết kế lại gọn gàng, khoa học.

Đã xây dựng và nghiệm thu trọn bộ dữ liệu hoạt động cho toàn bộ 12 Unit / 24 bài đọc (`1A`–`12B`) thành phiên bản bất biến **`reading-explorer-1/v11`** dựa trên nền `v9` (lưu cục bộ ngoài Git trong `.local/reading-explorer-1/` và đồng bộ sẵn vào `.local/owner-preview-1899d97/site/`), căn khớp từng từ bằng mô hình nhận dạng giọng nói **`faster-whisper (small.en)`** kết hợp biên độ im lặng 10 ms:

| Hạng mục kiểm chứng (`v11`) | Kết quả đo được |
|---|---|
| Độ phủ bài đọc & trang tương tác | 24/24 bài đọc (`1A`–`12B`), 35 trang bài đọc (`pNNN-spatial.json`), 11/11 bài 2 trang có `spanPageIds` |
| Căn khớp câu & lời đọc thực tế (`faster-whisper small.en`) | 626 câu có `[startSec, endSec]` căn theo từng từ giọng đọc, **median F1 = 1,000** trên cả 24/24 bài, **0 câu < 0,65**, tự bỏ phần mở đầu bản quyền & tiêu đề track, không tách tại `—`, lọc sạch chú thích ảnh lề bên; 120 phân đoạn (`segments`) |
| Từ mục tiêu & âm thanh từ tách riêng | 240/240 từ mục tiêu, 240/240 tệp `vocab-*.mp3` kiểm chứng giải mã Chromium Web Audio (`0,672s–1,416s`, 0 lỗi) |
| Từ điển song ngữ & dung lượng bảo mật | 240/240 mục nghĩa EN + ví dụ EN + nghĩa VI + IPA trong `v11.corpus.json` (`175.310 B` = `171,2 KiB` ≤ `256 KiB`) |
| `check_project.validate_package` | PASS `(176, 882)` — 0 lỗi schema, 0 vùng chồng lấn trên cả 35 tệp `*-spatial.json`, đủ 240 MP3 |
| `scripts/audit_lesson_pack.py` | Exit 0 · `version: 11`, 176 trang, 24 track, 12 video, 882 ô bài tập, 225 cụm kiểm tra, 858 mục chấm |
| `scripts/tutor_corpus.py` | Exit 0 · 166 trang corpus, 483 ví dụ, 225 bài tập Tutor có hướng dẫn |
| Kiểm thử trực tiếp Chromium trên `localhost:55164` (`verify_v11_live.mjs`) | PASS (0 lỗi console/page): Reading 3A (`p037-s-01` bắt đầu tại `7,51s` sau tiêu đề, `s-02` tại `13,16s`, `s-03` tại `16,59s`), Reading 11B (`p153-s-01` tại `9,11s`, `s-02` tại `13,45s`, `s-03` tại `19,77s` sạch chú thích `"shopping bag"`), nút chuyển nhãn `Đọc từng câu` ↔ `Đọc cả bài`, đếm ngược nghĩa tiếng Việt đúng `15s` |

## Việc còn lại

- Tiếp tục biên soạn dữ liệu tương tự (`*-spatial.json` + `vocab-*.mp3`) cho các đầu sách còn lại (*Reading Explorer 2–4*, *Cambridge Starters → PET*) khi cần triển khai.
