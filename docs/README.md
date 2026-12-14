# Tài liệu dự án

Toàn bộ tài liệu hiện hành được tổ chức theo 4 nhóm chức năng (chỉ phản ánh kiến trúc, quy chuẩn và cấu hình của phiên bản hiện tại):

## 1. Đặc tả hệ thống & Kiến trúc (`docs/specs/`)

| Tài liệu | Nội dung chính |
|---|---|
| [product.md](specs/product.md) | Phạm vi sản phẩm và yêu cầu chức năng (`FR-01`–`FR-20`) |
| [architecture.md](specs/architecture.md) | Kiến trúc modular monolith ASP.NET Core 10 + MariaDB + Vite |
| [decisions.md](specs/decisions.md) | Các quyết định kiến trúc đang có hiệu lực (`ADR-001`–`ADR-031`) |
| [document-contract.md](specs/document-contract.md) | Hợp đồng gói sách phiên bản và trường tương tác từng trang |
| [state-and-data.md](specs/state-and-data.md) | Mô hình dữ liệu và lưu trữ bền vững trong MariaDB |
| [realtime-protocol.md](specs/realtime-protocol.md) | Giao thức HTTP REST và SignalR WebSocket |
| [learning-ux.md](specs/learning-ux.md) | Giao diện lớp học 1–1, điều khiển đọc và luồng sử dụng |
| [media-recording.md](specs/media-recording.md) | WebRTC P2P ưu tiên âm thanh, chia sẻ màn hình và ghi hình cục bộ |
| [drive-recording.md](specs/drive-recording.md) | Ghi nối tiếp lên Google Drive, khôi phục backlog và cấu hình vận hành |

## 2. Triển khai, Bảo mật & Kiểm thử (`docs/operations/`)

| Tài liệu | Nội dung chính |
|---|---|
| [deployment.md](operations/deployment.md) | Build, cấu hình biến môi trường, MariaDB migrations, coturn và khôi phục |
| [google-oauth-production.md](operations/google-oauth-production.md) | Trang công khai thương hiệu và quy trình Google OAuth Production |
| [content-protection.md](operations/content-protection.md) | Bảo vệ dữ liệu biên soạn (vé phiên + mã hóa `AES-GCM` `ILW1`) và lộ trình mở rộng |
| [quality-and-testing.md](operations/quality-and-testing.md) | Chiến lược kiểm thử tự động, hiệu năng và cổng chất lượng |
| [agent-browser-test-runbook.md](operations/agent-browser-test-runbook.md) | Kịch bản kiểm thử tự động toàn diện bằng trình duyệt cho AI agent |

## 3. Biên soạn & Danh mục 2 bộ sách (`docs/authoring/`)

| Tài liệu | Nội dung chính |
|---|---|
| [books-catalog.md](authoring/books-catalog.md) | Hồ sơ kỹ thuật hiện hành của 2 bộ sách: **Reading Explorer 1 (`v13`)** & **KET (`v13`)** |
| [book-authoring-rules.md](authoring/book-authoring-rules.md) | Quy tắc đặt ô nhập, nút Play/Kiểm tra và hiển thị trên trang sách in |
| [book-package-workflow.md](authoring/book-package-workflow.md) | Quy trình đóng gói và kiểm định sách bằng `scripts/pack_lesson.py` & `audit_lesson_pack.py` |

## 4. Tutor tự học & Sư phạm Thích ứng (`docs/pedagogy/`)

| Tài liệu | Nội dung chính |
|---|---|
| [english-tutor-design.md](pedagogy/english-tutor-design.md) | Thiết kế Tutor tiếng Anh tự học hiện hành |
| [scripted-adaptive-pedagogy.md](pedagogy/scripted-adaptive-pedagogy.md) | Mô hình toán học và kiến trúc 3 tầng `Auditor → Tutor → AI` |
| [tutor-ui-interaction-spec.md](pedagogy/tutor-ui-interaction-spec.md) | Đặc tả vùng tương tác không gian `TutorControl` trên trang sách (`0%` runtime OCR) |
| [multi-book-auditor-and-reviewer-architecture.md](pedagogy/multi-book-auditor-and-reviewer-architecture.md) | Kiến trúc Auditor đa bộ sách và hội đồng Reviewer 4 góc nhìn độc lập |
| [adaptive-pedagogy-integration-plan.md](pedagogy/adaptive-pedagogy-integration-plan.md) | Lộ trình tích hợp sâu từ `src/pedagogy-demo` sang dự án chính |

---

**Liên kết nhanh ngoài `docs/`**: [README dự án](../README.md) · [Hợp đồng thực thi (AGENTS.md)](../AGENTS.md) · [JSON Schema & gói mẫu](../contracts/README.md) · [Triển khai IIS / Plesk](../deploy/english.mathbook.vn/README.md)
