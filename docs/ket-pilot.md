# KET Student Book trên lớp thử

Mở lớp **KET – Sách trọn bộ** trong quản trị local. Hai link của lớp mở mặc định **KET Student Book · Bản đầy đủ · v11** với 154 trang. Có thể chọn **KET Student Book · Ngữ pháp, viết và nói · v1** trong **Tài liệu của lớp** để đi thẳng vào phần luyện cuối sách. [Quản trị local](http://localhost:5108/admin) · [Nghiệm thu trọn sách](../reports/035-ket-complete-book.md)

Trong quản trị local, mở lớp **KET – Unit 13–14 và ôn tập** để thử trang in **92–105**. Chọn **KET Student Book · Tiến độ Unit 1–14 · v10** trong **Tài liệu của lớp** để mở nội dung đã soạn thuộc đủ 14 Unit và bảy phần ôn tập. [Quản trị local](http://localhost:5108/admin) · [Báo cáo Unit 13–14](../reports/033-ket-units-13-14.md)

Trong quản trị local, mở lớp **KET – Unit 11–12 và ôn tập** để thử trang in **78–91**. Chọn **KET Student Book · Tiến độ Unit 1–12 · v9** trong **Tài liệu của lớp** để mở nội dung của 12 Unit đầu cùng các trang tham chiếu. [Quản trị local](http://localhost:5108/admin) · [Báo cáo Unit 11–12](../reports/032-ket-units-11-12.md)

Trong quản trị local, mở lớp **KET – Unit 9–10 và ôn tập** để thử trang in **64–77**. Chọn **KET Student Book · Tiến độ Unit 1–10 · v8** trong **Tài liệu của lớp** để mở nội dung của mười Unit đầu trong cùng sách. [Quản trị local](http://localhost:5108/admin) · [Báo cáo Unit 9–10](../reports/031-ket-units-09-10.md)

Trong quản trị local, mở lớp **KET – Unit 7–8 và ôn tập** để thử trang in **50–63**. Chọn **KET Student Book · Tiến độ Unit 1–8 · v7** trong **Tài liệu của lớp** để mở nội dung đã soạn của tám Unit đầu và đến các trang tham chiếu. [Quản trị local](http://localhost:5108/admin) · [Báo cáo Unit 7–8](../reports/030-ket-units-07-08.md)

Trong quản trị local, mở lớp **KET – Unit 5–6 và ôn tập** để thử 14 trang in **36–49**. Trong **Tài liệu của lớp**, chọn `KET Student Book · Tiến độ Unit 1–6 · v6` để mở sáu Unit đầu và đến các trang tham chiếu trong cùng sách. [Quản trị local](http://localhost:5108/admin) · [Báo cáo Unit 5–6](../reports/029-ket-units-05-06.md)

Ở [quản trị bản local](http://localhost:5108/admin), lớp **KET – Unit 3–4 và ôn tập** có 14 trang in **22–35** đã soạn. Chọn `KET Student Book · Tiến độ Unit 1–4 · v5` trong **Tài liệu của lớp** để mở bốn Unit đầu trong cùng sách. [Báo cáo Unit 3–4](../reports/028-ket-units-03-04.md)

Mở [quản trị bản local](http://localhost:5108/admin) và tìm lớp **KET – Unit 1–2 và ôn tập** để thử 14 trang in **8–21** đã soạn. Trong **Tài liệu của lớp**, chọn `KET Student Book · Tiến độ Unit 1–2 · v4` để mở cùng nội dung trong bản trọn sách và đến các trang tham chiếu. [Phạm vi và báo cáo Unit 1–2](../reports/027-ket-units-01-02.md)

Mở [quản trị bản local](http://localhost:5108/admin), tìm **KET – kiểm tra cả sách** rồi mở hai link của lớp. Lớp mở ba trang in **8–10** dưới dạng PDF. Chọn **KET Student Book · Trọn sách · v3** trong **Tài liệu của lớp** rồi dùng **Mục lục** để tới một trong 14 Unit, phần ôn tập hoặc phần tham chiếu. Tài liệu KET và phiếu chấm thật nằm trên máy local.

Giáo viên đổi trang, cuộn, phóng to, vẽ hoặc chọn câu hỏi. Học sinh dùng **Về trang giáo viên** để theo lại sau khi đọc riêng. Bấm nút có số track ngay tại ký hiệu tai nghe. Trang in **9** có hai nút **03** của Bài 1 và Bài 2 điều khiển chung một đoạn nghe. Học sinh có thể bấm dưới phần từ ở Bài 1 để gạch chân, khoanh số ở Bài 3, nhập số ở Bài 4 hoặc chọn hình ở Bài 5 và 7. Bấm **Kiểm tra** cạnh bài sau khi nhập. Dấu ✓ hoặc × hiện ngay trên trường đã trả lời. Bài 2 là bài nghe và nói.

## Dữ liệu KET có thể dùng

| Nguồn | Cách dùng |
|---|---|
| `pages/` và `audio/` | 154 ảnh trang gốc và 105 MP3. Mỗi lần mở chỉ tải trang hiện tại, tải trước tối đa hai trang kế, và mở MP3 khi bấm Play. |
| `meta/config.js` | Dùng để nhận diện 105 MP3 và 645 điểm mở ảnh lời giải. Vị trí player cũ lệch khỏi ký hiệu in. Tệp layout đã đối chiếu lại 128 ký hiệu tai nghe và ghi rõ khi một clip được dùng nhiều lần. |
| `thumbs/` | 154 ảnh nhỏ phù hợp cho mục lục và xem trước khi nhảy trang. Có thể tải ảnh nhỏ cho các trang đang hiện trong danh sách. |
| `meta/full_analysis.json` và các danh sách tệp | Đối chiếu số trang, track và tài sản liên quan. Sáu liên kết và một ảnh kèm cần được phân loại trước khi đưa vào bài. |
| `meta/search_config.js` | Mảng có 154 phần tử và toàn bộ rỗng. Tìm theo nội dung cần OCR hoặc lớp văn bản đã được kiểm tra. |

Gói mẫu ban đầu dùng ảnh lời giải để xác nhận 46 trường và 7 bài kiểm tra tại chỗ trên trang in 8–10. Bản v11 đã duyệt 774 mục trong toàn sách. Học sinh dùng **Kiểm tra** cho các bài có đáp án xác định. Bài viết mở có vùng nhập và tiêu chí nhận xét khi phù hợp. Luyện nói thành cặp, đọc mẫu và tra bảng thực hiện ngay trên trang. [Kế hoạch theo dõi từng đợt chuyển đổi](ket-production-plan.md) · [Chuẩn hóa gói sách](book-package-workflow.md)

```powershell
.venv/Scripts/python.exe scripts/prepare_ket.py --source D:/EIU/KETPET_Extensions/KET_SB_2020 --output .local/classroom-ket-content --lesson-id ket-student-book --version 3 --title 'KET Student Book · Trọn sách' --exercise-package .local/classroom-ket-content/ket-student-book/v1 --layout .local/ket-layout-verified.json
```

Dùng `--first 9 --last 11` nếu cần gói ba trang. Dùng `--pdf` cùng `--exercise-package` trỏ đến gói PDF có sẵn để giữ nguyên từng trang PDF. Khi đóng gói lại một tài liệu đã xuất bản, chọn `--version` mới.

## Chuẩn bị phiên bản

Tệp layout cục bộ chứa `lessonId`, `version`, `title` và mảng `pages`. Mỗi phần tử khai báo `sourcePage` bắt đầu từ 1, `label` theo số in, `fields` theo schema trang và `audio` nếu có. Mỗi field có ID ổn định, mã bài tập và vùng tương đối trên trang. Một track dùng `id`, `label` và tên file MP3. Số trang của nguồn dùng để sinh ID kỹ thuật. Ví dụ trang nguồn 9 có ID `p009` và nhãn `8`.

```powershell
.venv/Scripts/python.exe scripts/pack_lesson.py --source .local/ket-pilot/source-pilot.pdf --layout .local/ket-pilot/layout.json --audio-source D:/EIU/KETPET_Extensions/KET_SB_2020/audio --output .local/ket-pilot/content
```

Lệnh dùng PDF nhiều trang hoặc thư mục ảnh JPEG đánh số `1.jpg`, `2.jpg`, v.v. Bản thử local đã có phiên bản 1. Khi điều chỉnh ô hoặc nội dung, đặt phiên bản mới trước khi chạy. `rubric.private.json` và ảnh, audio gốc được giữ cục bộ. Thư mục `Content__Root` chỉ chứa nội dung đã đóng gói để trình đọc sử dụng.

## Chấm bài sau khi học sinh hoàn tất

Mỗi bản KET dùng phiếu chấm ở `<Content__RubricRoot>/<lessonId>/v<version>.json`. Lớp trọn bộ dùng `ket-student-book/v11`. Hai bên có thể bấm **Kiểm tra** cạnh bài. Giáo viên có thêm **Chấm bài** để xem tổng hợp và nhận xét bài mở. Ví dụ chạy script bên dưới dùng gói thử gốc `ket-a2-pilot` khi cần kiểm tra ngoài lớp.

Giáo viên kiểm tra trạng thái **Đã lưu** trước khi lấy bài. Phiếu chấm riêng gắn đúng phiên bản sách và mã từng field. Mỗi mục khai báo điểm tối đa và một trong hai dạng.

| Dạng | Cách chấm |
|---|---|
| Điền ngắn | Chấp nhận các biến thể đã khai báo. Chuẩn hóa hoa thường, khoảng trắng, dấu nháy và dấu câu cuối câu. |
| Số | So sánh giá trị số. Ví dụ `3,5` và `3.50` cùng giá trị. |
| Chọn một hoặc nhiều | So sánh ID đáp án. Với chọn nhiều, cần đúng tập hợp. |
| Bài viết hoặc câu nghe cần đối chiếu | Giáo viên chấm từng tiêu chí. Bài viết ở trang luyện thêm có 1 điểm nội dung và 1 điểm viết đủ hai câu có chủ ngữ và động từ. |

Trong JSON phiếu chấm, `items[].fieldId` trùng ID của ô trên PDF. Dùng `accepted` cho đáp án cố định hoặc `criteria` cho chấm tay. Với chọn nhiều, mỗi đáp án được chấp nhận là một mảng ID. Tổng điểm trong `criteria` phải khớp `points` tối đa.

```json
{
  "lessonId": "demo",
  "version": 1,
  "items": [
    { "fieldId": "example-choice", "points": 1, "accepted": ["B"] },
    {
      "fieldId": "example-writing",
      "points": 2,
      "criteria": [
        { "label": "Đủ ý", "points": 1 },
        { "label": "Câu hoàn chỉnh", "points": 1 }
      ]
    }
  ]
}
```

Lấy một snapshot hoàn chỉnh cho mỗi trang từ **cùng một lớp**. Có thể dùng mã lớp UUID và link giáo viên qua API hiện có. Đoạn sau nhập link ở chế độ ẩn và lưu dữ liệu trong thư mục cục bộ.

```powershell
$base = 'http://localhost:5099'
$workspace = Read-Host 'Mã lớp UUID'
$teacherLink = Read-Host 'Link giáo viên' -MaskInput
$headers = @{ Authorization = 'Bearer ' + ([Uri]::new([Uri]$base, $teacherLink)).Fragment.TrimStart('#') }
$snapshots = foreach ($page in 'p009','p010','p011','p012') {
    Invoke-RestMethod "$base/api/v1/workspaces/${workspace}/snapshot?page=$page" -Headers $headers
}
ConvertTo-Json -InputObject @($snapshots) -Depth 20 | Set-Content .local/ket-pilot/work.private.json
.venv/Scripts/python.exe scripts/grade_lesson.py --manifest .local/ket-pilot/content/ket-a2-pilot/v1/manifest.json --rubric .local/ket-pilot/rubric.private.json --snapshots .local/ket-pilot/work.private.json
```

Script báo câu đúng, sai, bỏ trống và cần chấm tay. Các trang phải có cùng revision. Nếu học sinh sửa trong lúc lấy dữ liệu, lấy lại snapshot sau khi đã lưu. Giáo viên có thể nhập nhận xét trong lớp sau khi chấm.
