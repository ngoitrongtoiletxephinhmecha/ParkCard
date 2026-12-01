# HƯỚNG DẪN CHẠY DEMO & KIỂM THỬ TOÀN BỘ (PHÂN QUYỀN USER & ADMIN + JCIDE PC/SC)

## 1. Cấu Hình & Biên Dịch Applet Trên JCIDE (Java Card 2.2.2)

1. Mở phần mềm **JCIDE** → **File -> New -> Project -> Java Card Project**:
   - **Project Name**: `ParkCardApplet`
   - **Java Card Kit Version**: Chọn **`2.2.2`**
2. Copy nội dung file `applet/src/parkcard/ParkCardApplet.java` vào package `parkcard`.
3. Thiết lập **AID bắt buộc** (*Chuột phải Project -> Properties -> Java Card Applet*):
   - **Package (`parkcard`) AID**: `11 22 33 44 55` (`0x11, 0x22, 0x33, 0x44, 0x55`)
   - **Applet (`ParkCardApplet`) AID**: `11 22 33 44 55 01` (`0x11, 0x22, 0x33, 0x44, 0x55, 0x01`)
4. Bấm **Build Project (F7)** → Bật **`Simulator:Default`** kết nối đầu đọc ảo **`JAVACOS Virtual Contact Reader 0`** → **Start/Debug (F5)** để JCIDE nạp và cài đặt Applet `112233445501`.

---

## 2. Khởi Động Backend Bridge & Web Frontend

Mở **2 cửa sổ Terminal** tại thư mục gốc `d:\Workspace\JavaCard\project`:

```powershell
# Terminal 1: Chạy Local Backend Bridge tại http://localhost:3001
npm run dev:backend
```

```powershell
# Terminal 2: Chạy Web Frontend tại http://localhost:5173
npm run dev:frontend
```

Mở trình duyệt truy cập **`http://localhost:5173`**.
- Trên thanh trên cùng của màn hình **Cổng Đăng Nhập**, chọn **`PC/SC (JCIDE)`** nếu đã bật JCIDE (hoặc bấm **`Mock Mode`** để test ngay trong bộ nhớ mà chưa cần mở JCIDE).

---

## 3. Thông Tin Đăng Nhập & Khay Nhiều Thẻ Ảo Mặc Định

