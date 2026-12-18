#!/usr/bin/env bash
# Dừng app. Mặc định giữ dữ liệu (tài khoản, chữ ký); thêm --volumes để xoá sạch.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [ "${1:-}" = "--volumes" ]; then
  echo "==> Dừng app và XOÁ dữ liệu (tài khoản, chữ ký đã lưu)"
  docker compose down --volumes
else
  echo "==> Dừng app (giữ dữ liệu)"
  docker compose down
fi
