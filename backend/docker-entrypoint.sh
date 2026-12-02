#!/bin/sh
set -e

# Đồng bộ schema Prisma vào SQLite trên volume /data (tạo DB mới nếu chưa có).
# Seed dữ liệu mẫu được backend tự chạy khi khởi động (ensureDatabaseSeeded).
echo "[entrypoint] prisma db push -> ${DATABASE_URL}"
/app/node_modules/.bin/prisma db push --skip-generate --schema prisma/schema.prisma

exec "$@"
