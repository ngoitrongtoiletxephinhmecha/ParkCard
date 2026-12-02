# ParkSmart: design system v2 ("ParkSmart Neutral")

Thay cho bản v1 ("ParkSmart Vibrant", indigo + cam). Bản v2 theo luật của skill **design-taste-frontend** (taste-skill, `.claude/skills/design-taste-frontend`): giao diện trung tính, một màu nhấn, viền mảnh thay cho bóng, chữ sentence case.

## Nguyên tắc
- 90–95% bề mặt là màu trung tính ấm. Màu nhấn duy nhất là xanh dương, chỉ dùng cho nút chính, link, focus và trạng thái đang chọn.
- Màu trạng thái chỉ xuất hiện dưới dạng **chấm tròn + chữ** (`Dot`, `StatusBadge`), không tô nền.
- Không gradient, glow, blur, bóng đổ hay `animate-pulse` trong UI. Mặt thẻ vật lý (`SmartCardVisual`, `CARD_THEMES`) là ảnh sản phẩm nên giữ gradient riêng theo hạng thẻ.
- Chỉ một kiểu card (`Panel`), một kiểu nút chính, một kiểu nút phụ, một kiểu input. Không lồng box trong box; danh sách dùng hàng ngăn bằng hairline.
- Mỗi khu vực tối đa một nút primary.

## Token (`frontend/tailwind.config.js`, `frontend/src/index.css`)
| Token | Giá trị | Dùng cho |
|---|---|---|
| `ink` | `#1C1917` | Chữ chính, nút segmented đang chọn |
| `ground` / `ground-alt` | `#FAFAF9` / `#F5F5F4` | Nền trang, hover, mục nav đang chọn |
| `line` | `rgba(28,25,23,.12)` | Mọi viền và hairline |
| `action` | `#2563EB` (hover `#2459CD`, soft `#EFF4FE`) | Nút chính, link, focus ring, ô đang chọn |
| Chữ phụ | `stone-500` / `stone-600` | Mô tả, nhãn |
| Trạng thái | emerald-600 (ổn), amber-500 (chờ, cảnh báo), red-600 (lỗi, khoá) | Chỉ dùng cho chấm |

## Chữ
- **Manrope** 400/500/600 (có subset tiếng Việt) cho toàn bộ UI. **JetBrains Mono** chỉ dùng cho mã thẻ, hex, APDU, AID.
- Số tiền và số liệu dùng `.tabular` (tabular-nums của font sans).
- Thang cỡ: 13 (`text-xs`, cỡ nhỏ nhất), 14, 16, 18, 22, 28, 34. Tiêu đề weight 500, không dùng bold.
- Không in hoa, không tracking rộng, không dấu chấm than. Tiêu đề là danh từ, nút là động từ + đối tượng.

## Kích thước và chuyển động
- Spacing theo thang 4/8/12/16/24/32/48/64.
- Bo góc: control 8px (`rounded-lg`), panel 12px (`rounded-xl`).
- Control cao 40px; màn hình cảm ứng (`pointer: coarse`) cao 44px.
- Chuyển động 150ms, ease `cubic-bezier(.2,.8,.2,1)`, chỉ đổi màu. Nút chìm 1px khi nhấn. Hiệu ứng lật thẻ 3D được giữ vì người dùng chủ động bấm. Tôn trọng `prefers-reduced-motion`.
- Focus: viền 2px màu `action`, offset 2px.

## Primitive (`frontend/src/components/ui`)
| Component | Ghi chú |
|---|---|
| `Button` | `primary` / `secondary` / `danger`, cỡ `md` (40px) và `sm` (32px), hỗ trợ `loading`, `icon` |
| `Panel` | Card duy nhất: nền trắng, viền 1px, tiêu đề `h2`, mô tả, vùng action, `flush` cho danh sách sát mép |
| `PageHeader` | `h1` + một câu mô tả + action |
| `Tabs` | Tab gạch chân, `role="tablist"` |
| `Field` | Label luôn hiển thị, `hint`/`error` gắn `aria-describedby`, `aria-invalid` |
| `StatusBadge`, `Dot` | Trạng thái bằng chấm + chữ |
| `Stat` | Nhãn + số lớn |

Lớp CSS dùng chung: `.panel`, `.field-input`, `.field-label`, `.link`, `.segmented`, `.skip-link`.

## Kiểm tra
- `node .claude/skills/design-taste-frontend/scripts/copy-lint.mjs <html đã render>`: 0 FAIL. Các WARN còn lại là dấu "!" trong thông điệp backend trả về và hàng KPI của trang Vận hành.
- `node .claude/skills/design-taste-frontend/scripts/consistency.mjs http://localhost:8080/ --page software`: các FAIL còn lại thuộc nhóm luật cho landing page (hero, cta, one-section, container-edges...), không áp dụng cho ứng dụng.
- Kết quả lưu trong `.taste-skill/` (đã nằm trong `.gitignore`).
