# Triển khai thử english.mathbook.vn trên Windows Server

Gói IIS gồm frontend Vite, API ASP.NET Core .NET 10 và PDF mẫu. Phía server cần Windows Server x64, IIS có WebSocket Protocol, ASP.NET Core 10 Hosting Bundle và PowerShell 7.4+. IIS cần một website riêng, HTTPS binding với chứng chỉ hợp lệ cho `english.mathbook.vn`, và một app pool riêng dùng ApplicationPoolIdentity, x64 và **No Managed Code**. Script dùng chính website và binding đó.

## Build và cấu hình

```powershell
pwsh -NoProfile -File deploy/build-release.ps1
```

Upload ZIP từ `.local/releases`, giải nén rồi mở PowerShell 7 với quyền quản trị tại thư mục gói. Tạo thư mục cấu hình một lần, giữ ACL của server nếu thư mục đã tồn tại.

```powershell
$root = Join-Path $env:ProgramData 'ILW-English'
New-Item -ItemType Directory -Path $root -Force
icacls.exe $root /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)(F)' '*S-1-5-18:(OI)(CI)(F)'
Copy-Item .\settings.example.json (Join-Path $root 'settings.local.json')
notepad (Join-Path $root 'settings.local.json')
```

Điền mật khẩu DB vào connection string trong `settings.local.json`. Database và user mặc định là `mathbook_english1`. Đổi host và port nếu MariaDB ở máy khác. Nếu có STUN/TURN, điền các trường tương ứng. Chuẩn bị lần đầu bằng một thư mục IIS hợp lệ để script có đường dẫn quay lại nếu bản mới lỗi.

## Triển khai

Sao lưu DB trước nếu đã có dữ liệu. Sau khi duyệt thay đổi schema, chạy migration và tạo admin. Nhập mật khẩu admin riêng khi được hỏi. Chạy lại bước tạo admin sẽ giữ mật khẩu đã có.

```powershell
.\Deploy-Iis.ps1 -Action Migrate
.\Deploy-Iis.ps1 -Action CreateAdmin -AdminUsername minhngoc
.\Deploy-Iis.ps1 -Action Deploy
```

Nếu tên site trong IIS khác tên domain, dùng `-SiteName 'Tên site trong IIS'`. Kiểm tra luôn dùng HTTPS hostname `english.mathbook.vn`. Nếu binding HTTPS dùng IP cụ thể, truyền `-ProbeAddress 'IP cục bộ của binding'` cho lệnh Deploy.

Script tạo một thư mục riêng cho từng bản, điền cấu hình vào `web.config`, cấp quyền cho app pool và đổi đường dẫn site. Script kiểm tra đúng phiên bản, readiness và trang admin qua HTTPS. Nếu lỗi, script quay lại đường dẫn IIS trước đó. Khôi phục DB dùng bản sao lưu riêng. Giữ thư mục `keys` dưới `$root` khi cập nhật để các link đã cấp tiếp tục dùng được.

Sau khi chạy, mở [trang quản trị](https://english.mathbook.vn/admin), đăng nhập và thử hai link trong Chrome để xác nhận WebSocket và chia sẻ màn hình. Lệnh `-Action Prepare` tạo thư mục triển khai để kiểm tra cấu hình trước, chưa đổi site IIS.

[Hosting ASP.NET Core trên IIS](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/iis/?view=aspnetcore-10.0) · [WebSocket Protocol trong IIS](https://learn.microsoft.com/en-us/iis/configuration/system.webserver/websocket)
