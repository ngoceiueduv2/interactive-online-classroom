# G2 · Gắn phiên bản PDF và lưu dữ liệu học

ILW-003 bổ sung API gắn một phiên bản PDF vào lớp, đọc dữ liệu theo trang và lưu câu trả lời, nhận xét, nét vẽ và ghi chú. Mỗi loại có bảng riêng trong MariaDB. Lớp dùng chia sẻ màn hình vẫn vào bằng link cũ. Mọi xác nhận lưu trả sau commit. Gửi lại cùng mã thao tác trả kết quả cũ, còn chỉnh sửa dựa trên bản cũ trả xung đột kèm dữ liệu hiện hành.

- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` đạt 16/16 với Chrome và MariaDB. Ca học kiểm tra hai lớp cùng tài liệu có dữ liệu riêng, người đọc chỉ vào đúng lớp, phân quyền giáo viên/học sinh, giá trị lựa chọn sai, nét viết không thuộc trường, gửi trùng, xung đột, xóa ghi chú và đọc lại trong phiên mới.
- `node .local/verify-learning-recovery.cjs` trên hai database tổng hợp. Cố ý gây lỗi khi MariaDB ghi biên nhận: câu trả lời và phiên bản cùng rollback. Lặp lại mã thao tác sau khi gỡ lỗi thì lưu được. Dừng đột ngột, khởi động lại rồi thử restore bằng bản dump; dữ liệu học và xác nhận chống ghi trùng vẫn khớp.
- `dotnet build -c VerifyLearningNext --no-restore`, `npm run typecheck`, `npm run lint`, `npm run format:check` và `python scripts/check_project.py` đều đạt.

Phần này cung cấp dữ liệu và API. Trình xem PDF, thao tác trực tiếp trên trang, đồng bộ lật trang và click tin nhắn để mở lại trang thuộc ILW-004/005/007/008. Môi trường thử nghiệm chỉ dùng tài liệu và tài khoản tổng hợp.
