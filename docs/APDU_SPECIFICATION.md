# ĐẶC TẢ GIAO THỨC APDU & BỐ CỤC BỘ NHỚ 128-BYTE (PARKSMART CARD SYSTEM)

## 1. Định Danh Applet (Java Card 2.2.2)
| Tham số | Giá trị Hex | Định dạng mảng Byte trên JCIDE |
|---|---|---|
| **Package Name** | `parkcard` | — |
| **Package AID** | `1122334455` | `0x11, 0x22, 0x33, 0x44, 0x55` |
| **Applet Class** | `parkcard.ParkCardApplet` | — |
| **Applet AID** | `112233445501` | `0x11, 0x22, 0x33, 0x44, 0x55, 0x01` |
| **CLA riêng** | `0x80` | Chuẩn ISO 7816-4 Proprietary |

---

## 2. Bảng Tập Lệnh APDU (Mốc 1 & Dự Phòng Mở Rộng Mốc 2)

| Lệnh | CLA | INS | P1 | P2 | Lc / Le | Dữ liệu gửi (C-APDU Data) | Phản hồi (R-APDU) |
|---|---|---|---|---|---|---|---|
| `SELECT` | `00` | `A4` | `04` | `00` | `Lc=06` | `11 22 33 44 55 01` | `9000` |
| `INS_GET_STATUS` | `80` | `10` | `00` | `00` | `Le=08` | *(Không)* | `[8B Status] + 9000` |
| `INS_SETUP_PIN` (Thẻ trắng) | `80` | `20` | `00` | `00` | `Lc=04..08` | `[PIN ASCII 4..8 số]` | `9000` |
| `INS_SETUP_PIN` (Cấp lại) | `80` | `20` | `01` | `00` | `Lc=0C..10` | `[AdminKey 8B][PIN 4..8B]` | `9000` |
| `INS_VERIFY_PIN` | `80` | `22` | `00` | `00` | `Lc=04..08` | `[PIN ASCII 4..8 số]` | `9000` hoặc `63Cx` / `6983` |
| `INS_CHANGE_PIN` | `80` | `24` | `00` | `00` | `Lc=var` | `[oldLen 1B][oldPin][newLen 1B][newPin]` | `9000` hoặc `63Cx` |
| `INS_UNBLOCK_PIN` (Admin) | `80` | `26` | `00` | `00` | `Lc=08` hoặc `0C..10` | `[AdminKey 8B][NewPin tùy chọn]` | `9000` hoặc `6982` |
| `INS_LOGOUT_PIN` | `80` | `28` | `00` | `00` | `00` | *(Không)* | `9000` |
| `INS_WRITE_DATA` | `80` | `30` | `00` | `00` | `Lc=80` (128B) | `[128-Byte Customer Block]` | `9000` (Cần PIN Validated) |
| `INS_READ_DATA` (Đầy đủ) | `80` | `32` | `00` | `00` | `Le=80` (128B) | *(Không)* | `[128-Byte Data] + 9000` |
| `INS_READ_DATA` (Peek 20B) | `80` | `32` | `01` | `00` | `Le=14` (20B) | *(Không)* | `[20-Byte Header] + 9000` |
| `INS_CLEAR_CARD` (Xóa thẻ) | `80` | `34` | `00` | `00` | `Lc=08` | `[AdminKey 8B]` | `9000` |
| `INS_READ_CIPHERTEXT` *(Mốc 2)* | `80` | `36` | `00` | `00` | `Le=A2` (162B) | *(Không)* | `[KeyVer 2B][IV 16B][WrappedDEK 16B][Cipher 128B]` |
| `INS_GET_PUBKEY_MOD` *(Mốc 2)* | `80` | `40` | `00` | `00` | `Le=80` (128B) | *(Không)* | `[128B RSA-1024 Modulus] + 9000` |
| `INS_GET_PUBKEY_EXP` *(Mốc 2)* | `80` | `42` | `00` | `00` | `Le=03` (3B) | *(Không)* | `[3B Exponent: 01 00 01] + 9000` |
| `INS_SIGN_CHALLENGE` *(Bước 1)* | `80` | `44` | `01` | `00` | `Lc=10` (16B) | `[16B Random Challenge]` | `9000` (Ký bằng RSA-1024 Private Key) |
| `INS_SIGN_CHALLENGE` *(Bước 2)* | `80` | `44` | `02` | `00` | `Le=80` (128B) | *(Không)* | `[128B RSA-SHA1 Signature] + 9000` |
| `INS_GEN_RSA_KEYPAIR` *(Mốc 2)* | `80` | `46` | `00` | `00` | `Lc=08` | `[AdminKey 8B]` | `9000` (Sinh mới cặp khóa RSA-1024) |

