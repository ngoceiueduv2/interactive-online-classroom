# Chuyển đổi Reading Explorer 1, Third Edition

Gói dùng schema và trình đọc đã dùng cho KET. ID sách là `reading-explorer-1`. Giữ thứ tự nguồn `p001`–`p176`, nhãn theo trang in, JPEG nguyên bản và một JSON tương tác mỗi trang. Track bài đọc dùng ID theo Unit và phần A/B. Phiếu chấm, bản OCR và tài liệu nguồn ở thư mục local. [Quy tắc biên soạn](book-authoring-rules.md) · [Đóng gói và kiểm tra](book-package-workflow.md)

## Nguồn

- **Student Book Level 1** có 176 trang, dùng ảnh JPEG 1.720 × 2.200 px. Đây là bản trùng với bộ đáp án, audio và video Level 1. Tên tệp ghi tác giả khác với trang bản quyền. Dùng thông tin trên trang bản quyền và ISBN 9780357116258 để định danh. [Danh mục Cengage](https://www.cengage.com/c/reading-explorer-1-3e-bohlke-douglas/9780357116258/)
- **Student Book Level 3** có 208 trang, ảnh 2.189 × 2.800 px. Gói này dùng nội dung Level 1.
- **KEY** có 72 trang và lớp văn bản, dùng để đối chiếu theo Unit, phần A/B, chuyên mục và số câu. Thư mục video có 12 MP4, 12 tệp lời thoại và hai danh sách từ vựng. Bản v7 gắn 12 MP4 vào đúng phần Video trong sách.

## Rà và nghiệm thu từng Unit

V4 là bản nền có đủ trang, mục lục và audio. Mỗi đợt chỉ biên soạn một Unit. Khi Unit đạt tiêu chí, ghi kết quả rồi chuyển sang Unit kế. Trang đầu và phần tham chiếu được rà khi nghiệm thu bản trọn sách. [Bằng chứng bản nền v4](../reports/043-reading-explorer-1.md)

| Đợt | Trang nguồn | Trạng thái |
|---|---|---|
| Unit 1 · Amazing Animals | p007–p020 | Đã nghiệm thu riêng · `reading-explorer-1-unit-01/v1` |
| Unit 2 · Travel and Adventure | p021–p034 | Đã nghiệm thu riêng · `reading-explorer-1-unit-02/v2` |
| Unit 3 · The Power of Music | p035–p048 | Đã nghiệm thu riêng · `reading-explorer-1-unit-03/v2` |
| Unit 4 · Into Space | p049–p062 | Đã nghiệm thu riêng · `reading-explorer-1-unit-04/v2` |
| Unit 5 · City Life | p063–p076 | Đã nghiệm thu riêng · `reading-explorer-1-unit-05/v1` |
| Unit 6 · Backyard Discoveries | p077–p090 | Đã nghiệm thu riêng · `reading-explorer-1-unit-06/v2` |
| Unit 7 · When Dinosaurs Ruled | p091–p104 | Đã nghiệm thu riêng · `reading-explorer-1-unit-07/v1` |
| Unit 8 · Stories and Storytellers | p105–p116 | Đã nghiệm thu riêng · `reading-explorer-1-unit-08/v2` |
| Unit 9 · Unusual Jobs | p117–p130 | Đã nghiệm thu riêng · `reading-explorer-1-unit-09/v2` |
| Unit 10 · Uncovering the Past | p131–p144 | Đã nghiệm thu riêng · `reading-explorer-1-unit-10/v1` |
| Unit 11 · Plastic Planet | p145–p158 | Đã nghiệm thu riêng · `reading-explorer-1-unit-11/v2` |
| Unit 12 · Vanished! | p159–p172 | Đã nghiệm thu riêng · `reading-explorer-1-unit-12/v1` |
| Bản trọn sách | p001–p176 | Đã nghiệm thu local · `reading-explorer-1/v5` |

1. Rà từng trang, từ Warm Up đến Vocabulary Review. Đối chiếu hướng dẫn, câu, đáp án Teacher’s Guide, vùng bấm và audio A/B. Ghi cách làm cho từng mục.
2. Sửa metadata và phiếu chấm của Unit. Giữ ID của trường có cùng ý nghĩa. Dùng bút, ghi chú hoặc nhận xét cho bài nối, đánh dấu trên đoạn đọc hay thảo luận khi phù hợp. Chỉ đưa nút **Kiểm tra** vào bài có đủ đáp án và vùng nhập đã xác nhận.
3. Đóng gói và kiểm tra riêng Unit. Mở từng trang trong lớp Chrome hai vai trò, thử hai track, đáp án đúng, sai và trống, sửa sau khi chấm và mở lại bài đã lưu. Xem vị trí trường ở Vừa trang, Vừa chiều ngang và 200%. Ghi kết quả, số trường và các mục làm cùng giáo viên.
4. Tích hợp metadata đã duyệt sau khi hoàn thành cả 12 Unit. Đối chiếu mục lục, trang tham chiếu, toàn bộ tệp và màn hình chấm của bản trọn sách.

## Bản tương tác trọn sách v11 (căn khớp lời đọc Whisper `small.en`, Audio Taskbar & tra 240 từ)

Gói `v11` được dựng từ nền `v9` (giữ nguyên toàn bộ 176 trang ảnh, 24 track bài đọc, 12 video Unit, 882 ô bài tập, 858 mục chấm, 166 trang corpus và 225 hướng dẫn bài tập Tutor) và căn khớp chính xác từng câu bằng mô hình nhận dạng giọng nói **OpenAI Whisper (`faster-whisper` `small.en`, mốc thời gian từng từ)** kết hợp biên độ im lặng 10 ms cho cả 12 Unit / 24 bài đọc (`1A`–`12B`):

- **35 trang bài đọc** (`pNNN-spatial.json` đạt `tutor-spatial-page.schema.json`, 0 vùng cùng loại chồng lấn): **626 câu** đã căn mốc `[startSec, endSec]` theo lời đọc thực tế (**median F1 = 1,000** trên cả 24/24 bài, 0 câu F1 < 0,65, tự bỏ qua phần bản quyền/tiêu đề đầu track, không tách nhầm tại dấu `—` và lọc sạch chú thích ảnh lề bên), **120 phân đoạn** (`segments`) trên Top Audio Taskbar, và `spanPageIds` cho toàn bộ **11 bài đọc trải 2 trang** (`1B`, `2A`, `3A`, `4A`, `5A`, `6A`, `7A`, `9A`, `10A`, `11A`, `12A`; sửa trang đọc `8A` về đúng `p106` và tách hai trang đồ họa không đọc chữ `p015`, `p147`).
- **240/240 từ vựng mục tiêu** (10 từ/bài × 24 bài): mỗi từ có tệp phát âm tách riêng `vocab-<slug>.mp3` (đã kiểm chứng giải mã Chromium Web Audio `0,67s–1,42s`, 0 lỗi) và mục giải nghĩa chuẩn bị sẵn (nghĩa tiếng Anh A2–B1, câu ví dụ song song không lộ đáp án bài tập, phiên âm IPA, từ loại và nghĩa tiếng Việt mở sau thời gian chờ mặc định `15s`) gộp trong `v11.corpus.json` (`171,2 KiB` ≤ giới hạn `256 KiB`).
- **Đường dẫn chép lên máy chủ** (giữ nguyên `v9` song song với `v11` theo ADR-025):
  - Nội dung công khai: chép `.local/reading-explorer-1/lesson-content/reading-explorer-1/v11/` vào `<Content__Root>/reading-explorer-1/v11/`.
  - Phiếu chấm & dữ liệu Tutor/tra từ bảo mật: chép `v11.json`, `v11.hints.json`, `v11.corpus.json`, `v11.tutor.json` từ `.local/reading-explorer-1/private-rubrics/reading-explorer-1/` vào `<Content__RubricRoot>/reading-explorer-1/`.
  - Trong quản trị lớp học, chọn **Reading Explorer 1 · Third Edition · Bản tương tác v11** và bấm **Gắn tài liệu**.

## Gắn bản v7 vào lớp local

Gói v7 ở `.local/reading-explorer-1/lesson-content/reading-explorer-1/v7/`. Chép vào `<Content__Root>/reading-explorer-1/v7/`. Chép `v7.json`, `v7.hints.json`, `v7.corpus.json` và `v7.tutor.json` từ thư mục phiếu chấm local vào `<Content__RubricRoot>/reading-explorer-1/`. Trong quản trị, gắn **Reading Explorer 1 · Third Edition · Bản tương tác v7**. V7 là tài liệu mới có bài làm riêng.

Chọn **Video · Unit 1** trong mục lục và bấm **Video** để mở *A Chameleon's Colors*. Có thể để cửa sổ phát mở khi trả lời các ô trên trang. Bài 10B có gợi ý về cách phân loại khi học sinh học một mình. Tổng dung lượng 12 MP4 là khoảng 531 MiB. Trình đọc chỉ yêu cầu video khi phát clip đã chọn.

Unit 1 có mục tiêu và đoạn đọc diễn giải ở 14 trang p007–p020, 28 ví dụ từ vựng và ngữ pháp, hướng dẫn cho 24 cụm bài và ba câu vận dụng. Dữ liệu Tutor nằm trong hai tệp riêng cạnh phiếu chấm. Khi tự học, mở **Tutor → Sau kiểm tra** để xem đáp án sau khi lưu đủ câu trả lời và bấm **Kiểm tra** ở bài đó.

## Bản v6

Gói nằm trong `.local/reading-explorer-1/lesson-content/reading-explorer-1/v6/`. Chép thư mục phiên bản vào `<Content__Root>/reading-explorer-1/v6/`. Chép phiếu chấm từ `.local/reading-explorer-1/private-rubrics/reading-explorer-1/v6.json` vào `<Content__RubricRoot>/reading-explorer-1/v6.json`. Thư mục phiếu chấm nằm ngoài web root và cây nội dung.

Trong quản trị, mở **Quản lý link → Tài liệu của lớp**, chọn **Reading Explorer 1 · Third Edition · Bản tương tác v6** và bấm **Gắn tài liệu**. Mỗi phiên bản và mỗi gói Unit có phần bài làm riêng. Mục lục hiển thị phần chứa trang hiện tại và có lối vào từng Unit, từng phần đọc A/B và Video. Audio bài đọc nằm ở thanh đầu trang mở đầu phần đọc. Giáo viên mở MP4 từ thư mục nguồn khi dạy. [Nghiệm thu từng Unit](../reports/044-reading-explorer-1-units.md) · [Kiểm thử chấm bài v6](../reports/045-reading-explorer-1-checks.md)

Bài 10B nhận chữ cái hoặc cụm từ trong các lựa chọn in, cách nhau bằng dấu phẩy hay xuống dòng. Một cột được tính đúng khi đủ các mục tương ứng. Bài viết mở hiện **GV** sau khi học sinh nhấn **Kiểm tra**. Giáo viên xem tiêu chí trong **Chấm bài**.

Có thể tái tạo v6 từ `layout-v6.json`, `images/` và `audio/` trong cùng thư mục local. Dùng một thư mục đầu ra mới để giữ phiên bản đã gắn.

```powershell
$book = '.local/reading-explorer-1'
.venv/Scripts/python.exe scripts/pack_lesson.py --source "$book/images" --layout "$book/layout-v6.json" --audio-source "$book/audio" --keep-images --output "$book/rebuild"
.venv/Scripts/python.exe scripts/audit_lesson_pack.py --manifest "$book/rebuild/reading-explorer-1/v6/manifest.json" --rubric "$book/private-rubrics/reading-explorer-1/v6.json"
```
