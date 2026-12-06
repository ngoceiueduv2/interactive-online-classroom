# Rà tiến độ và chuyển đổi tiếp Unit 7–8

Đợt này rà 11 mục `in_progress`. Năm mục ghi hình đạt trên gói thử HTTPS với Drive thật. Bốn mục còn phụ thuộc môi trường hoặc nhà cung cấp. Hai mục chuyển đổi sách tiếp tục qua Unit 7–8. Nghiệm thu bản ghi trên host đích có mục riêng ILW-062. [Hàng đợi](../planning/tasks.json)

| Mục | Kết quả và điều kiện còn lại |
| --- | --- |
| ILW-009, ILW-010, ILW-015 | Sáu ca Chrome Windows đạt gồm mức âm, đổi thiết bị, luân phiên chia sẻ, tranh quyền, phục hồi sau hủy và Chrome từ chối chia sẻ tab thật. CI đã thử TURN xác thực với coturn. Còn ma trận mic và màn hình vật lý, hai thiết bị Chrome trên mạng độc lập, kết nối trực tiếp và cưỡng bức TURN khi giới hạn uplink. [Bằng chứng media](036-g1-media-evidence.md) |
| ILW-048 | `TutorProviderProbe` đạt với dữ liệu tổng hợp, gồm mặc định tắt, xử lý quota, header và phản hồi. Tutor biên soạn hoạt động cho học sinh. Cấu hình Gemini Developer API dành cho đối tượng từ 18 tuổi và điều khoản giới hạn ứng dụng có khả năng được người dưới 18 tuổi truy cập. Nhánh provider thật chờ lựa chọn phù hợp với đối tượng. [Điều khoản Gemini](https://aistudio.google.com/docs/terms#age-requirements) |
| ILW-051–055 | Chrome trên bản Production chạy HTTPS cô lập, MariaDB riêng và Drive thật. Tải hai đoạn, phục hồi checkpoint sau F5, phát qua Range, phân quyền xem và thu hồi. Ca Playwright đạt trong 16,2 giây. Dùng bằng chứng giả lập sẵn có cho biên hết hạn và dọn file. [Kiểm thử Drive thật](050-google-drive-live-qa.md) · [Ca giới hạn và dọn file](049-google-drive-recording.md) |
| ILW-062 | `english.mathbook.vn` trả 200 tại `/health/live` và 503 tại `/health/ready`. Nghiệm thu IIS/Plesk, MariaDB hiện hữu và OAuth đích cần truy cập cấu hình hiệu lực của host. Các lớp thật chỉ bật ghi sau khi lớp tổng hợp xác nhận màn hình, mic, phục hồi và Range trên host. [Chẩn đoán Plesk](052-safe-plesk-update.md) |

## Unit 7–8 trên bản thử

| Sách | Nội dung đã đối chiếu | Ô mới |
| --- | --- | --- |
| Fun for Movers v5 | Định nghĩa về thời tiết, ghép câu với số hình, so sánh nhất và điền từ theo đoạn về động vật. Hai nút Play đặt tại ký hiệu gốc của 07C và 07F. | 18 gồm 17 chấm theo đáp án và 1 có tiêu chí nhận xét. |
| Fun for Flyers v7 | Động từ giao tiếp, hoàn thành truyện và chọn tiêu đề, môn học, từ loại, viết theo tiêu chí và email. Track 08E mở cạnh bài nghe ghi chú. | 33 gồm 27 chấm theo đáp án và 6 có tiêu chí nhận xét. |

Danh mục thử nghiệm có KET v13, Reading Explorer 1 v9, Movers v5 và Flyers v7. `scripts/audit_lesson_pack.py` và `scripts/tutor_corpus.py` kiểm tra các bản sách và rubric riêng. `check-status-batch.cjs` trong thư mục thử chạy Chrome hai vai trò, xác nhận gắn sách, truy cập 1.445 URL tài nguyên trên 605 trang, chấm bài ở mỗi Unit mới, nghe MP3 và khóa Tutor khi giáo viên vào lớp. Các bài nghe có tiêu chí nhận xét khi chưa xác minh được đáp án. [Kế hoạch sách](../docs/book-tutor-upgrade-plan.md)

`scripts/check_project.py` xác nhận schema, liên kết tài liệu và 62 đầu việc. Chín ca trong `test_lesson_pilot.py` đạt.
