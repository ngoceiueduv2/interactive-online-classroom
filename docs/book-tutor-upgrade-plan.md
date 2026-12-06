# Nâng cấp bốn sách cho MathBook English

## Thứ tự thực hiện

1. **KET v11 → v12.** Giữ 154 trang và bài đã biên soạn. Duyệt theo Unit 1–14, từng phần ôn, rồi các trang tham chiếu. Ưu tiên gợi ý theo dạng bài A2 Key, ngữ pháp đúng bài, kỹ năng làm bài nghe và đọc, tự rà viết, giáo viên nhận xét nói và viết.
2. **Reading Explorer 1 v7 → v8.** Giữ 176 trang, mục lục, audio, video và bài 10B đã chấm. Giữ nội dung đã duyệt của Unit 1. Duyệt Unit 2–12 theo Read A, Read B, Video và Vocabulary Review. Dùng dẫn chứng đọc, chiến lược suy luận và từ vựng theo ngữ cảnh.
3. **Fun for Movers 4th Edition.** Rà nguồn ảnh và audio hiện có, tạo mục lục từ trang in, đưa Unit 1 qua vòng nghiệm thu rồi làm lần lượt các Unit 2–50. Luyện nhận diện người/vật trong hình, nghe chi tiết, từ vựng A1 và câu ngắn. [Định dạng A1 Movers](https://www.cambridgeenglish.org/exams-and-tests/qualifications/young-learners/paper/movers/format/)
4. **Fun for Flyers 4th Edition.** Tái sử dụng quy trình Movers, duyệt Unit 1 rồi Unit 2–56. Bổ sung kỹ năng A2 như diễn đạt vị trí, kể chuyện theo tranh, đọc ý chính, hỏi đáp và viết có liên kết. [Định dạng A2 Flyers](https://www.cambridgeenglish.org/exams-and-tests/qualifications/young-learners/paper/flyers/format/) · [Ấn bản Fourth Edition](https://shop.cambridge.org/english/family/2100034525)

## Schema và lưu tiến độ

Schema manifest, trang và Tutor hiện đều ở `schemaVersion: 1`. `v11`, `v7` và các bản kế tiếp là phiên bản nội dung. Chạy kiểm tra với schema hiện tại trước khi sửa. Phần nâng cấp chủ yếu nằm trong `vN.corpus.json` và `vN.tutor.json` cạnh rubric. Một tập học dùng đúng phiên bản trang, trường, đáp án và Tutor. Giữ ID của mục có cùng ý nghĩa, tạo phiên bản mới trong thư mục thử. Lớp đã gắn bản cũ tiếp tục dùng đúng bài làm đã lưu. Khi cần chuyển lớp đang học, đánh giá riêng cách giữ tiến độ vì gắn bản mới tạo một tài liệu mới.

## Dữ liệu cần duyệt trong mỗi Unit

| Tư liệu | Mục cần soạn và đối chiếu |
| --- | --- |
| Trang/bài | Mục tiêu cụ thể, phần nào cần đọc/nghe/xem, vị trí tham chiếu, bài chấm tự động, bài giáo viên nhận xét và bài luyện cùng giáo viên. |
| Từ vựng và ngữ pháp | Nghĩa trong ngữ cảnh, ví dụ tiếng Anh tự biên soạn, giải thích tiếng Việt, cặp mẫu dễ nhầm và câu thử phù hợp trình độ. Ưu tiên ví dụ khác với ô học sinh đang làm. |
| Gợi ý | Một bước tìm bằng chứng hoặc áp dụng quy tắc trước khi chấm. Lời giải giải thích lý do, mở sau khi hoàn thành và kiểm tra phiên bản câu trả lời đang lưu. |
| Vận dụng | Đề mới ngắn đo cùng kỹ năng, lựa chọn phân biệt được, một đáp án đúng có giải thích. Bài mở dùng tiêu chí do giáo viên xem xét. |
| Đánh giá | Nhãn kỹ năng nhất quán giữa các Unit; tổng kết dựa trên bài đã lưu và mẫu số, tách tự làm, sau trợ giúp và vận dụng. Mẫu ít thì chỉ diễn giải ca đã thấy. |

Lưu nguồn đối chiếu, phạm vi rà và kết quả theo từng Unit trong hồ sơ riêng. Phân biệt gợi ý ở mức kỹ năng với một lời giải theo từng câu. Dữ liệu đọc nên là diễn giải ngắn hoặc ví dụ tự biên soạn. Đáp án và corpus riêng nằm ngoài web root. Không tải ảnh sách, lời thoại đầy đủ hoặc bài làm học sinh lên nhà cung cấp. Luồng cho trẻ dùng Tutor biên soạn. [Thiết kế Tutor](english-tutor-design.md) · [Điều khoản Gemini](https://aistudio.google.com/docs/terms#age-requirements)

## Cổng kiểm tra từng Unit

1. Rà thứ tự trang, số in, phạm vi bài, nguồn đáp án và track. Đối chiếu hình ở 100% và 200%. Với bài nối, tô, chỉ tranh và nói, giữ thao tác in trên sách và dùng bút hoặc giáo viên nếu thiếu dữ liệu để chấm.
2. Chạy `scripts/audit_lesson_pack.py` và `scripts/tutor_corpus.py`. Kiểm tra danh mục kỹ năng, đủ liên kết trang/bài/trường, đáp án chuẩn và giới hạn kích thước file của runtime. Thiếu nguồn thì ghi rõ trong hồ sơ và để giáo viên nhận xét.
3. Dùng lớp MariaDB tổng hợp với hai ngữ cảnh Chrome. Thử mở trang, chuyển mục lục, file audio/video theo yêu cầu, trả lời đúng/sai/trống, chấm và mở lại sau reload. Thử khóa Tutor khi ghế giáo viên đang mở hoặc còn được giữ để nối lại.
4. Ghi bằng chứng của Unit rồi mới chuyển sang Unit kế. Duyệt sách bằng thư mục local riêng. Chỉ đưa các gói thương mại lên host Internet khi quyền sử dụng và cách giới hạn tệp theo lớp đã được xác nhận.

## Nguồn và công việc riêng cho Movers/Flyers

- Hai thư mục nguồn nằm dưới `D:/EIU/KETPET_Extensions`. Movers có 129 ảnh và 30 MP3, Flyers có 146 ảnh và 64 MP3. Lấy trang và audio từ file local. Dùng mục lục in cùng dữ liệu `pageAnnos` để ánh xạ nhãn trang và vị trí Play. Đối chiếu trên ảnh vì số trang trong bảng Markdown cũ có thể vượt tổng số ảnh. Hai biến thể của thông tin nguồn được đọc như dữ liệu, không chạy JavaScript của sách.
- Dùng mục lục theo Unit và ID `p001` trở đi. Giữ cùng ID track khi một MP3 được dùng lại. Tệp audio còn thiếu được ghi đến từng Unit. Student’s Book và MP3 hỗ trợ biên soạn, còn những bài cần đáp án ngoài nguồn phải được rà trước khi thêm chấm tự động.
- Danh mục quản trị chỉ nhận bản mới nhất hợp lệ của bốn dòng sách khi thư mục tương ứng đã được cài. Kiểm thử gắn sách bằng lớp tổng hợp. Dùng ZIP website riêng cho mã, giữ tài sản nguồn và phiếu chấm ngoài Git. [Quy trình đóng gói](book-package-workflow.md) · [Quy tắc biên soạn](book-authoring-rules.md)

## Kết quả và đợt tiếp theo

| Sách | Bản thử local | Việc tiếp theo |
| --- | --- | --- |
| KET | `v13` giữ độ phủ toàn sách ở v12, bổ sung giải thích cụ thể cho 5 cụm Unit 1–2 và sửa đáp án một câu hiện tại đơn. | Duyệt sâu từng đợt, đi tiếp Unit 3 rồi các Unit sau. Duyệt Writing/Speaking với giáo viên. |
| Reading Explorer 1 | `v9` giữ độ phủ v8 và bổ sung dẫn chứng hoặc tiêu chí cho 6 cụm Unit 1–2. | Duyệt sâu từ Unit 3, đối chiếu video và bài vận dụng theo từng kỹ năng. |
| Fun for Movers | `v5` đọc đủ 50 Unit. Đã biên soạn các bài được đối chiếu trong Unit 1–8. | Tiếp tục từ Unit 9. Hai hoạt động nghe Unit 6 và bài nghe Unit 8B cần tìm lại track. Đối chiếu Teacher’s Book hoặc lời thoại trước khi thêm chấm tự động bài nghe. [Teacher’s Book](https://shop.cambridge.org/english/product/2700183150) |
| Fun for Flyers | `v7` đọc đủ 56 Unit. Đã biên soạn các bài được đối chiếu trong Unit 1–8. | Tiếp tục từ Unit 9. Rà bài kể chuyện, nối tranh và bài nghe theo hướng dẫn chính thức. [Teacher’s Book](https://shop.cambridge.org/english/product/2700183157) |

Bắt đầu mỗi Unit Movers/Flyers với hai trang chính và trang Pairwork nếu Unit tham chiếu tới đó. Đợt kế tiếp bắt đầu với Unit 9, trang in 22–23 của mỗi sách. Trong từng đợt, hoàn thành các mục đã có nguồn của Movers rồi áp dụng kết quả rà cho Flyers. Ghi từng hoạt động dùng bút, làm cùng giáo viên hoặc chờ đối chiếu audio. [Báo cáo bản đầu](../reports/054-four-book-tutor-pilot.md) · [Unit 3–6 và vòng duyệt Tutor](../reports/055-book-unit-followup.md) · [Unit 7–8](../reports/056-open-tasks-and-books.md)
