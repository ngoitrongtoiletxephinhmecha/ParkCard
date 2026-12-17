"use strict";
/**
 * cardCodec.ts
 * Bộ mã hóa / giải mã nhị phân chuẩn xác giữa đối tượng JSON Khách hàng
 * và khối bộ nhớ 128-byte EEPROM trên thẻ Java Card (kèm kiểm tra toàn vẹn CRC-16).
 *
 * Bố cục chi tiết khối 128-byte:
 * [0..1]    (2B)  : Magic Header "PS" (0x50, 0x53)
 * [2]       (1B)  : Trạng thái thẻ (0=Blank, 1=Active, 2=Suspended, 3=CheckedIn)
 * [3]       (1B)  : Hạng thẻ / Gói vé (1=Standard, 2=Silver, 3=Gold VIP, 4=Unlimited Pass)
 * [4..19]   (16B) : Mã thẻ (ASCII, ví dụ: "PK-20261216-0001")
 * [20..55]  (36B) : Họ và tên chủ thẻ (UTF-8 tiếng Việt có dấu)
 * [56..59]  (4B)  : Ngày sinh YYYYMMDD (UInt32 Big-Endian)
 * [60..71]  (12B) : Số điện thoại (ASCII)
 * [72..75]  (4B)  : Số dư ví trên thẻ tính bằng VNĐ (UInt32 Big-Endian, tối đa ~4.29 tỷ VNĐ)
 * [76..79]  (4B)  : Điểm thưởng tích lũy (UInt32 Big-Endian)
 * [80..83]  (4B)  : Ngày hết hạn YYYYMMDD (UInt32 Big-Endian)
 * [84]      (1B)  : Mã giao diện mặt thẻ (themeId: 1..6)
 * [85]      (1B)  : Giới tính (0=Khác, 1=Nam, 2=Nữ)
 * [86..87]  (2B)  : Số lượt chơi tích lũy (UInt16 Big-Endian)
 * [88..119] (32B) : Số CCCD / Email / Ghi chú định danh (UTF-8)
 * [120..121](2B)  : Key Version (dự phòng Giai đoạn 2 AES Key Wrapping)
 * [122..125](4B)  : Transaction Counter (dự phòng Giai đoạn 3 đồng bộ CSDL nguyên tử)
 * [126..127](2B)  : Mã kiểm tra toàn vẹn CRC-16/CCITT-FALSE tính trên [0..125]
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.STATUS_LABELS = exports.TIER_LABELS = exports.MAGIC_BYTE_1 = exports.MAGIC_BYTE_0 = exports.CARD_BLOCK_SIZE = void 0;
exports.computeCrc16 = computeCrc16;
exports.encodeCustomerData = encodeCustomerData;
exports.decodeCustomerData = decodeCustomerData;
exports.decodePublicPeek = decodePublicPeek;
exports.inspectMemorySegments = inspectMemorySegments;
exports.CARD_BLOCK_SIZE = 128;
exports.MAGIC_BYTE_0 = 0x50; // 'P'
exports.MAGIC_BYTE_1 = 0x53; // 'S'
exports.TIER_LABELS = {
    1: 'Standard Pass',
    2: 'Silver Explorer',
    3: 'Gold VIP',
    4: 'Unlimited Royal',
};
exports.STATUS_LABELS = {
    0: 'Thẻ trắng',
    1: 'Đang hoạt động',
    2: 'Tạm ngưng',
    3: 'Đang trong công viên (Checked-in)',
};
/**
 * Thuật toán CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF)
 */
function computeCrc16(buf, start = 0, end = 126) {
    let crc = 0xffff;
    for (let i = start; i < end; i++) {
        crc ^= buf[i] << 8;
        for (let bit = 0; bit < 8; bit++) {
            if ((crc & 0x8000) !== 0) {
                crc = ((crc << 1) ^ 0x1021) & 0xffff;
            }
            else {
                crc = (crc << 1) & 0xffff;
            }
        }
    }
    return crc & 0xffff;
}
function dateStrToUint32(dateStr) {
    const digits = (dateStr || '').replace(/[^0-9]/g, '');
    if (digits.length !== 8)
        return 20260101;
    const num = Number.parseInt(digits, 10);
    return Number.isFinite(num) ? num >>> 0 : 20260101;
}
function uint32ToDateStr(val) {
    if (!val || val < 19000101 || val > 99991231)
        return '2026-01-01';
    const s = val.toString().padStart(8, '0');
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}
function writeFixedUtf8(target, offset, maxLen, text) {
    target.fill(0x00, offset, offset + maxLen);
    if (!text)
        return;
    const encoded = Buffer.from(text.trim(), 'utf8');
    // Đảm bảo không cắt ngang ký tự UTF-8 đa byte ở ranh giới maxLen
    let sliceLen = Math.min(encoded.length, maxLen);
    while (sliceLen > 0 && sliceLen < encoded.length && (encoded[sliceLen] & 0xc0) === 0x80) {
        sliceLen--;
    }
    encoded.copy(target, offset, 0, sliceLen);
}
function readFixedUtf8(source, offset, maxLen) {
    const sub = source.subarray(offset, offset + maxLen);
    const zeroIdx = sub.indexOf(0x00);
    const clean = zeroIdx >= 0 ? sub.subarray(0, zeroIdx) : sub;
    return clean.toString('utf8').trim();
}
/**
 * Đóng gói JSON thông tin khách hàng sang đúng Buffer 128-byte
 */
