# Chuẩn hóa sách và bài tập

Mỗi bản sách là một gói phiên bản bất biến có `manifest.json`. Manifest liệt kê mục lục, từng trang và các track MP3. Mỗi trang dùng một PDF hoặc một ảnh JPEG, PNG, WebP hay SVG, kèm một JSON cho ô nhập, vùng chọn và nút **Kiểm tra**. Dùng ID ổn định cho mỗi trang, trường và bài. Tọa độ đo theo phần trang thực tế từ góc trên bên trái, trong khoảng 0–1. [Schema manifest](../../contracts/schemas/lesson-manifest.schema.json) · [Schema tương tác](../../contracts/schemas/page-metadata.schema.json)

1. Lấy trang, mục lục, track và ảnh đáp án từ nguồn đã có. Lập `layout.json`. `pages[].sourcePage` là thứ tự trong nguồn, `label` là số in. Mỗi mục trong `sections` có `id`, `label` và `sourcePage` của trang bắt đầu.
2. Để agent soạn metadata, cung cấp trang nguồn, ảnh đáp án gắn với bài và kích thước gốc. Yêu cầu đề xuất `fields`, `exercises` và vùng nghe trên ảnh. Giữ thể loại bài đúng với sách. Chỉ gắn đáp án cố định khi đối chiếu được; bài nói, bài mở và thao tác cần giáo viên quan sát dùng tiêu chí hoặc nhận xét.
3. Duyệt vị trí, trạng thái lấy nét và chấm điểm theo [quy tắc biên soạn](book-authoring-rules.md). Với audio, đối chiếu số in cạnh tai nghe và dùng lại một ID clip khi xuất hiện ở nhiều vị trí. Đặt `fieldIds` trên từng bài có nút **Kiểm tra**. Phiếu chấm dùng cùng ID trường và nằm ngoài thư mục nội dung phục vụ web.
4. Đóng gói phiên bản mới, chạy kiểm tra metadata và đọc báo cáo độ phủ theo mục. Mở lớp thử với hai link, làm một đáp án đúng, một đáp án sai, sửa đáp án và kiểm tra lại. Thử nhảy chương cùng giáo viên và giữ bài làm cũ ở phiên bản đã gắn trước đó.

```powershell
.venv/Scripts/python.exe scripts/pack_lesson.py --source .local/new-book/pages --layout .local/new-book/layout.json --output .local/book-content --audio-source .local/new-book/audio --keep-images
.venv/Scripts/python.exe scripts/audit_lesson_pack.py --manifest .local/book-content/book-id/v1/manifest.json --rubric .local/private-rubrics/book-id/v1.json
```

Với clip bài học, khai báo `pages[].video` trong layout và truyền `--video-source` đến thư mục các MP4 có tên trùng `file`. Báo cáo đóng gói đếm clip riêng với MP3. Nếu đề mục có `hasStudyHint`, lưu gợi ý song ngữ cạnh phiếu chấm bằng tên `v1.hints.json` cho bản `v1` để script audit đối chiếu từng bài.

Với nguồn PDF, truyền đường dẫn PDF vào `--source` và bỏ `--keep-images`. Với ảnh, `sourceFile` chọn tên tệp trong thư mục nguồn; mặc định là số trang kèm `.jpg`. `audit_lesson_pack.py` kiểm tra toàn bộ tệp, báo tổng trang, MP3, ô tương tác và số bài kiểm tra theo mục lục. Mọi bài có nút kiểm tra phải có phiếu chấm cho đủ các trường đã khai báo. [Ví dụ dữ liệu tổng hợp có hai bài kiểm tra](../../contracts/examples/lesson-002/v2/page-001.json)
