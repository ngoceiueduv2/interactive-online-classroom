# Duyệt Tutor theo câu và chuyển đổi Unit 3–6

Đợt này dùng nguyên schema v1 và chuẩn bị bốn phiên bản nội dung cục bộ mới. Các phiên bản đã gắn trong lớp nằm ở thư mục riêng tương ứng. [Kế hoạch](../docs/book-tutor-upgrade-plan.md) · [Báo cáo gói nền](054-four-book-tutor-pilot.md)

## KET và Reading Explorer 1

- **KET v13** có 5 cụm được đọc lại theo câu ở Unit 1–2 và 17 câu vận dụng trong toàn sách. Sửa đáp án câu 9 trong bài 3 trang in 10 từ `is` sang `are` vì chủ ngữ gồm hai người. Hướng dẫn đọc trang 12 phân biệt lời của nhân vật với thông tin về bạn hoặc người thân. Hướng dẫn ngữ pháp phân biệt `be` với động từ thường, vị trí trạng từ tần suất và câu trả lời ngắn với `have got`.
- **Reading Explorer 1 v9** có 6 cụm được rà lại, gồm bài đọc về cá heo, hành trình xe đạp, Vanuatu, quét chi tiết và bài phản hồi video. Phần sau kiểm tra nêu đoạn chứa dẫn chứng hoặc giải thích phân biệt False và Not Given. Tổng cộng có 26 câu vận dụng. Bài phản hồi mở dùng tiêu chí nhận xét.

## Fun for Movers và Fun for Flyers

| Unit | Movers v4 | Flyers v6 |
| --- | --- | --- |
| 3 | Đọc và điền từ, viết ý kiến về động vật, nghe tô với track 03C. | Đọc hình, viết về sân bay theo tiêu chí, nghe tô với track 03E. |
| 4 | Đọc tìm chi tiết về diễn viên và mở audio 04C ở vị trí Play. | Điền email, nghe ghi tên với tiêu chí nhận xét, mở đúng hai track 04B và 04E. |
| 5 | Gọi tên trang phục, điền theo công dụng và mô tả tranh. | Nhận diện động vật, điền ngữ pháp trong bài khủng long và luyện cụm giới từ. |
| 6 | Gọi tên bộ phận từ định nghĩa. Bài nghe chỉ và nghe tô cần bổ sung track. | Gọi tên đồ dùng. Bài nghe 06B có ô nhập chữ cái và tiêu chí để giáo viên xác nhận. |

Movers thêm 39 ô và có tổng 96 ô trong 15 cụm. Flyers thêm 54 ô và có tổng 81 ô trong 14 cụm. Trong 93 ô mới, 69 ô chấm tự động theo nguồn đã đối chiếu và 24 ô có tiêu chí nhận xét. Các bài nối, tô, trò chơi và luyện nói vẫn dùng bút hoặc hoạt động cùng giáo viên. Hai bài nghe của Movers ở trang in 16–17 thiếu track tương ứng trong 30 tệp cục bộ. Các bài cần kiểm tra lời thoại dùng tiêu chí giáo viên cho đến khi có nguồn xác nhận. [Danh mục ấn bản và audio](https://www.cambridge.org/it/files/1515/8098/4251/Experts_Together_Cat_2020_08_Interactive.pdf#page=10)

## Nghiệm thu cục bộ

- `scripts/audit_lesson_pack.py` và `scripts/tutor_corpus.py` kiểm tra phiên bản, độ phủ rubric, khóa trường, corpus, kỹ năng, hướng dẫn và kích thước. So sánh SHA-256 xác nhận 840 tệp ảnh, MP3 và MP4 giữ đúng nội dung của các bản trước. KET và Reading Explorer giữ số trang, bài và trường. Các tệp private nằm cạnh rubric bên ngoài thư mục nội dung web.
- `check-followup.cjs` trong `.local/book-tutor-20261206` chạy Chrome và MariaDB cô lập ở cổng 5164. Kiểm tra bốn bản mới nhất, 605 trang theo manifest, 1.445 URL tài nguyên, Tutor và khóa quyền khi giáo viên vào. KET trả sai với `is` và đúng với `are`. Reading Explorer khóa lời giải trước kiểm tra, mở dẫn chứng sau khi điền đủ, rồi chấm câu vận dụng. Unit 3–6 của Movers và Flyers đều có ca chấm thật trong trình duyệt. Hai nút Kiểm tra của Flyers được dời để chữ in đọc được ở chế độ Vừa trang.
- Bằng chứng nằm ở `.local/book-tutor-20261206/followup-browser-results.json` và ảnh theo từng trang trong `.local/book-tutor-20261206/intake`. Nội dung sách và các liên kết lớp thử lưu ở máy local.

Tiếp tục duyệt sâu KET và Reading Explorer từ Unit 3. Movers còn 44 Unit và Flyers còn 50 Unit cần biên soạn tương tác từ Unit 7. Các đợt tiếp tục dùng cùng cổng kiểm tra theo từng Unit.
