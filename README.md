# Ký PDF

Đăng nhập → tải ảnh chữ ký (lưu theo tài khoản) → chọn PDF → kéo vùng ký → tải PDF đã ký.
Server không lưu file PDF; danh sách file đã ký chỉ giữ trong trang đang mở.

## Deploy (VPS có Docker)

```bash
cp .env.example .env    # điền APP_ORIGIN, APP_USERNAME, APP_PASSWORD
./scripts/deploy.sh     # build + chạy; tạo/cập nhật tài khoản theo .env
./scripts/down.sh       # dừng, giữ dữ liệu  (--volumes: xoá sạch)
```

Đổi mật khẩu: sửa `APP_PASSWORD` trong `.env` rồi chạy lại `deploy.sh` (mọi phiên cũ bị đăng xuất).

App chỉ lắng nghe `127.0.0.1:APP_PORT`; đặt reverse proxy HTTPS phía trước, ví dụ Nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    client_max_body_size 11m;
}
```

Hoặc Caddy: `sign.example.com { reverse_proxy 127.0.0.1:3000 }`.

## Bảo mật

- Đăng nhập: 5 lượt/phút/IP; sai 5 lần liên tiếp khoá tài khoản 15 phút; thời gian phản hồi không lộ username.
- Phiên: cookie `HttpOnly; SameSite=Strict` (+ `Secure` khi https), DB chỉ lưu SHA-256; đăng xuất thu hồi ngay; hết hạn sau 8 giờ.
- CSRF: kiểm `Origin` = `APP_ORIGIN` ở mọi request ghi.
- Upload: kiểm magic bytes, PDF ≤ 10 MB, ảnh ≤ 2 MB; ký 20 lượt/phút/tài khoản.
- Header: CSP có nonce, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`.
- Container: non-root, read-only rootfs, `cap_drop: ALL`, `no-new-privileges`.
- Giới hạn: rate limit + phiên nằm trong SQLite → chạy 1 instance.

## Dev

```bash
npm install
APP_ORIGIN=http://localhost:3000 APP_USERNAME=admin APP_PASSWORD=Admin1234 npm run dev
npm test && npm run lint && npm run typecheck
```
