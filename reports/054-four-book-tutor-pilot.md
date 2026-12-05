# Nâng cấp Tutor và thử bốn sách

KET v11 và Reading Explorer 1 v7 vượt qua kiểm tra schema hiện hành. Hai bản thử v12 và v8 giữ nguyên schema v1. So sánh theo từng trang cho thấy mục lục, ID, tọa độ và các mục trong phiếu chấm được giữ. SHA-256 trùng cho 259 tài sản KET và 212 tài sản Reading Explorer. [Kế hoạch theo Unit](../docs/book-tutor-upgrade-plan.md)

## Gói thử nghiệm

| Gói | Phạm vi | Dữ liệu Tutor |
| --- | --- | --- |
| KET v12 | 154 trang, 105 MP3, 2.049 ô, 349 cụm kiểm tra | 140 trang có ngữ cảnh, 42 ví dụ từ vựng/ngữ pháp riêng được dùng theo Unit, 349 hướng dẫn kỹ năng, 14 câu vận dụng mới. |
| Reading Explorer 1 v8 | 176 trang, 24 MP3, 12 video, 882 ô, 225 cụm kiểm tra | 166 trang có ngữ cảnh, 72 ví dụ riêng, 225 hướng dẫn, 23 câu vận dụng gồm 3 câu của Unit 1. Kỹ năng Read A/B đối chiếu trang Scope and Sequence. |
| Fun for Movers v3 | 129 trang, mục lục 50 Unit, 30 MP3. Unit 1–2 có 57 ô, gồm 34 ô có đáp án và 23 ô nhận xét thủ công. | Hướng dẫn cho 8 cụm, 8 ví dụ riêng và 3 câu vận dụng. Bài đúng/sai về cá sấu dùng đoạn đọc tham chiếu ngay trong sách. |
| Fun for Flyers v3 | 146 trang, mục lục 56 Unit, 64 MP3. Unit 1–2 có 27 ô, gồm 20 ô có đáp án và 7 ô nhận xét thủ công. | Hướng dẫn cho 5 cụm, 8 ví dụ riêng và 2 câu vận dụng. Bài D và E của Unit 2 dùng chung track đã đối chiếu. |

Mục tiêu và ví dụ ngôn ngữ bám phạm vi sách. Các câu vận dụng dùng tình huống mới. Hướng dẫn ở cấp cụm là chiến lược theo dạng bài. Cần duyệt tiếp dẫn chứng, giải thích theo từng câu và tiêu chí Writing/Speaking trước khi giao như bài đánh giá chính thức. Hai sách Young Learners có trang và media cho toàn bộ sách. Phần tương tác đã biên soạn tới Unit 2. Nguồn local chưa có Teacher’s Book và transcript đầy đủ đã xác nhận đúng ấn bản. Bài nghe cần đối chiếu thêm giữ tiêu chí để giáo viên nhận xét. [Tài liệu giáo viên Movers](https://shop.cambridge.org/english/product/2700183150) · [Tài liệu giáo viên Flyers](https://shop.cambridge.org/english/product/2700183157)

## Kiểm tra và mở bản thử

- Các gói ở `.local/book-tutor-20261206/lesson-content`, các rubric, corpus và hướng dẫn ở `.local/book-tutor-20261206/private-rubrics`. Mã nguồn chỉ theo dõi thay đổi danh mục và kiểm tra. Các tệp Tutor nằm trong giới hạn 256 KiB mỗi tệp. `scripts/audit_lesson_pack.py` và `scripts/tutor_corpus.py` dùng dữ liệu ngoài Git, không chứa bài làm học sinh. [Công cụ kiểm tra](../scripts/tutor_corpus.py)
- `dotnet publish src/server/ILW.Api/ILW.Api.csproj -c Release --no-restore -o .local/book-tutor-20261206/app` tạo bản chạy riêng. Dùng MariaDB thử và Chrome desktop ở loopback `http://localhost:5164`. Danh mục admin chỉ trả bốn bản mới nhất. Đọc rubric hoặc Tutor bằng URL nội dung trả 404.
- Bài kiểm tra tương thích gắn KET v11, lưu một câu tổng hợp, gắn tiếp v12 và mở cả hai trong cùng lớp. V11 còn câu đã lưu, v12 dùng vùng bài làm riêng. Giữ đúng bản cũ trong thư mục nội dung của lớp đã gắn.
- `check-browser.cjs` trong thư mục riêng kiểm tra mở trang, 1.445 URL tài nguyên, Tutor theo ngữ pháp, sổ ôn, phát MP3/MP4, thử câu vận dụng và khóa Tutor khi giáo viên vào lớp. Chrome kiểm tra đáp án đúng, sai và phục hồi sau tải lại ở pilot. Ảnh Unit 2 dùng để chỉnh hai nút **Kiểm tra** ở vùng trống và chạy lại bản mới. Bằng chứng ở `browser-results.json`. Link thử của bốn lớp tổng hợp nằm trong `review-links.local.json` ở cùng thư mục.

Gói hiện để nghiệm thu cục bộ. Phần nội dung Internet cần quyền sử dụng và cổng truy cập theo lớp. Ca này tập trung vào nội dung và Tutor biên soạn. [Quy trình dữ liệu và triển khai](../docs/book-package-workflow.md)