function encodeCustomerData(data) {
    const buf = Buffer.alloc(exports.CARD_BLOCK_SIZE, 0x00);
    // [0..1] Magic "PS"
    buf[0] = exports.MAGIC_BYTE_0;
    buf[1] = exports.MAGIC_BYTE_1;
    // [2] Status & [3] Tier
    buf[2] = (data.status ?? 1) & 0xff;
    buf[3] = (data.tier ?? 1) & 0xff;
    // [4..19] Card ID (16B)
    writeFixedUtf8(buf, 4, 16, data.cardId || 'PK-20261216-0001');
    // [20..55] Full Name (36B UTF-8)
    writeFixedUtf8(buf, 20, 36, data.fullName || 'Khách Hàng ParkSmart');
    // [56..59] Birth Date YYYYMMDD
    buf.writeUInt32BE(dateStrToUint32(data.birthDate), 56);
    // [60..71] Phone (12B ASCII)
    writeFixedUtf8(buf, 60, 12, data.phone || '');
    // [72..75] Balance VNĐ (UInt32BE)
    const safeBalance = Math.max(0, Math.min(0xffffffff, Math.round(data.balance || 0)));
    buf.writeUInt32BE(safeBalance >>> 0, 72);
    // [76..79] Reward Points (UInt32BE)
    const safePoints = Math.max(0, Math.min(0xffffffff, Math.round(data.points || 0)));
    buf.writeUInt32BE(safePoints >>> 0, 76);
    // [80..83] Expiry Date YYYYMMDD
    buf.writeUInt32BE(dateStrToUint32(data.expiryDate || '2027-12-31'), 80);
    // [84] Theme ID & [85] Gender
    buf[84] = Math.max(1, Math.min(6, data.themeId || 1)) & 0xff;
    buf[85] = (data.gender ?? 0) & 0xff;
    // [86..87] Games Played (UInt16BE)
    const safeGames = Math.max(0, Math.min(0xffff, Math.round(data.gamesPlayed || 0)));
    buf.writeUInt16BE(safeGames, 86);
    // [88..119] Identity / CCCD / Email (32B UTF-8)
    writeFixedUtf8(buf, 88, 32, data.identityNumber || '');
    // [120..121] Key Version & [122..125] Tx Counter
    buf.writeUInt16BE((data.keyVersion || 0) & 0xffff, 120);
    buf.writeUInt32BE((data.txCounter || 1) >>> 0, 122);
    // [126..127] CRC-16
    const crc = computeCrc16(buf, 0, 126);
    buf.writeUInt16BE(crc, 126);
    return buf;
}
/**
 * Giải mã Buffer 128-byte từ thẻ sang đối tượng JSON Khách hàng + Kiểm tra CRC-16
 */
function decodeCustomerData(buf) {
    if (buf.length !== exports.CARD_BLOCK_SIZE) {
        throw new Error(`Dữ liệu đọc từ thẻ phải đúng 128 byte (nhận được ${buf.length} byte).`);
    }
    const isFormatted = buf[0] === exports.MAGIC_BYTE_0 && buf[1] === exports.MAGIC_BYTE_1;
    if (!isFormatted) {
        return {
            cardId: '',
            fullName: '',
            birthDate: '2000-01-01',
            phone: '',
            balance: 0,
            points: 0,
            expiryDate: '2027-12-31',
            tier: 1,
            tierName: exports.TIER_LABELS[1],
            status: 0,
            statusName: exports.STATUS_LABELS[0],
            themeId: 1,
            gender: 0,
            gamesPlayed: 0,
            identityNumber: '',
            keyVersion: 0,
            txCounter: 0,
            crc16: '0000',
            crcValid: false,
        };
    }
    const status = ([0, 1, 2, 3].includes(buf[2]) ? buf[2] : 1);
    const tier = ([1, 2, 3, 4].includes(buf[3]) ? buf[3] : 1);
    const gender = ([0, 1, 2].includes(buf[85]) ? buf[85] : 0);
    const storedCrc = buf.readUInt16BE(126);
    const expectedCrc = computeCrc16(buf, 0, 126);
    return {
        cardId: readFixedUtf8(buf, 4, 16),
        fullName: readFixedUtf8(buf, 20, 36),
        birthDate: uint32ToDateStr(buf.readUInt32BE(56)),
        phone: readFixedUtf8(buf, 60, 12),
        balance: buf.readUInt32BE(72),
        points: buf.readUInt32BE(76),
        expiryDate: uint32ToDateStr(buf.readUInt32BE(80)),
        tier,
        tierName: exports.TIER_LABELS[tier],
        status,
        statusName: exports.STATUS_LABELS[status],
        themeId: Math.max(1, Math.min(6, buf[84] || 1)),
        gender,
        gamesPlayed: buf.readUInt16BE(86),
        identityNumber: readFixedUtf8(buf, 88, 32),
        keyVersion: buf.readUInt16BE(120),
        txCounter: buf.readUInt32BE(122),
        crc16: storedCrc.toString(16).toUpperCase().padStart(4, '0'),
        crcValid: storedCrc === expectedCrc,
    };
}
/**
 * Giải mã 20-byte Header công khai (P1 = 0x01)
 */
