#!/usr/bin/env bash
# Build + chạy app bằng docker compose. Tài khoản lấy từ APP_USERNAME/APP_PASSWORD trong .env
# (app tự tạo mới hoặc cập nhật mật khẩu lúc khởi động; đổi mật khẩu thì mọi phiên cũ bị đăng xuất).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

[ -f .env ] || { echo "Thiếu file .env — chạy: cp .env.example .env rồi điền giá trị"; exit 1; }
# Không `source .env`: mật khẩu chứa $ ; & ( sẽ bị shell hiểu sai. Chỉ đọc đúng giá trị như docker compose.
env_get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- | tr -d '\r'; }
for key in APP_ORIGIN APP_USERNAME APP_PASSWORD; do
  [ -n "$(env_get "$key")" ] || { echo "Thiếu $key trong .env"; exit 1; }
done
APP_ORIGIN="$(env_get APP_ORIGIN)"
APP_PORT="$(env_get APP_PORT)"

echo "==> Build và khởi động"
docker compose up -d --build --remove-orphans

echo "==> Chờ app sẵn sàng"
cid="$(docker compose ps -q app)"
for _ in $(seq 1 30); do
  status="$(docker inspect -f '{{.State.Health.Status}}' "$cid" 2>/dev/null || echo starting)"
  if [ "$status" = "healthy" ]; then
    docker compose logs app | grep '"seed-user"' | tail -1 || true
    echo "==> Xong: ${APP_ORIGIN} (nội bộ 127.0.0.1:${APP_PORT:-3000})"
    exit 0
  fi
  sleep 2
done

echo "!! App không lên được. Log gần nhất:"
docker compose logs --tail 40 app
exit 1
