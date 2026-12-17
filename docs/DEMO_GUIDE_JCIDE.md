# Demo ParkSmart v3.0 và JCIDE

## Chuẩn bị

Chạy ở thư mục dự án `D:\ParkCard`. Dùng Node.js 22 trở lên. Chép các giá trị cần cấu hình từ `backend/.env.example` sang `backend/.env.local`. Không đưa thông tin ngân hàng hoặc khóa API vào Git. Với Docker, điền các biến tương ứng trong `.env` tại gốc.

```powershell
npm install
# Chỉ cho cơ sở dữ liệu cũ có cột PIN rõ, cần Python và SQLite 3.35 trở lên
python backend/prisma/upgrade-v3.py
npm --prefix backend run db:push
npm --prefix backend run db:seed
npm run dev:backend
# Mở terminal thứ hai
npm run dev:frontend
```

- Migration mặc định làm việc với `backend/prisma/parksmart.db`. Dừng backend trước khi nâng cấp. Bản sao `parksmart.pre-v3.db` loại cột PIN cũ và giữ các bảng nghiệp vụ. Migration so sánh từng hàng và kiểm tra khóa ngoại trước khi commit. Nếu dùng volume Docker cũ, sao lưu volume rồi chạy migration trên đúng tệp của volume trước khi nâng cấp.
- Thẻ mẫu v3 dùng `PK-20261216-0001`, `PK-20261216-0002`, `PK-20261216-0003`. Hai hồ sơ đầu có khe mock khi tạo mới, hồ sơ thứ ba dành cho demo SQLite. Hệ thống giữ dữ liệu cũ và bỏ qua các hồ sơ đã vô hiệu hóa khi dựng khay. Thẻ mock cũ có khe giữ PIN, số lượt thử và lịch sử hai PIN gần nhất. Khi nâng cấp, script chuyển PIN qua đầu vào chuẩn cho Node để mã hoá AES-256-GCM. Lần khởi động đầu chuyển bản mã tạm thành trạng thái chip, xoá bản mã tạm và yêu cầu đổi PIN. Thẻ mới dùng PIN `123456`. Giữ cùng `MOCK_KEY_FILE` khi nâng cấp và chạy backend. Nếu nâng cấp volume ở máy khác, chỉ định đường dẫn tuyệt đối tới khoá trên volume và truyền đường dẫn SQLite làm đối số cho script Python.
- Khi khởi động lần đầu, mock lưu trạng thái đã mã hóa AES-256-GCM trong `MockChip`. Giữ riêng khóa `backend/prisma/mock.key` hoặc đường dẫn `MOCK_KEY_FILE` cùng với bản sao DB. Docker lưu khóa ở `/data/mock.key`. Mất khóa sẽ không khôi phục được trạng thái mock. Khóa RSA của thẻ PC/SC nằm trên chip.
- Tài khoản demo khi tạo DB mới là `admin` với mật khẩu `admin123` nếu chưa cấu hình. Đặt `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_MASTER_KEY` và `AUTH_SECRET` riêng trước khi dùng. Đổi biến mật khẩu không tự ghi đè tài khoản scrypt đã tồn tại. Chỉ dùng môi trường cục bộ cho demo.

## JCIDE và PC/SC

1. Tạo Java Card Project trong JCIDE, chọn Java Card Kit 2.2.2. Đưa `applet/src/parkcard/ParkCardApplet.java` vào package `parkcard`. Đặt Package AID `1122334455`, Applet AID `112233445501`.
2. Build Project (F7), chọn Simulator:Default rồi khởi động Debug (F5). Kiểm tra thiết bị JAVACOS Virtual Contact Reader và dịch vụ Smart Card trên Windows. Applet cần RSA-1024, ALG_RSA_SHA_PKCS1, SHA-1, AES ECB/CBC, khóa AES transient và đủ EEPROM cho ảnh.
3. **Chỉ trên applet thử nghiệm trắng có thể bỏ đi**, chạy `applet/apdu-test-scripts/04_full_v3_pbkdf2_avatar_rbac.jcsh` trong Debug Shell. So sánh phản hồi với từng dòng `# SW`. Script có ghi hồ sơ, ảnh 4.845 byte, đổi PIN, đổi PUK, sinh lại RSA, xóa thẻ và cố ý khóa PUK ở cuối. Không chạy trên thẻ có giá trị. Các script 01–03 dành cho phiên bản cũ.
4. Cài lại applet trắng cho phần trình diễn web. Đóng phiên Debug Shell đang chiếm đầu đọc. Chạy backend Windows với `CARD_MODE=pcsc`. Ở `http://localhost:5173` chọn PC/SC và kết nối. `80 10 00 00 0E` phải trả 14 byte mở đầu `03 00 03`. Khay mock chỉ dùng ở chế độ `mock`. Chuyển chế độ không sao chép dữ liệu hoặc đăng ký lại khóa PC/SC.

## Kịch bản tại quầy và kiosk

