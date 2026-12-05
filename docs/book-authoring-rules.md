# Quy tắc biên soạn bài tương tác

Áp dụng cho bài biên soạn tay và metadata do agent đề xuất. Trang nguồn là căn cứ cho vị trí, thứ tự, yêu cầu làm bài và hình minh họa. Ảnh đáp án là căn cứ cho phiếu chấm. [Quy trình đóng gói và kiểm tra](book-package-workflow.md)

## Đặt thành phần trên trang

1. Đo trên đúng trang hiển thị sau khi cắt lề và xoay. Lưu `x`, `y`, `width`, `height` theo tỷ lệ 0–1, lấy góc trên bên trái trang làm gốc. Dùng số trang in trong nhãn và ID trang nguồn trong dữ liệu.
2. Đặt ô điền ngắn trong phần trống thực tế. Canh đường dưới với nét chấm in sẵn. Giữ khoảng hở với số câu, chữ, dấu câu và phần gợi ý trong ngoặc. Lấy kích thước từ từng khoảng trống. Với ô sát nhau, rà cả đường viền lấy nét và dấu chấm kết quả. Tăng khoảng trống bằng vùng trả lời riêng nếu đáp án dài hơn phần in sẵn.
3. Giữ số câu, câu hỏi, từ gợi ý, trục bảng và chú thích hình luôn đọc được. Khi bố trí nhiều cột, neo nút và ô trả lời trong đúng cột của bài. Vùng bấm có thể rộng hơn dấu hiển thị trong phần trống; phải tách khỏi vùng bấm của câu bên cạnh.

| Yêu cầu trong sách | Tương tác nên dùng |
|---|---|
| Điền một từ, cụm từ ngắn hoặc số | Ô một dòng ở khoảng trống, có đường dưới rõ và viền lấy nét nằm trong ô. |
| Viết đoạn, giải thích hoặc mô tả | Ô nhiều dòng trong vùng viết dành sẵn. Với trang chật, dùng vùng trả lời riêng có số câu tương ứng. |
| Gạch chân hoặc khoanh | Bấm từ, phần từ, số hoặc ký hiệu in sẵn. Đổi dấu gạch hay vòng khoanh ngay trên đúng lựa chọn. |
| Chọn hình hoặc A/B/C | Đặt lựa chọn tại chữ cái hoặc vùng trống gắn với hình. Giữ hình rõ trong cả trạng thái chọn và đã chấm. |
| Nối, xếp thứ tự hoặc điền bảng | Giữ cấu trúc và thứ tự gốc. Dùng công cụ phù hợp nếu đã có; đề mục cần kiểu tương tác mới được ghi lại cùng cách làm với giáo viên. |
| Nghe, nói, thảo luận hoặc làm chung | Chạy đúng track nếu có. Bài nói hoặc thảo luận dùng nhận xét của giáo viên; chỉ thêm trường trả lời khi yêu cầu trong sách cần lưu câu trả lời. |

## Vị trí Play và Kiểm tra

- **Play** nằm tại ký hiệu tai nghe in trong bài và có số track. Khi cùng một track xuất hiện ở nhiều bài, đặt các nút ở đúng ký hiệu, dùng chung ID và trạng thái phát.
- **Kiểm tra** ưu tiên nằm ngay sau dòng hướng dẫn cuối, trong khoảng trắng của cùng cột và trước ô trả lời đầu tiên. Nếu cuối dòng đã chật, đặt ở hàng hành động ngay dưới phần hướng dẫn, canh với chữ. Một bài có một nút và tên truy cập gắn với số bài.
- Dành đủ chiều rộng cho nút theo khoảng trắng thực tế. Khi vùng hẹp, giao diện hiện biểu tượng trước lúc chấm và điểm gọn sau khi chấm. Tên đầy đủ của bài có trong chú giải và nhãn truy cập.
- Với bài nghe, có thể đặt **Kiểm tra** bên dưới **Play** khi cả hai ở cùng cụm hướng dẫn, trên câu trả lời đầu tiên và có đủ chỗ cho trạng thái đang chấm, tổng điểm và chấm tay. Khi ký hiệu tai nghe nằm ở lề hẹp, dùng hàng hành động của bài cho **Kiểm tra**.
- Dấu ✓ hoặc × nằm cạnh chính đáp án vừa chấm và có nhãn văn bản cho trình đọc màn hình. Ô điền hiển thị dấu trong vùng của ô. Câu bỏ trống giữ trạng thái bỏ trống; sửa đáp án làm kết quả cũ của bài hết hiệu lực.
- Gắn MP4 trong `pages[].video` trên những trang cần dùng clip. Dùng cùng tệp, nhãn và ID cho các trang liền nhau nếu dùng chung clip để cửa sổ phát tiếp tục mở khi chuyển trang. Cửa sổ phát để học sinh đọc và điền các ô sẵn có trên trang.
- Với bài có gợi ý tự học, đặt `hasStudyHint: true` trong cụm bài và lưu lời gợi mở song ngữ trong `private-rubrics/<lessonId>/v<version>.hints.json`, theo khóa trang rồi khóa bài. Gợi ý chỉ dẫn cách tìm thông tin. Phiếu chấm chứa đáp án riêng.
- Với khung Tutor, dùng `v<version>.corpus.json` cho mục tiêu, đoạn đọc đã duyệt và ví dụ. Dùng `v<version>.tutor.json` cho hướng dẫn từng bài và câu vận dụng. Giữ cả hai cạnh phiếu chấm, ngoài thư mục nội dung phục vụ web. Chạy `scripts/tutor_corpus.py` để đối chiếu phiên bản, mã trang, bài và toàn bộ trường của bài.
- Mỗi tệp Tutor hoặc corpus tối đa 256 KiB theo giới hạn bộ đọc trên máy chủ. Khi báo độ phủ, đếm riêng trang có ví dụ thật, cụm bài có đủ gợi ý và lời giải thích, và câu vận dụng. Khung chỉ có nhãn kỹ năng vẫn hữu ích khi lập kế hoạch biên soạn.

## Chuẩn dữ liệu và duyệt bài

1. Giữ ID trang, bài và trường ổn định khi sửa tọa độ. Dùng ID mới khi ý nghĩa trường đổi. Lưu phiếu chấm riêng theo phiên bản và ghi nguồn đối chiếu trong hồ sơ biên soạn. Dùng `accepted` cho đáp án xác định, `criteria` cho bài cần giáo viên đánh giá.
2. Agent đề xuất kiểu bài, thứ tự trường, tọa độ, liên kết track và phiếu chấm từ nguồn. Người duyệt đối chiếu từng đáp án và đối chiếu ảnh trang ở chế độ bình thường, lấy nét, đã trả lời và đã chấm. Quyết định về trường thiếu nguồn phải được ghi trong bảng rà soát.
3. Chạy kiểm tra schema và phiếu chấm. Mở hai vai trò trên Chrome ở **Vừa trang**, **Vừa chiều ngang** và **200%**. Dùng chuột và Tab, thử đúng, sai, bỏ trống, sửa sau khi chấm, đổi trang và mở lại. Rà cả nhãn Vi/En khi nút có ít khoảng trống. Schema kiểm tra được cấu trúc và tọa độ hợp lệ; ảnh đối chiếu xác nhận chữ in còn đọc được.

**Mẫu chuẩn ban đầu** là Bài 3 trang in 10 của KET. Ô nằm giữa số câu và phần gợi ý trong ngoặc. **Kiểm tra** nằm sau dòng hướng dẫn cuối. [Kế hoạch chuyển đổi KET](ket-production-plan.md)
