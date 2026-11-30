# Interactive Online Classroom — Interactive Learning Workspace (ILW)

Phòng học trực tuyến 1–1 xoay quanh PDF tương tác. Giáo viên và học sinh cùng đọc tài liệu, viết tay, trả lời câu hỏi, trao đổi và tiếp tục bài học qua nhiều buổi; âm thanh và camera truyền P2P khi có thể. Bản ghi buổi học chỉ lưu trên thiết bị người dùng.

**Tình trạng:** thiết kế và bootstrap, chưa có ứng dụng chạy được. Không triển khai lên server thật ở giai đoạn này. Baseline: 2026-11-30.

## Dành cho chủ dự án

- [Tổng quan sản phẩm và tiêu chí nghiệm thu](docs/product.md)
- [Báo cáo khởi tạo (tiếng Việt)](reports/000-bootstrap.md)
- [Roadmap và các mốc bàn giao](docs/implementation-plan.md)
- [Báo cáo tiến độ](reports/README.md)

## Dành cho coding agents

1. Read [AGENTS.md](AGENTS.md) before editing.
2. Read [architecture](docs/architecture.md), [learning UX](docs/learning-ux.md), [document contract](docs/document-contract.md), [state/data](docs/state-and-data.md), [protocol](docs/realtime-protocol.md), [media & recording](docs/media-recording.md), [deployment](docs/deployment.md), [testing](docs/quality-and-testing.md), [decisions](docs/decisions.md).
3. Pick the first unblocked task in [planning/tasks.json](planning/tasks.json); dependencies must be completed and evidenced first.
4. Work in a small PR, execute tests, and record verified evidence. Never claim implementation or a benchmark that was not run.

## Current decisions

- ASP.NET Core + SignalR, existing MariaDB, same-origin HTTPS; no separate Node backend, Redis, SFU, or third-party cloud recording.
- React/TypeScript/Vite; native WebRTC, PDF.js, HTML controls, Konva; optional perfect-freehand and RNNoise after measured need.
- One workspace per student + pinned lesson version; many live sessions. Persist answers, annotations, notes, chat and session metadata.
- Two people only; Chrome desktop on Windows/macOS; audio prioritized, 240p/360p camera and local 15 FPS video recording.
- Record via tab capture + mixed audio + MediaRecorder + local file writing. No event-replay product in MVP.
- No full-screen transmission, virtual backgrounds, meetings with >2 participants, complex accounts/permissions, AI or LMS.

## Bootstrap checks

```sh
python3 -m pip install -r scripts/requirements.txt
python3 scripts/check_project.py
```

The checks validate the task dependency graph, example JSON contracts, cross-references, and required files. App build/test checks become mandatory when task ILW-001 creates application code. No secrets, real student data, recordings, generated bundles, or production database dumps belong in this repository.