| Vai trò / Phôi thẻ | Phương thức xác thực | Thông tin mặc định |
|---|---|---|
| **ADMIN** *(Quản trị & Quầy vé)* | Tài khoản Quản trị viên | Tài khoản: `admin` / Mật khẩu: `admin123`<br>Khóa Admin PUK trên thẻ: `99999999` |
| **SLOT-01** *(Thẻ #1 — Đang cắm sẵn)* | Chạm Thẻ + Mã PIN | Chủ thẻ: **Nguyễn Minh Anh** (`PK-2026-0001` • Gold VIP)<br>Mã PIN: `123456` • Số dư: `850.000 ₫` |
| **SLOT-02** *(Thẻ #2 — Bấm để đút vào)* | Chạm Thẻ + Mã PIN | Chủ thẻ: **Trần Quốc Bảo** (`PK-2026-0042` • Standard Pass)<br>Mã PIN: `111111` • Số dư: `210.000 ₫` *(Dùng để test bị chặn ở khu VIP!)* |
| **SLOT-03** *(Phôi Thẻ Trắng #3)* | Chưa phát hành | Phôi thẻ trắng tinh sẵn sàng để Admin phát hành thẻ mới mà không ghi đè thẻ cũ |
| **Nút `+ Lấy thêm Phôi Thẻ Trắng mới`** | Không giới hạn số lượng | Tạo thêm `SLOT-04`, `SLOT-05`... độc lập hoàn toàn (cả trên Mock lẫn nạp đổi xuống JCIDE) |

---

## 4. Kịch Bản Kiểm Thử Toàn Diện (Từ A → Z)

### Bước 1 — Test quyền `ADMIN`: Phát hành thẻ mới & Kiểm tra kỹ thuật APDU
1. Tại màn hình Cổng Đăng Nhập, ở khung phải (**Cổng Quản Trị & Vận Hành**), đăng nhập với `admin` / `admin123`.
2.*(Nếu dùng thẻ trắng mới nạp trên JCIDE)*: Vào **Phân hệ 01 → Tab "Phát hành thẻ mới"**, nhập họ tên khách hàng, chọn gói *Gold VIP*, số dư *500.000 ₫*, mã PIN *123456* → Bấm **Phát hành & Ghi 128-Byte lên Thẻ**.
3. Bấm nút **APDU Inspector** góc trên phải:
   - Tab **APDU Trace & Console**: Xem trực tiếp từng lệnh `TX ->` / `RX <-` và thử bắn lệnh thô `80 10 00 00 08`.
   - Tab **128B EEPROM & Crypto Inspector**: Xem bảng giải mã 13 phân đoạn trên khối 128-byte kèm mã `CRC-16`.
4. Vào **Phân hệ 04 (Quản Trị & Vận Hành)**: Thử Thêm / Sửa / Xóa một trò chơi hoặc gói vé.
5. Bấm nút **"Đổi Vai Trò / Đăng Xuất"** góc trên bên phải để quay ra Cổng Đăng Nhập (lệnh `INS_LOGOUT_PIN 0x28` sẽ tự động khóa phiên PIN trên chip thẻ).

---

### Bước 2 — Test quyền `USER`: Kiosk Du Khách Tự Phục Vụ
1. Tại màn hình Cổng Đăng Nhập, ở khung trái (**Kiosk Tự Phục Vụ Du Khách**), kiểm tra thẻ đã hiện mã `PK-2026-...` và trạng thái `Còn 3/3 lượt thử`.
2. Nhập mã PIN `123456` → Bấm **Mở Khóa Thẻ & Vào Kiosk Du Khách**.
3. Kiểm tra sự khác biệt của quyền `USER`:
   - **Không có** Phân hệ 04 (CRUD Quản trị), **không có** tab Phát hành thẻ mới, **không có** mục Admin Mở khóa PUK và **không có** bảng bắn Raw APDU.
   - Tại **Dịch vụ 01 (Thẻ Của Tôi & Ví Điện Tử)**:
     - Sửa thử *Số điện thoại* hoặc *CCCD/Email* → Lưu lên thẻ thành công; trong khi các trường nhạy cảm như *Họ tên*, *Hạng gói vé*, *Hạn sử dụng* bị khóa chỉ đọc (và nếu cố gửi API giả mạo lên Backend cũng bị chặn).
     - Qua tab **Nạp tiền Ví Kiosk**: Nạp thử `+200.000 ₫` → Số dư trên mặt thẻ 3D và điểm thưởng tăng ngay lập tức.
     - Qua tab **Mẫu thẻ & Tải PNG**: Đổi màu phôi thẻ, lật xem 2 mặt 3D và bấm **Xuất PNG Mặt trước / Cả 2 Mặt**.
   - Tại **Dịch vụ 02 (Khu Trò Chơi & Chạm Thẻ)**: Chọn một trò chơi và bấm **Chạm Thẻ Của Tôi Để Vào Chơi** → Tự động giảm giá theo hạng thẻ, trừ ví trên khối 128-byte và cộng điểm thưởng.
   - Tại **Dịch vụ 03 (Check-in, Đặt Giờ & Đổi Quà)**: Bấm Check-in cổng, đặt 1 khung giờ FastPass và đổi 1 phần quà bằng điểm tích lũy trên thẻ.
4. Bấm **"Đổi Vai Trò / Đăng Xuất"** để quay lại Cổng Đăng Nhập.

---

### Bước 3 — Kịch Bản Đinh Khi Báo Cáo: `USER` Nhập Sai PIN 3 Lần Bị Khóa → `ADMIN` Giải Cứu Bằng PUK!
1. Đứng tại khung trái (**Kiosk Du Khách — USER**), bấm nút **"Test bấm PIN sai"** (hoặc tự gõ `000000`) liên tiếp **3 lần**:
   - Lần 1: Báo sai PIN, thanh trạng thái tụt còn **2/3 lượt** (`SW=63C2`).
   - Lần 2: Báo sai PIN, thanh trạng thái tụt còn **1/3 lượt** (`SW=63C1`).
   - Lần 3: Báo **THẺ ĐÃ BỊ KHÓA BẢO MẬT (`SW=63C0` → `6983`)!**
2. Lúc này khung Kiosk của `USER` bị khóa đỏ hoàn toàn — khách không thể nhập PIN (kể cả PIN đúng `123456`) để vào được nữa!
3. Nhìn sang khung phải (**Cổng Quản Trị — ADMIN**), đăng nhập `admin` / `admin123`.
4. Vào **Phân hệ 01 → Tab "Mã PIN & Mở khóa PUK"** (hoặc **Phân hệ 04 → Tab "Admin PUK & Xóa Trắng Thẻ"**):
   - Nhập khóa Admin Master PUK `99999999` và đặt lại PIN mới `123456` → Bấm **Thực thi Mở Khóa Thẻ (PUK)**.
   - Thẻ báo mở khóa thành công (`SW=9000`), khôi phục **3/3 lượt thử**!
5. Bấm **Đổi Vai Trò / Đăng Xuất**, quay lại khung **Kiosk Du Khách (USER)**, nhập PIN `123456` → Đăng nhập lại thành công và toàn bộ số dư, điểm thưởng, lịch sử trên khối 128-byte vẫn còn nguyên vẹn 100%!

---

### Bước 4 — Kịch Bản Báo Cáo Giai Đoạn 2 (Mốc 2: Bảo Mật AES-128 Key-Wrap & RSA-1024)

*(Lưu ý trên JCIDE: Nếu trước đó bạn đã nạp bản `.cap` của Mốc 1, hãy copy lại file `ParkCardApplet.java` mới nhất vào JCIDE -> Build (F7) -> Chạy lại Simulator để thẻ nâng cấp lên Applet v2.0 hỗ trợ AES-128 & RSA-1024).*

1. **Chứng minh Dữ liệu trên EEPROM đã được Mã hóa `AES-128-CBC` & Cơ chế Bọc Khóa Kép (Key-Wrapping):**
   - Đăng nhập **ADMIN** (`admin` / `admin123`), bấm nút **Crypto Inspector (AES & RSA)** ở góc dưới Sidebar trái.
   - Tại tab **AES-128 & Bọc Khóa PIN**:
     - Quan sát ô **1. BẢN MÃ LƯU TRỰC TIẾP TRÊN EEPROM (128 Bytes)**: Toàn bộ là chuỗi Hex ngẫu nhiên không thể đọc trộm được khi chưa có PIN.
     - Bấm nút **"Chụp Mốc Đối Chứng"** để lưu lại `Wrapped DEK (16B)` và `Ciphertext (128B)` hiện tại.
     - Ra ngoài **Phân hệ 01 → Tab "Mã PIN & Mở khóa PUK"**, đổi mã PIN từ `123456` sang `654321`.
     - Mở lại **Crypto Inspector → Bấm Làm mới**: Hệ thống hiện khung xanh xác nhận **`KeyWrapVersion` tăng lên**, **`Wrapped DEK (16B)` đã đổi sang bản bọc mới**, trong khi **`128-Byte Bản Mã EEPROM giữ nguyên 100% từng byte`** và giải mã không mất dữ liệu!
2. **Chứng minh Chống Thẻ Giả bằng `RSA-1024 Challenge-Response` (JWK `node:crypto`):**
   - Trong **Crypto Inspector**, chuyển sang tab **Xác Thực Thẻ RSA-1024**:
     - Xem `SHA-256 Key Fingerprint` và chuỗi khóa công khai định dạng **JWK (`n`, `e`)** trích xuất trực tiếp từ thẻ.
     - Bấm **"Test Xác Thực Thẻ Thật (RSA-1024)"**: Backend sinh 16 byte `Challenge` ngẫu nhiên gửi xuống thẻ ký bằng Private Key trong chip → Báo xanh **`VERIFIED — THẺ THẬT CHÍNH HÃNG`**!
     - Bấm **"Giả Lập Thẻ Clone / Sai Chữ Ký"**: Hệ thống đảo thử 1 bit chữ ký → Bộ kiểm định JWK `node:crypto` lập tức phát hiện và báo đỏ **`REJECTED — PHÁT HIỆN CHỮ KÝ / THẺ GIẢ MẠO`**!

---

### Bước 5 — Kịch Bản Báo Cáo Giai Đoạn 3 (Mốc 3: CSDL SQLite/Prisma & Đồng Bộ Giao Dịch Nguyên Tử 2 Pha)

1. **Kiểm tra Lưu trữ bền vững trên SQLite (`backend/prisma/parksmart.db`):**
   - Đăng nhập **ADMIN** → Vào **Phân hệ 04 → Tab "CSDL Thẻ & Sổ Cái Nguyên Tử"** để xem trực tiếp bảng `CardMember` (kèm dấu vân tay khóa `RSA-1024`, mã kiểm tra `CRC-16`, `Tx#`) và bảng `CardTransaction`.
   - Bạn có thể tạo thẻ mới, thêm trò chơi/gói vé/kho quà mới, tắt hẳn server Backend rồi bật lại → **Mọi thẻ trên Khay Thẻ và toàn bộ lịch sử giao dịch vẫn còn nguyên 100% từ SQLite**!
   - *(Tùy chọn mở giao diện quản lý bảng trực quan của Prisma)*: Chạy `npm run db:studio` ở terminal.
2. **Chứng minh Đồng bộ Giao dịch Nguyên tử & Tự động Rollback Bù trừ (Two-Phase Commit & Compensating Rollback):**
   - Tại **Phân hệ 01**, mở khóa PIN thẻ bất kỳ → Quan sát hộp **Mốc 3: Đồng bộ Nguyên tử SQLite** bên dưới thẻ 3D báo xanh **`IN SYNC 100% ✓`** (`Thẻ EEPROM: Tx#N` khớp `SQLite DB: Tx#N`).
   - Chuyển sang tab **Nạp tiền Ví thẻ**, chọn mệnh giá `+200k` rồi bấm nút màu vàng **"Test Lỗi CSDL → Tự Động Rollback Thẻ"**:
     - **Pha 1:** Hệ thống ghi `+200.000 ₫` xuống EEPROM Thẻ thông minh thành công.
     - **Pha 2:** Giả lập sự cố mất kết nối SQLite ngay lúc commit CSDL.
     - **Cơ chế Bù trừ Tự động:** Hệ thống lập tức bắn lệnh `INS_WRITE_DATA (0x30)` khôi phục nguyên trạng 128-byte cũ trả lại cho Thẻ thông minh!
     - Mở **APDU Inspector** (sẽ thấy 2 lệnh `INS_WRITE_DATA` liên tiếp: 1 lần ghi thử + 1 lần ghi hoàn trả Rollback) và mở **Phân hệ 04 → Sổ Cái Nguyên Tử** (sẽ thấy bản ghi kiểm toán `ROLLED_BACK`), trong khi số dư Thẻ và SQLite vẫn khớp nhau tuyệt đối không lệch 1 đồng!
