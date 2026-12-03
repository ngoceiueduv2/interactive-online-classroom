# Kế hoạch chuyển KET thành tài liệu học chính thức

Bản nền `ket-student-book/v3` có 154 trang, 14 Unit, 7 bài ôn tập, 32 điểm mục lục, 105 MP3 và 128 vị trí Play. Đã có 46 trường và 7 nút kiểm tra trên trang in 8–10. Đích của kế hoạch là một bản trọn sách đã duyệt, trong đó mỗi bài có cách làm rõ ràng và phần chấm phù hợp với nguồn. [Báo cáo bản nền](../reports/025-ket-exercise-and-book-pilot.md)

Đã rà **154/154 trang**. Bản chính thức `ket-student-book/v11` có đủ 14 Unit, bảy phần ôn tập và các phần tham chiếu. Bản này có 2.049 trường trả lời, 349 nút **Kiểm tra**, 105 MP3, 128 vị trí Play và 32 mốc mục lục. Lớp **KET – Sách trọn bộ** mở bản v11 và có thêm gói riêng cho phần ngữ pháp, viết và nói. [Quản trị local](http://localhost:5108/admin) · [Nghiệm thu trọn sách](../reports/035-ket-complete-book.md)

## Chia đợt theo mục lục

| Task | Phạm vi | Trang nguồn | Điểm mở tư liệu gốc | Trạng thái và bằng chứng |
|---|---|---|---:|---|
| ILW-035 | Quy tắc và mẫu trang in 10 | p011 | — | Hoàn tất · [Kiểm thử](../reports/026-ket-authoring-rules-and-plan.md) |
| ILW-036 | Unit 1–2 và ôn tập, trang in 8–21 | p009–p022 | 63 | Hoàn tất · 73 bài, 199 trường · [Kiểm thử](../reports/027-ket-units-01-02.md) |
| ILW-037 | Unit 3–4 và ôn tập, trang in 22–35 | p023–p036 | 80 | Hoàn tất · 84 bài, 227 trường · [Kiểm thử](../reports/028-ket-units-03-04.md) |
| ILW-038 | Unit 5–6 và ôn tập, trang in 36–49 | p037–p050 | 69 | Hoàn tất · 80 bài, 210 trường · [Kiểm thử](../reports/029-ket-units-05-06.md) |
| ILW-039 | Unit 7–8 và ôn tập, trang in 50–63 | p051–p064 | 75 | Hoàn tất · 90 bài, 234 trường · [Kiểm thử](../reports/030-ket-units-07-08.md) |
| ILW-040 | Unit 9–10 và ôn tập, trang in 64–77 | p065–p078 | 67 | Hoàn tất · 81 bài, 195 trường · [Kiểm thử](../reports/031-ket-units-09-10.md) |
| ILW-041 | Unit 11–12 và ôn tập, trang in 78–91 | p079–p092 | 73 | Hoàn tất · 83 bài, 214 trường · [Kiểm thử](../reports/032-ket-units-11-12.md) |
| ILW-042 | Unit 13–14 và ôn tập, trang in 92–105 | p093–p106 | 74 | Hoàn tất · 87 bài, 224 trường · [Kiểm thử](../reports/033-ket-units-13-14.md) |
| ILW-043 | Phần đầu sách, ngữ pháp tham chiếu, từ vựng, Writing bank, Speaking bank và tài liệu bổ sung | p001–p008, p107–p154 | 144 | Hoàn tất · 195 mục, 546 trường · [Kiểm thử](../reports/034-ket-reference-and-banks.md) |
| ILW-034 | Nghiệm thu và chốt một phiên bản trọn sách | p001–p154 | 645 | Hoàn tất · 774 mục, 2.049 trường · [Kiểm thử](../reports/035-ket-complete-book.md) |

Số điểm là thống kê `TAnnoHotSpots` từ bản xuất, dùng để ưu tiên tra cứu. Một điểm có thể mở nhiều ảnh hoặc gắn với một phần của bài. Đợt Unit 1–2 mất khoảng 24 phút từ trích tham chiếu đến hết lượt kiểm trình duyệt. Với tham chiếu đã lập chỉ mục, đợt Unit 3–4 mất khoảng 13 phút từ chuẩn bị ảnh đến hết lượt kiểm cuối. Dùng các mốc này để ước lượng những đợt có khối lượng và loại bài tương tự.

Khi một đợt chuyển sang **Đang biên soạn**, **Đang kiểm thử** hoặc **Hoàn tất**, cập nhật dòng tương ứng và task trong hàng đợi. Khi hoàn tất, ghi mã gói và phiên bản, số trang đã rà, số bài theo từng loại, mục còn dạy với giáo viên và link báo cáo kiểm thử. Tổng độ phủ tính theo danh mục bài trên trang, cùng với số trường và số track của gói.

## Quy trình cho mỗi đợt

1. Lập danh mục theo `pageId`, số bài in và yêu cầu thực tế. Dùng ảnh trang, mục lục, track, vùng nghe đã xác nhận và ảnh lời giải gắn với bài. Phân loại từng mục thành **bài làm và chấm tự động**, **bài làm và giáo viên chấm**, **luyện cùng giáo viên** hoặc **trang đọc/tham chiếu**. Ghi mục thiếu nguồn để đối chiếu lại trong đợt.
2. Biên soạn các trường, nút và phiếu chấm theo quy tắc chung. Giữ kiểu thao tác gốc như điền, chọn, nghe, nói và viết. Duyệt các đáp án và biến thể dựa trên nguồn. Bài cần kiểu tương tác mới có cách làm với giáo viên và được ghi nhận để xem xét trong task riêng.
3. Đóng gói phiên bản dự thảo và chạy kiểm tra độ phủ theo mục lục. Đối chiếu danh mục bài với số bài đã xử lý theo từng loại. Trong Chrome, kiểm tra các trạng thái tương tác và bài nghe theo hai vai trò. Đính kèm ảnh kiểm tra có thể đối chiếu với trang đã duyệt và ghi lại các trang cần sửa trước khi chốt.
4. Tích hợp đợt đã duyệt vào layout trọn sách. Giữ lịch sử thay đổi theo Unit và phiên bản, kèm danh mục bài và phiếu chấm riêng. Thêm phiên bản mới vào lớp thử bằng tính năng gắn tài liệu hiện có. [Quy tắc bố trí](book-authoring-rules.md) · [Quy trình đóng gói](book-package-workflow.md)

## Điều kiện chốt bản chính thức

- Danh mục phủ đủ 154 trang; mọi bài có trạng thái và cách làm. Mục lục, số trang in, vị trí Play và file audio được đối chiếu với nguồn.
- Mọi câu chấm tự động có phiếu chấm đầy đủ. Bài mở, nói và viết có cách nhận xét hoặc tiêu chí phù hợp. Phiếu chấm và tư liệu lời giải được tách khỏi gói phục vụ học sinh.
- Mở được mọi trang. Kiểm tra thao tác ở từng đợt, đồng bộ đổi trang và nghe ở lớp hai vai trò, lưu và mở lại bài làm, chấm và sửa đáp án. Rà các trạng thái hiển thị tại **Vừa trang**, **Vừa chiều ngang** và **200%**.
- Công bố phiên bản gói, phạm vi, số trường và bài mỗi loại, các trường hợp dạy với giáo viên và kết quả kiểm thử. Gắn bản chính thức cho lớp mới khi đợt nội dung được duyệt; lớp đang học tiếp tục dùng phiên bản đã gắn cho đến khi chuyển có chủ đích.

[Hàng đợi triển khai](../planning/tasks.json)
