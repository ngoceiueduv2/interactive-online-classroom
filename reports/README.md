# Báo cáo cho chủ dự án

Mỗi milestone tạo file `NNN-gate-name.md` (tiếng Việt, ngắn gọn). Không ghi dữ liệu học sinh thật hoặc thông tin bí mật.

Mẫu:
- Mốc / task ID / commit / PR / trạng thái (hoàn thành, một phần, bị chặn).
- Kết quả nhìn thấy: các thao tác người dùng đã thử; ảnh/demo synthetic nếu phù hợp.
- Kiểm thử: câu lệnh + exit code + số pass/fail/not run, đường dẫn evidence.
- Hiệu năng: thiết bị, điều kiện mạng, codec, FPS, RAM/CPU/GPU/băng thông/file size; trước/sau nếu có. Phân biệt mục tiêu và số đo.
- Phát hiện: mức độ nghiêm trọng, ảnh hưởng tới học tập, giải pháp, rủi ro còn lại.
- Quyết định kỹ thuật/khác chuẩn và lý do (nếu có).
- Việc tiếp theo: task ID, dependencies, blocker cần chủ dự án xử lý (chỉ nếu thực sự cần).
- Không tuyên bố một task hoặc benchmark hoàn thành nếu chỉ có code hoặc giả lập.

Các báo cáo thực tế phải liên kết tới PR/commit và có thể kiểm chứng. Bootstrap report là thiết kế và cấu hình, không phải demo sản phẩm.
