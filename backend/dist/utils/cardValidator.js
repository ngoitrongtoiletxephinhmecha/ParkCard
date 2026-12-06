"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeFullName = normalizeFullName;
exports.isValidIsoDate = isValidIsoDate;
exports.validateCardProfileInput = validateCardProfileInput;
exports.validatePinFormat = validatePinFormat;
exports.hashPinForHistory = hashPinForHistory;
exports.parsePinHistoryHashes = parsePinHistoryHashes;
exports.pushPreviousPinHash = pushPreviousPinHash;
const node_crypto_1 = __importDefault(require("node:crypto"));
const VN_PHONE_REGEX = /^0[35789]\d{8}$/;
const CCCD_12_REGEX = /^\d{12}$/;
const CARD_ID_REGEX = /^[A-Z0-9-]{4,16}$/;
const PIN_REGEX = /^\d{4,8}$/;
const FULL_NAME_REGEX = /^[\p{L}]+(?:\s+[\p{L}]+)*$/u;
function normalizeFullName(raw) {
    return (raw || '').trim().replace(/\s+/g, ' ');
}
function isValidIsoDate(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr))
        return false;
    const [y, m, d] = dateStr.split('-').map(Number);
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31)
        return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d);
}
function getTodayIsoLocal() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}
/**
 * Kiểm tra các trường thông tin hồ sơ ghi lên thẻ 128-byte.
 * Trả về chuỗi thông báo lỗi tiếng Việt nếu không hợp lệ, hoặc null nếu hợp lệ.
 */
function validateCardProfileInput(input, options = {}) {
    const requireAll = options.requireAllFields ?? false;
    const today = getTodayIsoLocal();
    // 1. Mã thẻ (tùy chọn khi phát hành; nếu nhập phải đúng chuẩn ASCII <= 16 byte)
    if (input.cardId !== undefined && input.cardId.trim() !== '') {
        const cid = input.cardId.trim();
        if (!CARD_ID_REGEX.test(cid)) {
            return 'Mã thẻ chỉ được dùng chữ in hoa (A–Z), chữ số (0–9) và dấu gạch ngang, dài từ 4 đến 16 ký tự.';
        }
    }
    // 2. Họ và tên chủ thẻ (UTF-8 <= 36 byte trên EEPROM)
    if (requireAll || input.fullName !== undefined) {
        const cleanName = normalizeFullName(input.fullName || '');
        if (cleanName.length < 2) {
            return 'Họ và tên chủ thẻ phải có ít nhất 2 ký tự.';
        }
        if (!FULL_NAME_REGEX.test(cleanName)) {
            return 'Họ và tên chỉ được chứa chữ cái và khoảng trắng, không chứa chữ số hoặc ký tự đặc biệt.';
        }
        if (Buffer.byteLength(cleanName, 'utf8') > 36) {
            return 'Họ và tên vượt quá giới hạn 36 byte UTF-8 của vùng nhớ thẻ.';
        }
    }
    // 3. Số điện thoại di động Việt Nam (10 chữ số: 03, 05, 07, 08, 09)
    if (requireAll || input.phone !== undefined) {
        const cleanPhone = (input.phone || '').trim();
        if (!cleanPhone) {
            return 'Vui lòng nhập số điện thoại của chủ thẻ.';
        }
        if (!VN_PHONE_REGEX.test(cleanPhone)) {
            return 'Số điện thoại không hợp lệ (phải gồm đúng 10 chữ số và bắt đầu bằng 03, 05, 07, 08 hoặc 09).';
        }
    }
    // 4. Số căn cước công dân (CCCD 12 chữ số)
    if (requireAll || input.identityNumber !== undefined) {
        const cleanCccd = (input.identityNumber || '').trim();
        if (!cleanCccd) {
            return 'Vui lòng nhập số căn cước công dân (CCCD).';
        }
        if (!CCCD_12_REGEX.test(cleanCccd)) {
            return 'Số căn cước công dân không hợp lệ (phải gồm đúng 12 chữ số từ 0 đến 9).';
        }
    }
    // 5. Ngày sinh
    if (requireAll || input.birthDate !== undefined) {
        const bDate = (input.birthDate || '').trim();
        if (!isValidIsoDate(bDate)) {
            return 'Ngày sinh không đúng định dạng YYYY-MM-DD.';
        }
        if (bDate < '1920-01-01' || bDate > today) {
            return 'Ngày sinh phải từ năm 1920 đến không quá ngày hiện tại.';
        }
    }
    // 6. Ngày hết hạn thẻ
    if (requireAll || input.expiryDate !== undefined) {
        const eDate = (input.expiryDate || '').trim();
        if (!isValidIsoDate(eDate)) {
            return 'Hạn sử dụng thẻ không đúng định dạng YYYY-MM-DD.';
        }
        if (input.isNewIssue && eDate < today) {
            return 'Hạn sử dụng của thẻ phát hành mới không được nhỏ hơn ngày hiện tại.';
        }
        if (input.birthDate && isValidIsoDate(input.birthDate.trim()) && eDate <= input.birthDate.trim()) {
            return 'Hạn sử dụng thẻ phải lớn hơn ngày sinh của chủ thẻ.';
        }
    }
    // 7. Số dư khởi tạo
    if (input.initialBalance !== undefined) {
        const bal = Number(input.initialBalance);
        if (!Number.isFinite(bal) || bal < 0 || bal > 500_000_000 || !Number.isInteger(Math.round(bal))) {
            return 'Số dư ban đầu phải nằm trong khoảng từ 0 ₫ đến 500.000.000 ₫.';
        }
    }
    return null;
}
function validatePinFormat(pin, label = 'Mã PIN') {
    const clean = (pin || '').trim();
    if (!PIN_REGEX.test(clean)) {
        return `${label} phải gồm từ 4 đến 8 chữ số (0–9).`;
    }
    return null;
}
function hashPinForHistory(pin) {
    return node_crypto_1.default
        .createHash('sha256')
        .update(`parksmart-pin-history-v1::${pin.trim()}`)
        .digest('hex');
}
function parsePinHistoryHashes(jsonStr) {
    if (!jsonStr)
        return [];
    try {
        const parsed = JSON.parse(jsonStr);
        if (Array.isArray(parsed)) {
            return parsed.filter((x) => typeof x === 'string').slice(0, 2);
        }
    }
    catch {
        // Ignore malformed JSON
    }
    return [];
}
/**
 * Đẩy mã PIN cũ vừa thay thế vào đầu danh sách lịch sử và giữ tối đa 2 lần gần nhất.
 */
function pushPreviousPinHash(existingHashes, oldPin) {
    const oldHash = hashPinForHistory(oldPin);
    const filtered = existingHashes.filter((h) => h !== oldHash);
    return [oldHash, ...filtered].slice(0, 2);
}
