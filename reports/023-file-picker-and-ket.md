# Chọn tệp ghi hình và dạy từ sách có sẵn

**ILW-029.** Mỗi lần ghi hình mở hộp lưu tệp. Tên gợi ý gồm tên lớp, giáo viên, học sinh, thời điểm và vai trò. Sau đó chọn màn hình. Bản thử kiểm tra cả thư mục cũ đã xóa, tệp vừa chọn bị mất và lần bấm lại mở đúng hộp lưu mới. Khi WebRTC nối thành công, thông báo nối lại biến mất cả sau khi giáo viên rời và vào lại. Tiêu đề tab theo mẫu `Tên lớp | Giáo viên | Học sinh`.

**ILW-030.** Bộ tài liệu nhận PDF từng trang, PNG/JPEG/WebP và SVG. SVG giữ dạng vector khi phóng to. Khi theo giáo viên, học sinh thấy trang, góc nhìn và mức thu phóng đang trình bày. Nét bút, bài làm và ghi chú tiếp tục lưu theo từng tài liệu. [Manifest mẫu](../contracts/examples/lesson-surfaces/v1/manifest.json) · [Schema](../contracts/schemas/lesson-manifest.schema.json)

**KET thử trên local.** Lớp **KET Unit 1 – trang 8–10** tại `localhost:5108` có hai bản của ba trang in 8, 9 và 10. Cả hai dùng lại 24 trường tương tác và 7 đoạn audio từ nguồn đã có. `node .local/verify-classroom-ket.cjs` chạy qua hai context Chrome Windows kích thước 1360 × 880 và 1130 × 750. Đã mở PDF và JPEG gốc, đồng bộ zoom và cuộn, cùng phát và dừng Track 005, nhập một câu ở bài nghe và thấy tiêu chí chấm tay, thấy nét bút và ghi chú, rồi tải lại đúng trang. [Cách mở KET](../docs/ket-pilot.md)

**Kiểm thử.** `npm test -- --reporter=line` trên Chrome Windows và MariaDB thử nghiệm đạt 29 bài, bỏ qua một bài TURN cục bộ. Các kiểm tra build, lint, format, schema và test Python đạt. Bài PDF đo p95 đổi trang 72 ms, 11 yêu cầu tài liệu trong kịch bản. Luồng tệp ghi hình dùng bộ chọn giả lập trong Playwright và ghi/phát lại thật qua Chrome. Hộp Save As của hệ điều hành và thu âm hệ thống vật lý còn trong ma trận kiểm tra thiết bị.
