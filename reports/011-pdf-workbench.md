# G2 · Làm bài và chú thích trên PDF

Học sinh nhập văn bản, số, chọn một hoặc nhiều đáp án trong vùng của câu hỏi. Giáo viên đọc các câu trả lời đã lưu. Hai bên vẽ bút, tô sáng và thêm văn bản. Mỗi người chỉ tẩy hoặc hoàn tác nét của mình. Nét trong vùng viết tay mang mã trường. Dữ liệu bài làm, nhận xét và nét vẽ đi qua mô hình lưu riêng của MariaDB.

- Ca hai Chrome context kiểm tra cả năm kiểu trường, số thập phân nhập dấu phẩy, tiếng Việt, bút, tô sáng, chữ, tẩy theo vai trò, hoàn tác/làm lại và tải lại giữ kết quả. Ca chuyển trang và zoom vẫn giữ p95 61 ms trên gói mẫu, với 11 yêu cầu trong suốt thử nghiệm chèn lỗi.
- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` chạy 19 ca đạt, một ca TURN được bỏ qua ở lần chạy local. `npm run lint` và `npm run build` đạt.

Luồng lưu ghi bản chờ vào IndexedDB và chỉ báo đã lưu sau khi có xác nhận. Đồng bộ chọn trang, điểm trỏ, bản nháp từ xa và các đường khôi phục khi mất mạng được kiểm thêm ở ILW-007.
