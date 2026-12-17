# ParkSmart Card v3.0 · Đặc tả APDU

Java Card 2.2.2, lớp `parkcard.ParkCardApplet`, Package AID `1122334455`, Applet AID `112233445501`. SELECT bằng `00 A4 04 00 06 11 22 33 44 55 01`. Các lệnh còn lại dùng CLA `80`, APDU ngắn, P2 mặc định `00`. Mã lệnh và tham số P1/P2 ghi theo hex. Độ dài trong bảng tính theo byte thập phân. Các số nhiều byte dùng big-endian.

## Lệnh v3

| INS | P1 | Lệnh | Quyền và dữ liệu |
|---|---|---|---|
| 10 | 00 | GET_STATUS | Công khai, Le=0E. Trả 14 byte |
| 20 | 00 / 01 | SETUP_PIN | 00 cần phiên Admin và phôi trắng, gửi PIN mặc định. 01 gửi PUK 8 byte rồi PIN mặc định. Lệnh 01 có thể thay khóa và xóa dữ liệu cũ. UI chỉ phát hành trên phôi trắng |
| 22 | 00 | VERIFY_PIN | 4–8 chữ số ASCII. Khi thành công, mở DEK vào RAM và đóng quyền Admin |
| 24 | 00 | CHANGE_PIN | [độ dài cũ 1B][PIN cũ][độ dài mới 1B][PIN mới]. Chip tự xác thực PIN cũ rồi bọc lại DEK và tắt cờ bắt đổi |
| 26 | 00 | UNBLOCK_PIN | [PUK 8B] phục hồi 3 lượt. Nếu có thêm PIN mới, chip mở DEK bằng PUK, bọc lại và bật cờ bắt đổi |
| 28 | 00 / 01 | LOGOUT_PIN | 00 kết thúc cả hai phiên, xóa khóa RAM. 01 là mở rộng cho terminal, thu hồi quyền Admin sau ghi và giữ phiên User đã xác thực nếu có |
| 2A | 00 | VERIFY_ADMIN | PUK 8 chữ số, tối đa 5 lần sai. Mở DEK qua bản bọc quản trị |
| 2C | 00 | CHANGE_ADMIN_KEY | [PUK cũ 8B][PUK mới 8B]. Bọc lại DEK cho Admin, kết thúc phiên |
| 30 | 00 / 01 | WRITE_DATA | Lc=80. 00 cần Admin. 01 cần User đã đổi PIN và hồ sơ có sẵn. Kiểm tra các vùng bất biến trước CRC |
| 32 | 00 / 01 | READ_DATA | 00 đọc hồ sơ giải mã 128B cho Admin hoặc User đã đổi PIN. 01 đọc header công khai 20B |
| 34 | 00 | CLEAR_CARD | Gửi PUK 8B. Xóa hồ sơ, ảnh, DEK, khóa RSA và cờ. Giữ PUK quản trị hiện hành |
| 36 | 00 | READ_CIPHERTEXT | Admin, Le=A2. [phiên bản bọc 2B][IV 16B][DEK bọc theo PIN 16B][bản mã hồ sơ 128B] |
| 38 | 00 / 01 / 02 | WRITE_AVATAR | Admin. Khởi tạo bằng độ dài JPEG 2B, ghi lần lượt gói P2=00..1F, kết thúc bằng 02 không kèm dữ liệu |
| 3A | 00 / 01 / 02 | READ_AVATAR | 00 thông tin 8B. 01 đọc bản rõ theo P2 cho Admin hoặc User đã đổi PIN. 02 chỉ Admin, trả IV gói và bản mã |
| 40 / 42 | 00 | GET_PUBKEY_MOD / EXP | Công khai, modulus 128B và exponent thông thường 3B |
| 44 | 00 / 01 / 02 | SIGN_CHALLENGE | Công khai. 00 ký và trả ngay, 01 ký và lưu vào RAM, 02 đọc chữ ký 128B. Challenge dài 8–64B |
| 46 | 00 | GEN_RSA_KEYPAIR | PUK 8B. Sinh lại RSA-1024. Dùng API đổi khóa có kiểm tra khóa cũ để đồng bộ registry |

### Trạng thái

`80 10 00 00 0E` trả theo thứ tự dưới đây. SW nằm sau 14 byte.

```text
00 major=03       01 minor=00       02 stage=03        03 pinInitialized
04 pinValidated   05 pinTries       06 dataInitialized 07 pinLocked
08 aesWrapped     09 rsaReady       10 mustChangePin   11 adminValid
12 pukTries       13 avatarInitialized
```

