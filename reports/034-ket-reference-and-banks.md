# KET · Phần đầu sách, ngữ pháp, viết và nói

**ILW-043 hoàn tất.** Đã rà 56 trang nguồn gồm p001–p008 và p107–p154. Danh mục có 195 mục, gồm 85 bài chấm tại chỗ, 23 bài để giáo viên nhận xét, 35 hoạt động hướng dẫn và 52 mục đọc hoặc tra cứu. Có 546 trường, gồm 480 trường có đáp án và 66 trường có tiêu chí nhận xét. [Kế hoạch](../docs/ket-production-plan.md)

- Phần ngữ pháp và phrasal verbs dùng chọn cụm in nghiêng, điền từ và ghép vế. Bảng động từ bất quy tắc dùng để tra cứu. Writing bank có vùng soạn email và truyện, cùng tiêu chí cho các mốc 25 hoặc 35 từ theo đề.
- Speaking bank giữ 26 vị trí Play của 17 MP3. Các đoạn nghe có đáp án rõ được chấm tại chỗ. Bài luyện nói theo tranh, phần phỏng vấn và câu chưa đủ dữ liệu đáp án có hướng dẫn trao đổi với giáo viên.
- Tám trang đầu xuất hiện trong gói trọn sách. Gói học riêng `ket-reference/v1` mở 48 trang cuối qua lớp **KET – Sách trọn bộ**. [Quản trị local](http://localhost:5108/admin)

## Kiểm thử

- `scripts/audit_lesson_pack.py` xác nhận 48 trang, 546 trường, 85 bài chấm, đủ tài sản và đủ mục trong phiếu chấm riêng.
- Hai phiên Chrome 158 trên Windows với MariaDB thử nghiệm mở đủ 48 trang, kiểm tra cả 85 nút chấm và lưu bài qua tải lại ở 16 trang. Lượt thử bao gồm chọn nhiều, câu sai và sửa lại, khung viết email và các bài nghe. Đã kiểm tra 18 lượt phát/dừng đồng bộ, trong đó bảy lượt có nhiều nút Play cho cùng một track.
- Đã kiểm tra 144 trạng thái thu phóng và đối chiếu 255 vị trí nút thực tế với OCR. Hai nút ở trang in 122 và 144 đã được dời sau lượt chạy đầu, rồi kiểm tra lại ở cả ba mức thu phóng. Thời gian đổi trang p95 là 156 ms trong lượt chạy đủ 48 trang local.
