# Báo cáo 000 — Khởi tạo thiết kế và cấu hình

Ngày: 2026-11-30. Trạng thái: bộ tiêu chuẩn / tài liệu / contract / backlog đã chuẩn bị; application chưa triển khai.

## Kết quả
- Chốt sản phẩm lớp học PDF tương tác 1–1, Chrome Windows/macOS, audio-first, camera nhỏ, video recording local (không replay engine).
- Thiết kế kiến trúc ASP.NET Core + SignalR + MariaDB, P2P WebRTC + coturn fallback. Không SFU, Node backend, Redis hay server lưu media.
- Thiết kế lưu dài hạn Learning Workspace và phiên học độc lập, metadata từng trang, câu trả lời, annotation, feedback, autosave/reconnect, chat & notes.
- Tài liệu tiếng Anh chuẩn hóa cho agent; báo cáo tiếng Việt cho chủ dự án. 13 quyết định ADR, 14 task có dependency, 6 gate + mở rộng.
- Ba JSON Schema, ví dụ manifest ba trang, metadata 6 trường và operation mẫu. Ví dụ cố ý chưa có PDF vật lý; ILW-002 tạo fixture.
- Chuẩn GitHub: AGENTS, PR/issue template, workflow kiểm tra contract và tài liệu, Dependabot actions/pip, cấu hình format/ignore. Repository GitHub public, nhánh `main`; branch protection/rulesets chưa được cấu hình (không có thao tác cập nhật settings qua kết nối hiện có). Không chứa thông tin học sinh, thông tin đăng nhập hoặc cấu hình server thật.

## Kiểm chứng
- Đã chạy `python3 scripts/check_project.py` (exit 0): 18 file yêu cầu, 1 gói metadata / 3 trang / 6 trường, 3 schema, 1 operation mẫu, 3 kiểm tra schema âm tính, 14 task không vòng lặp và 20 liên kết nội bộ. `git diff --cached --check` sạch. Đã xác minh commit khởi tạo trên GitHub; Git tree SHA trùng cây file local và nội dung AGENTS, backlog, workflow trùng nguyên văn. Trạng thái CI từ xa chưa xác minh được qua API hiện có (không trả về check status; danh sách workflow chỉ giới hạn PR).
- Chưa scaffold/running app, chưa thử MariaDB/ASP.NET host, webcam/mic, TURN, local recording, benchmark hoặc deploy. Mọi budget là mục tiêu, không phải số đo.
- Baseline: .NET 10 LTS và Node 24 LTS đã đối chiếu tài liệu chính thức; ILW-001 kiểm tra runtime thật và pin exact release trước viết code. Không tự ý đổi server.

## Hành động tiếp theo
Đã tạo và đọc lại 14 GitHub Issues tương ứng 14 task; [bảng đối chiếu](../planning/README.md#github-issue-index). Commit thiết kế: [018dfc0](https://github.com/ngoceiueduv2/interactive-online-classroom/commit/018dfc0ab265cd2e9e134fc16291182b1934832b). Agent bắt đầu [ILW-001](https://github.com/ngoceiueduv2/interactive-online-classroom/issues/1). Báo cáo compatibility, tạo skeleton chạy được và CI; sau đó đi theo task graph. Chủ dự án chỉ xem kết quả và báo cáo, phê duyệt các thay đổi có tác động thật đến server.
