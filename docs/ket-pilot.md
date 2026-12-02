# Bản thử KET Student Book

Mở [quản trị bản local](http://localhost:5108/admin), tìm **KET Student Book – trọn sách** rồi mở hai link của lớp. Lớp mở ba trang in **8–10** dưới dạng PDF. Chọn **KET Student Book · Trọn sách** trong **Tài liệu của lớp** để mở 154 trang ảnh gốc. Hai bản dùng lại 24 ô bài tập và phiếu chấm của ba trang thử. Các bản cũ vẫn mở được trong lớp **KET Unit 1 – trang 8–10**. Tài liệu KET chỉ nằm ở máy local.

Giáo viên đổi trang, cuộn, phóng to, vẽ hoặc chọn câu hỏi. Học sinh dùng **Về trang giáo viên** để theo lại sau khi đọc riêng. Bấm Play cạnh bài nghe trên trang để phát cho cả hai. Trang in **9** có Track 003–007. Tin nhắn đính kèm tài liệu, trang và câu hiện tại. Mở **Ghi chú** trong cùng khung trao đổi để lưu ghi chú hoặc xem nhận xét.

## Dữ liệu KET có thể dùng

| Nguồn | Cách dùng |
|---|---|
| `pages/` và `audio/` | 154 ảnh trang gốc và 105 MP3. Mỗi lần mở chỉ tải trang hiện tại, tải trước tối đa hai trang kế, và mở MP3 khi bấm Play. |
| `meta/config.js` | 105 tọa độ audio được chuyển thành vùng tương đối trong manifest. Có thể dùng 645 điểm mở ảnh lời giải để tổ chức tài liệu đối chiếu theo bài cho giáo viên. |
| `thumbs/` | 154 ảnh nhỏ phù hợp cho mục lục và xem trước khi nhảy trang. Có thể tải ảnh nhỏ cho các trang đang hiện trong danh sách. |
| `meta/full_analysis.json` và các danh sách tệp | Đối chiếu số trang, track và tài sản liên quan. Sáu liên kết và một ảnh kèm cần được phân loại trước khi đưa vào bài. |
| `meta/search_config.js` | Mảng có 154 phần tử và toàn bộ rỗng. Tìm theo nội dung cần OCR hoặc lớp văn bản đã được kiểm tra. |

Ảnh lời giải phù hợp cho khâu đối chiếu. Bài chấm tự động cần ghép câu, trường trả lời và các đáp án được chấp nhận. Dùng phiếu chấm đã có cho 24 ô của trang thử. Các trang còn lại trong gói trọn sách dùng để đọc, nghe, vẽ và trao đổi.

```powershell
.venv/Scripts/python.exe scripts/prepare_ket.py --source D:/EIU/KETPET_Extensions/KET_SB_2020 --output .local/classroom-ket-content --lesson-id ket-student-book --title 'KET Student Book · Trọn sách' --exercise-package .local/classroom-ket-content/ket-unit1-jpeg/v1
```

Dùng `--first 9 --last 11` nếu cần gói ba trang. Dùng `--pdf` cùng `--exercise-package` trỏ đến gói PDF có sẵn để giữ nguyên từng trang PDF. Khi đóng gói lại một tài liệu đã xuất bản, chọn `--version` mới.

## Chuẩn bị phiên bản

Tệp layout cục bộ chứa `lessonId`, `version`, `title` và mảng `pages`. Mỗi phần tử khai báo `sourcePage` bắt đầu từ 1, `label` theo số in, `fields` theo schema trang và `audio` nếu có. Mỗi field có ID ổn định, mã bài tập và vùng tương đối trên trang. Một track dùng `id`, `label` và tên file MP3. Số trang của nguồn dùng để sinh ID kỹ thuật. Ví dụ trang nguồn 9 có ID `p009` và nhãn `8`.

```powershell
.venv/Scripts/python.exe scripts/pack_lesson.py --source .local/ket-pilot/source-pilot.pdf --layout .local/ket-pilot/layout.json --audio-source D:/EIU/KETPET_Extensions/KET_SB_2020/audio --output .local/ket-pilot/content
```

Lệnh dùng PDF nhiều trang hoặc thư mục ảnh JPEG đánh số `1.jpg`, `2.jpg`, v.v. Bản thử local đã có phiên bản 1. Khi điều chỉnh ô hoặc nội dung, đặt phiên bản mới trước khi chạy. `rubric.private.json` và ảnh, audio gốc được giữ cục bộ. Thư mục `Content__Root` chỉ chứa nội dung đã đóng gói để trình đọc sử dụng.

## Chấm bài sau khi học sinh hoàn tất

Mỗi bản KET dùng phiếu chấm ở `<Content__RubricRoot>/<lessonId>/v<version>.json`. Bản thử local dùng `ket-unit1-pdf/v2` và `ket-student-book/v1`, với các mục chấm đã có cho trang 8–10. Giáo viên bấm **Chấm bài** hoặc **Mở câu để nhận xét**. Ví dụ chạy script bên dưới dùng gói thử gốc `ket-a2-pilot` khi cần kiểm tra ngoài lớp.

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