| SW | Ý nghĩa |
|---|---|
| 9000 | Thành công |
| 63Cx | Sai PIN hoặc PUK, còn x lượt |
| 6982 | Thiếu quyền hoặc cố sửa vùng bảo vệ |
| 6983 | PIN hoặc PUK đã khóa, kể cả lần nhập sai cuối cùng |
| 6984 | Mã mới trùng mã hiện tại |
| 6A89 | PIN mới trùng một trong hai PIN trước đó |
| 6985 | Sai trạng thái, chưa có khóa, chưa đủ gói hoặc chưa có dữ liệu |
| 6986 | User phải đổi PIN trước khi sử dụng |
| 6700 / 6A80 / 6A86 | Sai độ dài, dữ liệu hoặc tham số |
| 6A82 / 6D00 / 6E00 | Sai AID, INS hoặc CLA |

## Hồ sơ 128 byte

| Byte | Nội dung | User được sửa |
|---|---|---|
| 0–3 | Magic PS, trạng thái, hạng | Không |
| 4–19 | PK-YYYYMMDD-XXXX, ASCII 16 byte | Không |
| 20–55 | Họ tên 2–36 byte UTF-8 | Không |
| 56–59 / 60–71 | Ngày sinh dạng số YYYYMMDD và số di động 10 chữ số | Có |
| 72–75 / 76–79 / 80–83 | Số dư, điểm, ngày hết hạn YYYYMMDD | Không |
| 84 / 85 | Giao diện và giới tính | Có |
| 86–87 | Lượt chơi | Không |
| 88–119 | CCCD 12 số | Có |
| 120–121 | Phiên bản khóa trong hồ sơ | Không |
| 122–125 / 126–127 | Bộ đếm giao dịch và CRC-16/CCITT-FALSE trên byte 0–125 | Host tính lại |

Trường chuỗi đệm 00. Applet kiểm tra cấu trúc UTF-8, lịch, số điện thoại, CCCD, giới hạn số tiền, magic và CRC. Java Card không có đồng hồ thời gian thực. Chip so sánh ngày với ngày phát hành trong mã thẻ. Backend và UI kiểm tra theo ngày Việt Nam và lọc chữ cái Unicode. Khởi tạo tối đa 50 triệu đồng, giao dịch tăng số dư từ 2.000 đến 20 triệu đồng.

## Mã hóa và truyền ảnh

- PBKDF2-HMAC-SHA1 dùng salt 8B ngẫu nhiên, 100 vòng, lấy 16B đầu của T1. U1 dùng salt nối `00 00 00 01`. Các vòng sau dùng U trước. Chip XOR các U, dùng AES-128-ECB không đệm để bọc DEK riêng cho từng mã. DEK phiên, vùng tạm và bộ đệm chữ ký là RAM CLEAR_ON_DESELECT. Thay PIN hoặc PUK không ghi lại hai bản mã dữ liệu.
- Hồ sơ và ảnh dùng AES-128-CBC không đệm với IV riêng. Ảnh có vùng EEPROM 6.144B. Host đệm 00 đến bội số 16, gửi tối đa 192B mỗi lần. Gói k dùng 16B bản mã ngay trước offset k × 192 làm IV. Gói đầu dùng avatarIv ngẫu nhiên. Chip kiểm tra SOI `FF D8 FF`, EOI `FF D9`, thứ tự và phần đệm. Backend giải mã JPEG để kiểm tra trước khi ghi.
- `80 3A 00 00 08` trả 4 số 16 bit lần lượt là độ dài thật, độ dài đệm, 192 và số gói. P1=01 trả cả phần đệm của gói cuối, host cắt theo độ dài thật. P1=02 trả thêm 16B IV trước gói nên Le tối đa D0. SHA-256 tính trên JPEG gốc được đối chiếu với SQLite. Mất điện giữa khi ghi ảnh có thể cần ghi lại ảnh.
- Máy chủ đối chiếu chữ ký RSA-SHA1 PKCS#1 v1.5 bằng khóa đã đăng ký. Mỗi lần có nonce ngẫu nhiên 16B. Giao dịch ký SHA-256 của nonce và ngữ cảnh gồm mã thẻ, thao tác, bộ đếm, biến động tiền hoặc điểm và mã tham chiếu. Không đăng ký khóa tự động khi đổi thẻ.

Thông số mật mã trên phục vụ tương thích với bài thực hành. Không dùng bộ tham số này làm chuẩn triển khai tài chính sản xuất.
