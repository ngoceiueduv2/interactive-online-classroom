# G1 · Quản lý lớp, trạng thái link và báo cáo tháng

ILW-020 và ILW-021. Mã nguồn trong [lịch sử main](https://github.com/ngoceiueduv2/interactive-online-classroom/commits/main/).

- Ba mục **Lớp học**, **Hồ sơ** và **Báo cáo**. Danh sách lớp tìm trên toàn bộ dữ liệu MariaDB và lọc theo trạng thái link. Hai link hiển thị theo vai trò trong hộp quản lý. Tạo nhiều lớp có tên khác nhau cho cùng một cặp và xem lịch sử riêng của từng lớp.
- Tạm khóa chặn lượt vào và nối lại của cả hai vai trò trong lớp đó. Kết nối đang chạy tiếp tục. Bật lại giữ nguyên hai link, không ảnh hưởng các lớp khác của cùng cặp.
- Báo cáo hiển thị tổng số lớp có buổi, số buổi và thời lượng chung trước khi tải CSV UTF-8. Một buổi qua ranh giới tháng có thể xuất hiện ở hai báo cáo. Mỗi báo cáo chỉ tính phần thời lượng thuộc tháng của nó theo UTC+7. Các buổi cũ thiếu số liệu vẫn hiện trong lịch sử, còn CSV dùng các khoảng có dữ liệu thời lượng.
- `ILW_NATIVE_CAPTURE=1 npm test -- --reporter=line` đạt 13/13 trên Chrome Windows và MariaDB 11.4.12 với cơ sở dữ liệu test. Kiểm tra tạo và tìm lớp, quyền admin, tạm khóa/bật lại, lịch sử chat và tải CSV trong trình duyệt. Mở lại danh sách ở 780 px không có tràn ngang trang.
- Kiểm tra ranh giới tháng bằng `node .local/verify-monthly-boundary.cjs` trên fixture riêng trong MariaDB. Một buổi cho 40 giây tháng 8 và 170 giây tháng 9, loại thời gian gián đoạn, đếm một buổi mỗi tháng. Kiểm tra BOM, thoát dấu nháy và tiền tố công thức trong CSV. `dotnet build -c VerifyAdmin --no-restore`, `npm run lint`, `npm run build` và `python scripts/check_project.py` đều đạt.
- GitHub Actions [First classroom](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46742780019) và [Project contracts](https://github.com/ngoceiueduv2/interactive-online-classroom/actions/runs/46742779859) đã qua.

Thời lượng trong báo cáo hỗ trợ đối soát trước khi tính tiền. Chưa có đơn giá được cấu hình. Việc mất mạng âm thầm và mất tiến trình dùng các mốc quan sát đã ghi nhận trong [báo cáo lịch sử](005-seat-and-history.md).
