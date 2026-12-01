# G2 · Gói tài liệu mẫu tách theo trang

ILW-002 tạo gói tổng hợp `lesson-001/v1` gồm manifest, ba PDF một trang và ba file metadata tương ứng. Các trang có vùng nhập số, văn bản, chọn đáp án và viết tay để kiểm tra bước tiếp theo. Ứng dụng phục vụ theo địa chỉ phiên bản với MIME, ETag, cache immutable và byte ranges cho PDF.

- `python scripts/generate_lesson_fixture.py --check` và `python scripts/check_project.py` đều đạt. Poppler đọc và kết xuất cả ba trang khổ Letter. Các PDF có kích thước 1.683, 1.419 và 1.733 byte.
- `dotnet build -c VerifyContent --no-restore` và `dotnet publish -c VerifyContent --no-restore` đạt. Bản publish chứa đủ bảy file của gói.
- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` đạt 15/15 trên Chrome Windows và MariaDB. Hai bài mới kiểm tra tài nguyên phiên bản, phản hồi 304, 206, HEAD, dữ liệu khớp manifest và từ chối đường dẫn ngoài gói.
- GitHub Actions [First classroom](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46743658799) và [Project contracts](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46743658570) đều đạt.

Gói mẫu có thể mở riêng. [ILW-003](008-learning-state.md) bổ sung API gắn phiên bản bài vào lớp và lưu dữ liệu học. Trình xem và đồng bộ trang thuộc G2/G3.
