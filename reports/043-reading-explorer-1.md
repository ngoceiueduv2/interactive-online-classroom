# Reading Explorer 1, Third Edition · Bản local v4

Gói `reading-explorer-1/v4` mở đủ 176 trang và 54 mốc mục lục. Bản Student Book Level 1 trong thư mục tải về có ảnh 1.720 × 2.200 px. PDF 208 trang có ảnh lớn hơn và thuộc Level 3. Nguồn Level 1 khớp bộ audio và Teacher’s Guide. [Nguồn và cách gắn sách](../docs/reading-explorer-1-plan.md)

## Độ phủ

- 95 trang có trường tương tác. Có 624 trường, gồm 274 trường chọn một, 24 nhóm chọn nhiều cho 12 phần Vocabulary Review, 322 ô văn bản và 4 ô nhập số.
- 125 nhóm có nút **Kiểm tra**, bao gồm Reading Comprehension A của cả 24 phần đọc. Phiếu chấm có 540 trường đáp án cố định và 60 trường có tiêu chí để giáo viên nhận xét. Hai mục gắn nhãn cá heo có đáp án trong màn hình chấm của giáo viên vì hình trải qua hai trang.
- Danh mục biên soạn local ghi 114 mục vẫn làm trên phần in hoặc cần đối chiếu thêm tọa độ, đáp án. Warm Up và các mục Critical Thinking còn lại dùng thảo luận, bút hoặc ghi chú. Các trang bài Video có trong sách. Giáo viên mở MP4 từ thư mục nguồn khi dạy.

## Kiểm thử

- `scripts/pack_lesson.py` và `scripts/audit_lesson_pack.py` kết thúc với mã 0 cho v4. SHA-256 của 176 JPEG và 24 MP3 trùng với tài sản nguồn. Gói nội dung nặng 174,0 MB, trang lớn nhất 1,68 MB.
- `node .local/reading-explorer-1/run-qa.cjs 4` kết thúc với mã 0. Hai phiên Chrome 158 trên Windows dùng MariaDB thử nghiệm và thiết bị giả mở đủ 176 ảnh, đồng bộ 54 lượt chọn mục lục, phát/dừng bài đọc và đọc thời lượng của 24 MP3. Lần mở đầu tải trang hiện tại và hai trang kế. Lượt duyệt sách mất 8,1 giây, độ trễ nhảy mục lục p95 là 123 ms trên máy local. Có 0 lỗi tải tài sản.
- Thử đáp án đúng, sai và bỏ trống, sửa sau khi chấm, Tab qua ô điền, đánh dấu Vocabulary Review, nhập câu mở và tải lại để kiểm tra bài đã lưu. Có ảnh đối chiếu ở **Vừa trang**, **Vừa chiều ngang** và **200%** cho trang 12. Bốn yêu cầu tìm phiếu chấm và tài liệu biên soạn dưới đường dẫn nội dung trả 404.
- Lượt chạy Playwright mặc định thiếu máy chủ và tài khoản thử nghiệm. Sau khi cấu hình app local, `node .local/reading-explorer-1/run-qa.cjs --suite` chạy đạt 8/8 bài hồi quy được chọn về trình đọc, bộ nhớ đệm, audio, chấm bài và phục vụ học liệu. `dotnet build src/server/ILW.Api/ILW.Api.csproj --no-restore`, `scripts/check_project.py` và `scripts/generate_lesson_fixture.py --check` đều trả mã 0.
- Kết quả đo và ảnh ở `.local/reading-explorer-1/runtime/`. Danh mục bài, layout, gói sách và phiếu chấm nằm trong `.local/reading-explorer-1/`. Phạm vi nghiệm thu là lớp thử local với học liệu này và dữ liệu làm bài giả.
