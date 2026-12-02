# Triển khai thử trên english.mathbook.vn

Gói tải lên gồm API ASP.NET Core, frontend Vite và PDF mẫu. Hướng dẫn giả định server Linux có systemd, Nginx cùng máy với ứng dụng, chứng chỉ HTTPS của domain, ASP.NET Core Runtime 10 tại `/usr/bin/dotnet` và cổng loopback 5078 còn trống. MariaDB cần sẵn DB `mathbook_english1` và tài khoản cùng tên. Chỉnh host và port DB trong tệp cấu hình nếu MariaDB ở máy khác.

## Build trên máy phát triển

Chạy PowerShell 7.4+ với .NET SDK và Node theo phiên bản trong repo.

```powershell
pwsh -NoProfile -File deploy/build-release.ps1
```

Chép tệp `.local/releases/english-mathbook-*.tar.gz` vừa tạo lên server, rồi giải nén và vào thư mục trong gói.

## Cấu hình server lần đầu

Tạo tài khoản dịch vụ và cài cấu hình. Nếu tài khoản hoặc tệp cấu hình đã có, giữ cấu hình hiện tại và đối chiếu từng mục trước khi cập nhật.

```bash
sudo useradd --system --user-group --home-dir /var/lib/ilw-english --shell /usr/sbin/nologin ilw-english
sudo install -d -m 0750 /etc/ilw-english
sudo install -m 0600 classroom.env.example /etc/ilw-english/classroom.env
sudoedit /etc/ilw-english/classroom.env
sudo install -m 0644 ilw-english.service /etc/systemd/system/ilw-english.service
sudo systemctl daemon-reload
```

Điền mật khẩu DB vào `Password=` trong tệp vừa mở. Gói build chỉ có giá trị mẫu. Nếu server đã có STUN/TURN, cấu hình các biến tương ứng ở đó. Kết nối giữa hai mạng có thể không thiết lập được qua một số NAT khi chưa có TURN.

Thêm hai khối từ `nginx-location.conf` vào server block HTTPS đang phục vụ `english.mathbook.vn`. Nếu khối tương ứng đã tồn tại, cập nhật nó để tránh khai báo trùng. Sau đó kiểm tra và nạp lại cấu hình.

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## Khởi tạo DB và chạy

Sao lưu DB nếu đã có dữ liệu, rồi chạy migration khi có quyền thay đổi schema. Migration và tạo admin chạy riêng với thao tác đổi phiên bản. Dùng mật khẩu admin riêng khi script hỏi. Nếu tên admin đã tồn tại, lệnh giữ nguyên mật khẩu.

```bash
sudo bash deploy.sh migrate
sudo bash deploy.sh create-admin minhngoc
sudo bash deploy.sh deploy
sudo systemctl enable ilw-english.service
curl -fsS https://english.mathbook.vn/health/ready
```

Mở [trang quản trị](https://english.mathbook.vn/admin), đăng nhập, tạo hồ sơ và lớp thử. Mở hai link trong hai phiên Chrome, kiểm tra có kết nối WebSocket và chia sẻ được màn hình.

Khi cập nhật, giải nén gói mới và chạy `sudo bash deploy.sh deploy` từ thư mục của gói. Chạy bước migration trước nếu phiên bản có thay đổi schema. Script quay về bản ứng dụng trước nếu bản mới không đạt kiểm tra trên loopback. Khôi phục DB là thao tác riêng từ bản sao lưu. Giữ thư mục `/var/lib/ilw-english` để các link đã cấp tiếp tục giải mã được sau khi nâng cấp.

[Hướng dẫn Nginx cho ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/linux-nginx?view=aspnetcore-10.0) · [Chuyển tiếp WebSocket trong Nginx](https://nginx.org/en/docs/http/websocket.html)