1. Đăng nhập Admin. Vào **Phát hành**, chọn phôi trắng, kiểm tra mã ngày Việt Nam và số thứ tự. Chọn chân dung hoặc mở camera trên localhost. Ảnh thiết kế mặt thẻ lưu riêng trong SQLite cùng vị trí, kích thước và kiểu khung. Giao diện cắt vuông và nén JPEG 112 × 112 dưới 5,5 KB. Điền CCCD 12 số, di động 10 số, họ tên 2–36 byte UTF-8, ngày hợp lệ và số dư ban đầu 0–50 triệu.
2. Sau phát hành, kiểm tra ảnh trên phôi và nhãn SHA-256. Trong Crypto Inspector lưu mốc bản mã hồ sơ và xem IV gói ảnh đầu. Đăng xuất. Đăng nhập khách bằng `123456`, thử PIN trùng rồi chọn PIN khác. Tải lại trang trước khi đổi vẫn phải thấy hộp thoại. Chỉ sau khi đổi xong mới mở được hồ sơ.
3. Đổi số điện thoại, xem sổ giao dịch, quẹt trò chơi phù hợp hạng và đổi quà khi đủ điểm. Các lần ký RSA được hiển thị theo thẻ trong Inspector. Nếu đổi thẻ, đăng nhập lại. Khóa không khớp sẽ trả HTTP 403.
4. Thử sai PIN ba lần trên thẻ thử. Admin nhập PUK ở **PIN và PUK**. PUK mặc định `99999999` có 5 lượt. Để trống PIN mới nếu chỉ muốn khôi phục lượt nhập. Đặt PIN mới nếu quên PIN. Khách phải đổi lại mã tạm. Khi chỉ thay PIN, bản mã hồ sơ và ảnh được giữ nguyên. Nếu đổi PUK qua INS 2C, cần đồng bộ `ADMIN_MASTER_KEY` của terminal trước khi ghi tiếp.
5. Chỉ Admin thấy **Nạp tại quầy** và **Thử rollback**. Mô phỏng lỗi DB phải khôi phục hồ sơ và ghi nhật ký ROLLED_BACK. Luồng này tách riêng khỏi VietQR.

## Nạp VietQR

Chọn **một** cổng qua `PAYMENT_PROVIDER`. Khởi động lại backend sau khi thay đổi biến môi trường. Không nhập khóa API vào frontend.

| Cổng | Cấu hình |
|---|---|
| `sepay` | Đặt `PAYMENT_BANK_CODE` (ví dụ MB), `PAYMENT_ACCOUNT_NO`, `PAYMENT_ACCOUNT_NAME` và `SEPAY_API_TOKEN` của tài khoản nhận tiền. Nếu dùng webhook, đặt `SEPAY_WEBHOOK_SECRET` bằng API key webhook |
| `payos` | Đặt `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` từ cùng kênh và `PAYOS_RETURN_URL`. QR được dựng tại server từ nội dung payment link payOS trả về |

- Mở thẻ bằng PIN rồi vào **Nạp tiền**. Chọn 2.000 ₫ và tạo mã. Kiểm tra người nhận, số tiền, nội dung trên ứng dụng hỗ trợ VietQR trước khi xác nhận. Việc xác nhận trong ứng dụng ngân hàng là chuyển tiền thật. Không chuyển lần hai khi chờ đối soát.
- Khi panel mở, trình duyệt hỏi trạng thái mỗi 3 giây. Backend dùng [SePay Transactions API v2](https://developer.sepay.vn/vi/sepay-api/v2/giao-dich/danh-sach) hoặc [payOS Payment Requests](https://payos.vn/docs/api/). Polling từ localhost chỉ cần kết nối HTTPS đi ra và khóa API. Tên ngân hàng SePay phải khớp cấu hình, MB và MBBank được chuẩn hóa cùng nhau.
- Webhook tùy chọn cần địa chỉ HTTPS truy cập được từ nhà cung cấp. Chỉ công khai đường dẫn webhook, giữ các API khác trong mạng nội bộ. SePay gửi `POST /api/payment/webhook/sepay` với `Authorization: Apikey <secret>`. payOS gửi `POST /api/payment/webhook/payos` với [chữ ký HMAC-SHA256](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/). Không dùng URL quay lại để xác nhận thanh toán.
- PENDING không được ghi thẻ, `/credit` trả 402. PAID được giành quyền xử lý bằng cập nhật có điều kiện sang CREDITING. Hệ thống chỉ cộng số tiền của đơn và kiểm tra RSA lại. Sau khi ghi chip, một transaction SQLite cập nhật thành viên, lịch sử và CREDITED. Gọi lại đơn đã ghi chỉ đọc thẻ. Mỗi mã ngân hàng được gắn với tối đa một đơn của cùng nhà cung cấp.
- Thời hạn đơn là 15 phút. Đơn quá hạn, chuyển sai nội dung hoặc bị gián đoạn cần kiểm tra tại quầy qua `GET /api/payment/orders` của Admin và sao kê. Đăng nhập lại đúng thẻ và mở tab Nạp tiền. API GET /api/payment/topup/current tìm đơn đã nhận tiền trước rồi mới đến đơn đang chờ. Nếu lỗi trong lúc ghi thẻ, màn hình dừng thử tự động để tránh khóa PUK. Nếu có sự cố sau khi ghi chip, hệ thống thử ghi bù. Không có giao dịch ACID chung giữa thẻ vật lý và SQLite. Nếu chưa xác minh được kết quả, giữ CREDITING và kiểm tra số dư, CRC, txCounter, sao kê trước khi xử lý. Không tự chuyển đơn về PAID.

## Kiểm thử tự động

```powershell
# Java 17 và com.licel:jcardsim:2.2.2 cho nhánh chạy applet
$env:JCARDSIM_JAR = 'C:\duong-dan\jcardsim-2.2.2.jar'
npm --prefix backend run typecheck
npm --prefix backend run verify-v3
npm --prefix frontend run build
```

`verify-v3` build backend, kiểm tra kịch bản APDU trên mock, đối chiếu PBKDF2 bằng kết quả từ applet chạy jCardSim và thử API trên SQLite tạm. Khi thiếu JAR, nhánh Java thông báo SKIP. Harness Java chỉ nằm trong `applet/test`, không đưa vào dự án JCIDE. Các phản hồi polling và webhook kiểm thử là dữ liệu mô phỏng cục bộ. Xem [đặc tả APDU v3](APDU_SPECIFICATION.md).