function decodePublicPeek(buf) {
    if (buf.length < 20 || buf[0] !== exports.MAGIC_BYTE_0 || buf[1] !== exports.MAGIC_BYTE_1) {
        return {
            isFormatted: false,
            status: 0,
            statusName: exports.STATUS_LABELS[0],
            tier: 1,
            tierName: exports.TIER_LABELS[1],
            cardId: '',
        };
    }
    const status = ([0, 1, 2, 3].includes(buf[2]) ? buf[2] : 1);
    const tier = ([1, 2, 3, 4].includes(buf[3]) ? buf[3] : 1);
    return {
        isFormatted: true,
        status,
        statusName: exports.STATUS_LABELS[status],
        tier,
        tierName: exports.TIER_LABELS[tier],
        cardId: readFixedUtf8(buf, 4, 16),
    };
}
/**
 * Phân rã trực quan từng phân vùng của khối 128-byte phục vụ bảng Memory & Crypto Inspector trên Web
 */
function inspectMemorySegments(buf) {
    if (buf.length !== exports.CARD_BLOCK_SIZE)
        return [];
    const decoded = decodeCustomerData(buf);
    const segHex = (start, len) => buf
        .subarray(start, start + len)
        .toString('hex')
        .toUpperCase()
        .replace(/(.{2})/g, '$1 ')
        .trim();
    return [
        {
            offset: '00..01',
            size: 2,
            field: 'Magic Header',
            hex: segHex(0, 2),
            decodedValue: buf[0] === 0x50 && buf[1] === 0x53 ? '"PS" (ParkSmart Hợp lệ)' : 'Chưa định dạng',
        },
        {
            offset: '02..03',
            size: 2,
            field: 'Trạng thái & Hạng vé',
            hex: segHex(2, 2),
            decodedValue: `${decoded.statusName} | ${decoded.tierName}`,
        },
        {
            offset: '04..19',
            size: 16,
            field: 'Mã thẻ (Card ID)',
            hex: segHex(4, 16),
            decodedValue: decoded.cardId || '(Trống)',
        },
        {
            offset: '20..55',
            size: 36,
            field: 'Họ và tên (UTF-8)',
            hex: segHex(20, 36),
            decodedValue: decoded.fullName || '(Trống)',
        },
        {
            offset: '56..59',
            size: 4,
            field: 'Ngày sinh (UInt32)',
            hex: segHex(56, 4),
            decodedValue: decoded.birthDate,
        },
        {
            offset: '60..71',
            size: 12,
            field: 'Số điện thoại',
            hex: segHex(60, 12),
            decodedValue: decoded.phone || '(Trống)',
        },
        {
            offset: '72..75',
            size: 4,
            field: 'Số dư ví (VNĐ)',
            hex: segHex(72, 4),
            decodedValue: `${decoded.balance.toLocaleString('vi-VN')} ₫`,
        },
        {
            offset: '76..79',
            size: 4,
            field: 'Điểm tích lũy',
            hex: segHex(76, 4),
            decodedValue: `${decoded.points.toLocaleString('vi-VN')} pts`,
        },
        {
            offset: '80..83',
            size: 4,
            field: 'Hạn sử dụng',
            hex: segHex(80, 4),
            decodedValue: decoded.expiryDate,
        },
        {
            offset: '84..87',
            size: 4,
            field: 'Theme / Giới tính / Lượt chơi',
            hex: segHex(84, 4),
            decodedValue: `Theme #${decoded.themeId} | Lượt chơi: ${decoded.gamesPlayed}`,
        },
        {
            offset: '88..119',
            size: 32,
            field: 'CCCD / Email / Định danh',
            hex: segHex(88, 32),
            decodedValue: decoded.identityNumber || '(Trống)',
        },
        {
            offset: '120..125',
            size: 6,
            field: 'KeyVer & TxCounter (Mốc 2/3)',
            hex: segHex(120, 6),
            decodedValue: `KeyVer=${decoded.keyVersion} | Tx#${decoded.txCounter}`,
        },
        {
            offset: '126..127',
            size: 2,
            field: 'CRC-16 Checksum',
            hex: segHex(126, 2),
            decodedValue: `0x${decoded.crc16} (${decoded.crcValid ? 'Toàn vẹn OK' : 'Chưa khởi tạo / Lệch'})`,
        },
    ];
}
