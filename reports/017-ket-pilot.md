# ILW-022 · Bản thử KET Student Book

Bản local tại cổng 5099. Lớp **KET A2 – lớp thử PDF** dùng `ket-a2-pilot/v1`. Gói có ba trang sách in 8–10, một trang luyện tự soạn, 28 ô/câu trả lời và 7 file MP3.

- Nguồn cục bộ `KETPET_Extensions/KET_SB_2020` có 154 ảnh trang. Phân tích FlipBuilder ghi 757 annotation trên 143 trang. Vị trí hotspot chủ yếu dùng để mở ảnh và audio. Chúng không đại diện cho vùng trả lời. Pilot lấy ánh xạ track từ metadata cũ và khai báo vùng trả lời riêng. Extension cũ lưu ghi chú theo tọa độ phần trăm trong Chrome, còn tệp xuất TXT chỉ chứa chữ và số trang.
- `node .local/ket-pilot/verify-pilot.cjs` đạt. Hai phiên Chrome thử lật trang, theo giáo viên, cập nhật câu trả lời ngay khi giáo viên đang chọn ô, bấm tin nhắn về đúng trang in và giữ bài làm sau khi tải lại. Đã phát Track 005 trên Chrome. MP3 trả HTTP 206 khi yêu cầu một phần tệp. Không có yêu cầu MP3 trước khi phát.
- `scripts/grade_lesson.py` đọc bài mẫu đã lưu. Bộ chấm xác nhận **5/17 điểm khách quan**, có một câu sai chủ động và các câu bỏ trống. **12 điểm** dành cho tiêu chí chấm tay. Phiếu chấm nằm ngoài thư mục phục vụ; yêu cầu HTTP đến phiếu trả 404.
- `python -m unittest discover -s scripts -p test_lesson_pilot.py` đạt 3 ca. PDF trang đầu xác nhận một trang, góc xoay 0. Nguồn sách, audio, ảnh kiểm thử và phiếu chấm nằm trong thư mục cục bộ, ngoài Git.
- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` đạt 22 ca trên Chrome Windows. Một ca TURN dành cho môi trường có relay. Trong ca 100 lần lật tài liệu tổng hợp, p95 là 63 ms và có 11 yêu cầu kể cả lượt thử lại khi chèn lỗi. Trình đọc giữ tiến trình tải của trang tiếp theo nếu trang đó vẫn nằm trong cửa sổ hai trang và đường truyền phù hợp.

[Luồng thử và cách chấm](../docs/ket-pilot.md)
