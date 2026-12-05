# Chuyển đổi Reading Explorer 1, Third Edition

Gói dùng schema và trình đọc đã dùng cho KET. ID sách là `reading-explorer-1`. Giữ thứ tự nguồn `p001`–`p176`, nhãn theo trang in, JPEG nguyên bản và một JSON tương tác mỗi trang. Track bài đọc dùng ID theo Unit và phần A/B. Phiếu chấm, bản OCR và tài liệu nguồn ở thư mục local. [Quy tắc biên soạn](book-authoring-rules.md) · [Đóng gói và kiểm tra](book-package-workflow.md)

## Nguồn

- **Student Book Level 1** có 176 trang, dùng ảnh JPEG 1.720 × 2.200 px. Đây là bản trùng với bộ đáp án, audio và video Level 1. Tên tệp ghi tác giả khác với trang bản quyền. Dùng thông tin trên trang bản quyền và ISBN 9780357116258 để định danh. [Danh mục Cengage](https://www.cengage.com/c/reading-explorer-1-3e-bohlke-douglas/9780357116258/)
- **Student Book Level 3** có 208 trang, ảnh 2.189 × 2.800 px. Gói này dùng nội dung Level 1.
- **KEY** có 72 trang và lớp văn bản, dùng để đối chiếu theo Unit, phần A/B, chuyên mục và số câu. Thư mục video có 12 MP4, 12 tệp lời thoại và hai danh sách từ vựng. Lớp học dùng các trang bài Video trong sách và có thể mở video từ nguồn local khi dạy. Schema hiện tại phục vụ MP3 theo trang.

## Thứ tự thực hiện

| Đợt | Phạm vi | Kết quả bản local |
|---|---|---|
| Nguồn và bản đọc | Trang 1–176, đầu sách, 12 Unit, phần sau sách | 176 JPEG giữ nguyên dữ liệu ảnh, 54 mốc mục lục, 24 MP3 theo phần A/B |
| Mẫu tương tác | Unit 1, trang 7–20 | Bài chọn, điền, gắn nhãn hình, đánh dấu từ vựng và câu hỏi mở theo schema KET |
| Các đợt đơn vị | Unit 2–4, 5–7, 8–10 và 11–12 | Bài Reading Comprehension A ở cả 24 phần đọc. Bài khác được thêm trường theo tọa độ và đáp án đối chiếu được. |
| Nghiệm thu | Gói trọn sách trên lớp thử | Đã mở toàn bộ trang, đọc thông tin 24 MP3, thử điều hướng, phát/dừng, chấm, sửa và mở lại bài trên Chrome bằng hai vai trò |

Bài nối, sắp xếp, đánh dấu trên đoạn đọc hoặc hoạt động nhóm có thể dùng bút, ghi chú và nhận xét. Chỉ thêm nút **Kiểm tra** khi đủ đáp án và tọa độ theo từng trường của bài. Danh mục local ghi các mục đang dùng phần in để tiếp tục rà từng Unit. [Nghiệm thu v4](../reports/043-reading-explorer-1.md)

## Gắn bản v4 vào lớp local

Gói nằm trong `.local/reading-explorer-1/lesson-content/reading-explorer-1/v4/`. Chép thư mục phiên bản vào `<Content__Root>/reading-explorer-1/v4/`. Chép phiếu chấm từ `.local/reading-explorer-1/private-rubrics/reading-explorer-1/v4.json` vào `<Content__RubricRoot>/reading-explorer-1/v4.json`. Thư mục phiếu chấm nằm ngoài web root và cây nội dung.

Trong quản trị, mở **Quản lý link → Tài liệu của lớp**, chọn **Reading Explorer 1 · Third Edition · Bản tương tác** phiên bản 4 và bấm **Gắn tài liệu**. Mục lục có lối vào đầu mỗi Unit, từng phần đọc A/B và từng phần Video. Audio bài đọc nằm ở thanh đầu trang mở đầu phần đọc. Các tệp MP4, lời thoại và danh sách từ vựng bổ trợ nằm trong thư mục nguồn.

Có thể tái tạo gói từ `layout.json`, `images/` và `audio/` trong cùng thư mục local. Dùng một thư mục đầu ra mới để giữ phiên bản đã gắn.

```powershell
$book = '.local/reading-explorer-1'
.venv/Scripts/python.exe scripts/pack_lesson.py --source "$book/images" --layout "$book/layout.json" --audio-source "$book/audio" --keep-images --output "$book/rebuild"
.venv/Scripts/python.exe scripts/audit_lesson_pack.py --manifest "$book/rebuild/reading-explorer-1/v4/manifest.json" --rubric "$book/private-rubrics/reading-explorer-1/v4.json"
```
