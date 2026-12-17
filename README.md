# ParkSmart Card System — Hệ Thống Quản Lý Thẻ Thông Minh Khu Vui Chơi & Giải Trí

Giải pháp tích hợp **Java Card 2.2.2 Applet (JCIDE)** + **Local PC/SC Backend Bridge (Node.js/TypeScript)** + **Web Frontend & 3D Card Studio (React/Vite/Tailwind)** phục vụ quản lý thẻ thông minh toàn diện tại khu vui chơi giải trí.

[Hướng dẫn v3.0 cho JCIDE, mock, migration và VietQR](docs/DEMO_GUIDE_JCIDE.md) · [Đặc tả APDU](docs/APDU_SPECIFICATION.md)

## Cấu Trúc Monorepo

```text
project/
├── applet/
│   ├── src/parkcard/ParkCardApplet.java          # Applet Java Card 2.2.2 (AID: 112233445501)
│   └── apdu-test-scripts/                        # Kịch bản /select, /send chạy trên JCIDE Debug Shell
├── backend/
│   └── src/
│       ├── smartcard/
│       │   ├── pcscBridge.ts                     # Kết nối Windows PC/SC (JAVACOS) & Hàng đợi APDU tuần tự
│       │   ├── apduBuilder.ts                    # Đóng gói lệnh APDU & giải mã Status Word ISO 7816-4
│       │   ├── cardCodec.ts                      # Mã hóa/Giải mã JSON <-> 128-Byte EEPROM + CRC-16
│       │   ├── rsaVerifier.ts                    # Xác thực chữ ký RSA-1024 bằng node:crypto JWK
│       │   └── mockCardSimulator.ts              # Mô phỏng applet và lưu trạng thái đã mã hóa
│       ├── routes/                               # REST API cho 4 phân hệ nghiệp vụ
│       ├── services/                             # Xử lý nghiệp vụ thẻ & kho dữ liệu mẫu
│       ├── db/seed.ts                           # Khởi tạo dữ liệu cho backend/prisma/schema.prisma
│       └── server.ts                             # Express Server chạy tại http://localhost:3001
├── frontend/
│   └── src/
│       ├── components/card/                      # SmartCardVisual (1.586:1 lật 2 mặt) & CardDesigner (PNG)
│       ├── components/inspector/                 # ApduLogDrawer & CryptoInspectorPanel (128B Memory Map)
│       └── pages/                                # Giao diện đầy đủ cho 4 Phân hệ nghiệp vụ
└── docs/
    ├── APDU_SPECIFICATION.md                     # Đặc tả tập lệnh APDU & Bố cục bộ nhớ 128-byte
    └── DEMO_GUIDE_JCIDE.md                       # Hướng dẫn cấu hình JCIDE & kịch bản trình diễn
```

## Chạy Nhanh Dự Án

```powershell
# 1. Cài đặt dependencies cho toàn bộ workspace (chỉ cần chạy 1 lần)
npm install

# Nâng cấp SQLite từ main, tự bỏ qua nếu đã ở v3
python backend/prisma/upgrade-v3.py
npm --prefix backend run db:push
npm --prefix backend run db:seed

# 2. Chạy Backend Bridge tại http://localhost:3001
npm run dev:backend

# 3. Mở terminal thứ 2 chạy Web Frontend tại http://localhost:5173
npm run dev:frontend
```

## Deploy Bằng Docker

Chạy toàn bộ hệ thống (Backend Bridge + Web Frontend qua nginx) bằng Docker Compose:

```powershell
# 1. Tạo file cấu hình bí mật (chỉ lần đầu) rồi sửa AUTH_SECRET / ADMIN_PASSWORD
copy .env.docker.example .env

# 2. Build & chạy
docker compose up -d --build

# 3. Mở http://localhost:8080  (đổi cổng bằng WEB_PORT trong .env)
```

- `frontend` (nginx) phục vụ bản build Vite và reverse proxy `/api` sang `backend:3001`.
- `backend` chạy `CARD_MODE=mock` (thẻ ảo) vì PC/SC (`winscard.dll`) chỉ có trên Windows; muốn dùng đầu đọc thật/JCIDE hãy chạy backend trực tiếp trên Windows (`npm run dev:backend`).
- CSDL SQLite nằm trên volume `parkcard-data` (`/data/parksmart.db`), schema tự đồng bộ (`prisma db push`) và dữ liệu mẫu tự seed khi khởi động.
- Lệnh hữu ích: `docker compose ps`, `docker compose logs -f backend`, `docker compose down` (giữ dữ liệu), `docker compose down -v` (xóa cả CSDL).

## Design System

Giao diện dùng design system **ParkSmart Neutral** (v2), làm theo luật của skill design-taste-frontend (`.claude/skills/design-taste-frontend`): nền trung tính, một màu nhấn xanh dương, viền mảnh, chữ Manrope. Component dùng chung nằm trong `frontend/src/components/ui`. Chi tiết xem [design-system/parksmart/MASTER.md](design-system/parksmart/MASTER.md).