### Cấu trúc 8 Byte trả về của `INS_GET_STATUS (0x10)`
- `Byte[0..1]`: Phiên bản Applet (`0x01, 0x00` -> `v1.0`)
- `Byte[2]`: Cấp độ bảo mật (`0x01` = Mốc 1 Plaintext+PIN; `0x02` = Mốc 2 AES-128+RSA-1024)
- `Byte[3]`: `pinInitialized` (`0x01` = Đã tạo PIN, `0x00` = Thẻ trắng)
- `Byte[4]`: `pinValidated` (`0x01` = Phiên hiện tại đã mở khóa PIN)
- `Byte[5]`: `pinTriesRemaining` (`0x03` -> `0x02` -> `0x01` -> `0x00`)
- `Byte[6]`: `dataInitialized` (`0x01` = Đã ghi khối 128-byte)
- `Byte[7]`: `pinLocked` (`0x01` = Thẻ đang bị khóa do sai PIN đủ 3 lần)

### Bảng Mã Phản Hồi Status Word (SW1-SW2)
- `9000`: Thực thi thành công (`SW_NO_ERROR`).
- `63C2`: Sai mã PIN lần 1 — Còn **2** lượt thử.
- `63C1`: Sai mã PIN lần 2 — Còn **1** lượt thử cuối.
- `63C0`: Sai mã PIN lần 3 — **Thẻ chính thức bị khóa!**
- `6983`: Thẻ đang ở trạng thái **KHÓA PIN** (`SW_FILE_INVALID` / Authentication blocked) — Từ chối kể cả khi nhập đúng PIN cho tới khi Admin gửi `INS_UNBLOCK_PIN (0x26)`.
- `6982`: Chưa xác thực PIN trước khi đọc/ghi 128-byte, hoặc nhập sai khóa Admin Master PUK (`99999999`).
- `6985`: Thẻ trắng chưa tạo PIN hoặc gọi tạo PIN lần đầu trên thẻ đã có PIN.
- `6A80`: Định dạng mã PIN không hợp lệ (chỉ nhận chữ số ASCII `'0'..'9'`).

---

## 3. Bản Đồ Bộ Nhớ Khối Dữ Liệu Khách Hàng 128-Byte (`EEPROM`)

| Offset | Kích thước | Trường dữ liệu | Kiểu mã hóa | Ghi chú |
|---|---|---|---|---|
| `00..01` | 2 bytes | `magic` | ASCII `0x50 0x53` | Hằng số nhận diện `"PS"` (ParkSmart) |
| `02` | 1 byte | `status` | UInt8 | `0`: Trắng, `1`: Hoạt động, `2`: Ngưng, `3`: Checked-in |
| `03` | 1 byte | `tier` | UInt8 | `1`: Standard, `2`: Silver, `3`: Gold VIP, `4`: Unlimited |
| `04..19` | 16 bytes | `cardId` | ASCII (Null-padded) | Ví dụ: `"PK-2026-0001"` |
| `20..55` | 36 bytes | `fullName` | UTF-8 (Null-padded) | Hỗ trợ đầy đủ họ tên tiếng Việt có dấu |
| `56..59` | 4 bytes | `birthDate` | UInt32 Big-Endian | Định dạng số `YYYYMMDD` (VD: `20030815`) |
| `60..71` | 12 bytes | `phone` | ASCII (Null-padded) | Số điện thoại chủ thẻ |
| `72..75` | 4 bytes | `balance` | UInt32 Big-Endian | Số dư ví tính bằng VNĐ (tối đa ~4,29 tỷ VNĐ) |
| `76..79` | 4 bytes | `points` | UInt32 Big-Endian | Điểm tích lũy đổi quà |
| `80..83` | 4 bytes | `expiryDate` | UInt32 Big-Endian | Ngày hết hạn `YYYYMMDD` |
| `84` | 1 byte | `themeId` | UInt8 (`1..6`) | Đồng bộ mẫu thiết kế từ Card Designer |
| `85` | 1 byte | `gender` | UInt8 (`0..2`) | `0`: Khác, `1`: Nam, `2`: Nữ |
| `86..87` | 2 bytes | `gamesPlayed` | UInt16 Big-Endian | Tổng số lượt quẹt trò chơi thành công |
| `88..119` | 32 bytes | `identityNumber` | UTF-8 (Null-padded) | CCCD / Email / Ghi chú định danh |
| `120..121` | 2 bytes | `keyVersion` | UInt16 Big-Endian | Dự phòng cho Mốc 2 (AES-128 Key Wrapping) |
| `122..125` | 4 bytes | `txCounter` | UInt32 Big-Endian | Bộ đếm giao dịch đơn điệu (Đồng bộ CSDL Mốc 3) |
| `126..127` | 2 bytes | `crc16` | UInt16 Big-Endian | Checksum CRC-16/CCITT-FALSE trên `[00..125]` |
| **Tổng** | **128 bytes** | | | Khớp chính xác yêu cầu khối 128-byte |
