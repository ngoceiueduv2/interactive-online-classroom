# G1 · Ghi hình cục bộ và hoàn thiện giao diện lớp

ILW-011 và ILW-018 đã kiểm thử trên Chrome Windows. Thay đổi nằm trong lịch sử công khai của [main](https://github.com/ngoceiueduv2/interactive-online-classroom/commits/main/).

- Giáo viên hoặc học sinh gửi yêu cầu ghi hình. Sau khi bên kia đồng ý, người ghi chọn file và chọn đúng tab lớp. Hai bên thấy chỉ báo; bên kia có thể rút lại đồng ý. Khi rời lớp hoặc ngừng chia sẻ tab ghi, Chrome đóng file và giao diện xác nhận lưu thành công sau thao tác này.
- Một tin ngắn của mình nằm trên một dòng nếu đủ chỗ. Tin liên tiếp từ cùng người gửi dùng chung nhãn người gửi. Tên giáo viên và học sinh xuất hiện trong tiêu đề tab sau khi vào lớp.
- Windows Desktop Chrome với MariaDB cục bộ, `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` đạt 10/10. Mẫu mở lại được với hai nguồn tiếng tổng hợp 370 Hz và 690 Hz, có hình tab lớp. Chạy thêm `ILW_RECORDING_SAMPLE=1` đạt 1/1, đo 90,169 giây, 1280 × 720 và 836.540 byte. Mẫu dài kiểm tra thêm việc hủy chọn file, thu hồi đồng ý, rớt kết nối và lỗi quota. Picker lưu file được thay bằng bộ điều hợp ghi thật vào Chrome Origin Private File System.
- `npm run lint`, `npm run format:check`, `npm run build`, `dotnet build -c VerifyRecording --no-restore src/server/ILW.Api/ILW.Api.csproj`, `python scripts/check_project.py` và `git diff --check` đều đạt.

Mẫu dùng lớp tổng hợp trên máy cục bộ và phần lớn khung hình tĩnh. ILW-015 vẫn cần đo 90 phút, thử trình chọn file trên máy thật, đo tải CPU/RAM khi chia sẻ có chuyển động, và kiểm tra macOS, TURN và mạng yếu trước quyết định phát hành.
