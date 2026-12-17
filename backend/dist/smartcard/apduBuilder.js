"use strict";
/**
 * apduBuilder.ts
 * Đóng gói các khung lệnh APDU chuẩn ISO/IEC 7816-4 cho ParkCardApplet (Giai đoạn 2: PIN + AES-128 + RSA-1024)
 * và giải mã chi tiết Status Word (SW1-SW2) sang thông điệp kỹ thuật + tiếng Việt.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildReadAvatar = exports.buildWriteAvatar = exports.buildChangeAdminKey = exports.buildVerifyAdmin = exports.INS = exports.CLA_PARKCARD = exports.APPLET_AID_HEX = exports.PACKAGE_AID_HEX = void 0;
exports.toSpacedHex = toSpacedHex;
exports.fromHex = fromHex;
exports.buildSelectApplet = buildSelectApplet;
exports.buildGetStatus = buildGetStatus;
exports.buildSetupPin = buildSetupPin;
exports.buildVerifyPin = buildVerifyPin;
exports.buildChangePin = buildChangePin;
exports.buildUnblockPin = buildUnblockPin;
exports.buildLogoutPin = buildLogoutPin;
exports.buildWriteData = buildWriteData;
exports.buildReadData = buildReadData;
exports.buildReadCiphertext = buildReadCiphertext;
exports.buildClearCard = buildClearCard;
exports.buildGetPubKeyModulus = buildGetPubKeyModulus;
exports.buildGetPubKeyExponent = buildGetPubKeyExponent;
exports.buildSignChallengeLoad = buildSignChallengeLoad;
exports.buildSignChallengeRead = buildSignChallengeRead;
exports.buildGenRsaKeyPair = buildGenRsaKeyPair;
exports.decodeStatusWord = decodeStatusWord;
exports.parseCardStatusBytes = parseCardStatusBytes;
exports.parseCiphertextDump = parseCiphertextDump;
exports.PACKAGE_AID_HEX = '1122334455';
exports.APPLET_AID_HEX = '112233445501';
exports.CLA_PARKCARD = 0x80;
exports.INS = {
    GET_STATUS: 0x10,
    SETUP_PIN: 0x20,
    VERIFY_PIN: 0x22,
    CHANGE_PIN: 0x24,
    UNBLOCK_PIN: 0x26,
    LOGOUT_PIN: 0x28,
    VERIFY_ADMIN: 0x2a,
    CHANGE_ADMIN_KEY: 0x2c,
    WRITE_AVATAR: 0x38,
    READ_AVATAR: 0x3a,
    WRITE_DATA: 0x30,
    READ_DATA: 0x32,
    CLEAR_CARD: 0x34,
    READ_CIPHERTEXT: 0x36,
    // Giai đoạn 2: RSA-1024 Challenge-Response
    GET_PUBKEY_MOD: 0x40,
    GET_PUBKEY_EXP: 0x42,
    SIGN_CHALLENGE: 0x44,
    GEN_RSA_KEYPAIR: 0x46,
};
function toSpacedHex(buf) {
    return Buffer.from(buf)
        .toString('hex')
        .toUpperCase()
        .replace(/(.{2})/g, '$1 ')
        .trim();
}
function fromHex(hexString) {
    const clean = hexString.replace(/[^0-9a-fA-F]/g, '');
    if (clean.length % 2 !== 0) {
        throw new Error('Chuỗi Hex APDU không hợp lệ (số ký tự phải là số chẵn).');
    }
    return Buffer.from(clean, 'hex');
}
function makeApdu(commandName, description, bytes) {
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
    return {
        commandName,
        description,
        buffer,
        hex: toSpacedHex(buffer),
    };
}
function buildSelectApplet(aidHex = exports.APPLET_AID_HEX) {
    const aid = fromHex(aidHex);
    const frame = Buffer.concat([Buffer.from([0x00, 0xa4, 0x04, 0x00, aid.length]), aid]);
    return makeApdu('SELECT_APPLET', `Chọn ParkCardApplet (AID: ${aidHex.toUpperCase()})`, frame);
}
function buildGetStatus() {
    return makeApdu('INS_GET_STATUS', 'Đọc trạng thái thẻ, cờ PIN, AES-128 & RSA-1024 (14 bytes)', [exports.CLA_PARKCARD, exports.INS.GET_STATUS, 0x00, 0x00, 0x0e]);
}
function buildSetupPin(pin, adminKey) {
    const pinBuf = Buffer.from(pin, 'ascii');
    if (adminKey) {
        const adminBuf = Buffer.from(adminKey, 'ascii');
        const data = Buffer.concat([adminBuf, pinBuf]);
        const frame = Buffer.concat([
            Buffer.from([exports.CLA_PARKCARD, exports.INS.SETUP_PIN, 0x01, 0x00, data.length]),
            data,
        ]);
        return makeApdu('INS_SETUP_PIN', 'Cấp lại PIN, sinh khóa AES-128 DEK & cặp khóa RSA-1024 bằng khóa Admin', frame);
    }
    const frame = Buffer.concat([
        Buffer.from([exports.CLA_PARKCARD, exports.INS.SETUP_PIN, 0x00, 0x00, pinBuf.length]),
        pinBuf,
    ]);
    return makeApdu('INS_SETUP_PIN', `Khởi tạo PIN (${pinBuf.length} số), sinh AES-128 DEK (Key-Wrap) & cặp khóa RSA-1024`, frame);
}
function buildVerifyPin(pin) {
    const pinBuf = Buffer.from(pin, 'ascii');
    const frame = Buffer.concat([
        Buffer.from([exports.CLA_PARKCARD, exports.INS.VERIFY_PIN, 0x00, 0x00, pinBuf.length]),
        pinBuf,
    ]);
    return makeApdu('INS_VERIFY_PIN', 'Xác thực PIN & giải bọc khóa AES-128 DEK ra RAM thẻ', frame);
}
function buildChangePin(oldPin, newPin) {
    const oldBuf = Buffer.from(oldPin, 'ascii');
    const newBuf = Buffer.from(newPin, 'ascii');
    const payload = Buffer.concat([
        Buffer.from([oldBuf.length]),
        oldBuf,
        Buffer.from([newBuf.length]),
        newBuf,
    ]);
    const frame = Buffer.concat([
        Buffer.from([exports.CLA_PARKCARD, exports.INS.CHANGE_PIN, 0x00, 0x00, payload.length]),
        payload,
    ]);
    return makeApdu('INS_CHANGE_PIN', 'Đổi mã PIN & bọc lại khóa AES-128 DEK (không mất dữ liệu mã hóa)', frame);
}
function buildUnblockPin(adminKey, newPin) {
    const adminBuf = Buffer.from(adminKey, 'ascii');
    const newPinBuf = newPin ? Buffer.from(newPin, 'ascii') : Buffer.alloc(0);
    const payload = Buffer.concat([adminBuf, newPinBuf]);
    const frame = Buffer.concat([
        Buffer.from([exports.CLA_PARKCARD, exports.INS.UNBLOCK_PIN, 0x00, 0x00, payload.length]),
        payload,
    ]);
    return makeApdu('INS_UNBLOCK_PIN', newPin
        ? 'Admin mở khóa PUK, khôi phục DEK dự phòng & bọc lại theo PIN mới'
        : 'Admin mở khóa PUK & khôi phục 3 lượt thử PIN', frame);
}
function buildLogoutPin(adminOnly = false) {
    return makeApdu('INS_LOGOUT_PIN', 'Khóa phiên PIN & xóa khóa AES-128 DEK trên RAM thẻ', [exports.CLA_PARKCARD, exports.INS.LOGOUT_PIN, adminOnly ? 1 : 0, 0x00, 0x00]);
}
function buildWriteData(data128, personal = false) {
    if (data128.length !== 128) {
        throw new Error(`Khối dữ liệu ghi lên thẻ phải đúng 128 byte (nhận được ${data128.length} byte).`);
    }
    const frame = Buffer.concat([
        Buffer.from([exports.CLA_PARKCARD, exports.INS.WRITE_DATA, personal ? 1 : 0, 0x00, 0x80]),
        data128,
    ]);
    return makeApdu('INS_WRITE_DATA', 'Mã hóa AES-128-CBC & ghi khối dữ liệu 128-byte xuống EEPROM', frame);
}
function buildReadData(publicPeekOnly = false) {
    if (publicPeekOnly) {
        return makeApdu('INS_READ_PEEK', 'Đọc nhanh 20-byte Header nhận diện thẻ (không cần PIN)', [exports.CLA_PARKCARD, exports.INS.READ_DATA, 0x01, 0x00, 0x14]);
    }
    return makeApdu('INS_READ_DATA', 'Giải mã AES-128-CBC & đọc khối thông tin khách hàng 128-byte', [exports.CLA_PARKCARD, exports.INS.READ_DATA, 0x00, 0x00, 0x80]);
}
/**
 * INS 0x36: Đọc trực tiếp vùng nhớ mã hóa EEPROM (162 bytes: KeyWrapVer + IV + WrappedDEK + Ciphertext)
 */
function buildReadCiphertext() {
    return makeApdu('INS_READ_CIPHERTEXT', 'Đọc trực tiếp IV (16B) + Wrapped DEK (16B) + Bản mã AES-128 EEPROM (128B)', [exports.CLA_PARKCARD, exports.INS.READ_CIPHERTEXT, 0x00, 0x00, 0xa2]);
}
function buildClearCard(adminKey) {
    const adminBuf = Buffer.from(adminKey, 'ascii');
    const frame = Buffer.concat([
        Buffer.from([exports.CLA_PARKCARD, exports.INS.CLEAR_CARD, 0x00, 0x00, adminBuf.length]),
        adminBuf,
    ]);
    return makeApdu('INS_CLEAR_CARD', 'Xóa trắng dữ liệu EEPROM, khóa AES & RSA về xuất xưởng', frame);
}
/**
 * Nhóm lệnh Xác thực RSA-1024 Challenge-Response (INS 0x40, 0x42, 0x44, 0x46)
 */
function buildGetPubKeyModulus() {
    return makeApdu('INS_GET_PUBKEY_MOD', 'Xuất Modulus (128 bytes) của khóa công khai RSA-1024 trên thẻ', [exports.CLA_PARKCARD, exports.INS.GET_PUBKEY_MOD, 0x00, 0x00, 0x80]);
}
function buildGetPubKeyExponent() {
    return makeApdu('INS_GET_PUBKEY_EXP', 'Xuất Exponent (3 bytes) của khóa công khai RSA-1024 trên thẻ', [exports.CLA_PARKCARD, exports.INS.GET_PUBKEY_EXP, 0x00, 0x00, 0x03]);
}
function buildSignChallengeLoad(challenge) {
    const frame = Buffer.concat([
        Buffer.from([exports.CLA_PARKCARD, exports.INS.SIGN_CHALLENGE, 0x01, 0x00, challenge.length]),
        challenge,
    ]);
    return makeApdu('INS_SIGN_CHALLENGE_LOAD', `Gửi Challenge ngẫu nhiên (${challenge.length}B) để thẻ ký số bằng RSA-1024 Private Key`, frame);
}
function buildSignChallengeRead() {
    return makeApdu('INS_SIGN_CHALLENGE_READ', 'Đọc chữ ký số RSA-1024 (128 bytes) từ thẻ để xác thực thẻ thật', [exports.CLA_PARKCARD, exports.INS.SIGN_CHALLENGE, 0x02, 0x00, 0x80]);
}
function buildGenRsaKeyPair(adminKey) {
    const adminBuf = Buffer.from(adminKey, 'ascii');
    const frame = Buffer.concat([
        Buffer.from([exports.CLA_PARKCARD, exports.INS.GEN_RSA_KEYPAIR, 0x00, 0x00, adminBuf.length]),
        adminBuf,
    ]);
    return makeApdu('INS_GEN_RSA_KEYPAIR', 'Sinh mới cặp khóa RSA-1024 ngay trong chip thẻ', frame);
}
function decodeStatusWord(sw1, sw2) {
    const sw = ((sw1 & 0xff) << 8) | (sw2 & 0xff);
    const swHex = sw.toString(16).toUpperCase().padStart(4, '0');
    if (sw === 0x9000) {
        return {
            sw,
            swHex,
            ok: true,
            codeName: 'SW_NO_ERROR',
            message: 'Thành công (9000)',
        };
    }
    if ((sw & 0xfff0) === 0x63c0) {
        const triesRemaining = sw & 0x000f;
        const isLocked = triesRemaining === 0;
        return {
            sw,
            swHex,
            ok: false,
            codeName: 'SW_PIN_VERIFICATION_FAILED',
            triesRemaining,
            isLocked,
            message: isLocked
                ? 'Nhập sai PIN đủ 3 lần — Thẻ đã chính thức bị KHÓA! Cần Admin mở khóa (63C0).'
                : `Sai PIN hoặc PUK! Còn ${triesRemaining} lần thử trước khi khóa thẻ (${swHex}).`,
        };
    }
    switch (sw) {
        case 0x6984:
            return { sw, swHex, ok: false, codeName: 'PIN_REUSED', message: 'Mã mới phải khác mã cũ (6984).' };
        case 0x6986:
            return { sw, swHex, ok: false, codeName: 'MUST_CHANGE_PIN', message: 'Cần đổi PIN trước khi sử dụng (6986).' };
        case 0x6982:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_SECURITY_STATUS_NOT_SATISFIED',
                message: 'Chưa mở khóa PIN (chưa giải bọc AES DEK) hoặc sai khóa Admin Master PUK (6982).',
            };
        case 0x6983:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_AUTHENTICATION_METHOD_BLOCKED',
                triesRemaining: 0,
                isLocked: true,
                message: 'PIN hoặc PUK đã hết lượt thử (6983).',
            };
        case 0x6985:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_CONDITIONS_NOT_SATISFIED',
                message: 'Điều kiện thẻ không thỏa mãn: Thẻ trắng chưa tạo khóa/PIN hoặc đã khởi tạo từ trước (6985).',
            };
        case 0x6700:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_WRONG_LENGTH',
                message: 'Độ dài dữ liệu APDU (Lc/Le) không hợp lệ (6700).',
            };
        case 0x6a80:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_WRONG_DATA',
                message: 'Dữ liệu gửi tới thẻ không hợp lệ (6A80).',
            };
        case 0x6a89:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_PIN_REUSED',
                message: 'Mã PIN mới không được trùng với mã PIN hiện tại hoặc 2 lần đổi PIN trước đó (6A89).',
            };
        case 0x6a82:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_FILE_NOT_FOUND',
                message: 'Không tìm thấy Applet AID 112233445501 trên thẻ ảo JCIDE (6A82).',
            };
        case 0x6a86:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_INCORRECT_P1P2',
                message: 'Tham số P1-P2 không hợp lệ (6A86).',
            };
        case 0x6d00:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_INS_NOT_SUPPORTED',
                message: 'Mã lệnh INS chưa được hỗ trợ ở phiên bản Applet đang nạp trên JCIDE — Hãy nạp bản ParkCardApplet v3! (6D00).',
            };
        case 0x6e00:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_CLA_NOT_SUPPORTED',
                message: 'Mã lớp CLA không được hỗ trợ — cần CLA = 0x80 (6E00).',
            };
        default:
            return {
                sw,
                swHex,
                ok: false,
                codeName: 'SW_UNKNOWN_ERROR',
                message: `Lỗi phản hồi từ thẻ thông minh (SW=${swHex}).`,
            };
    }
}
function parseCardStatusBytes(data) {
    if (data.length !== 14 || data[0] !== 3) {
        throw new Error(`Phản hồi INS_GET_STATUS cần applet v3, 14 byte (nhận ${data.length} byte).`);
    }
    const stage = data[2];
    return {
        version: `${data[0]}.${data[1]}`,
        securityStage: stage,
        mustChangePin: data[10] === 1,
        adminValid: data[11] === 1,
        pukTriesRemaining: data[12] ?? 0,
        avatarInitialized: data[13] === 1,
        pinInitialized: data[3] === 1,
        pinValidated: data[4] === 1,
        pinTriesRemaining: data[5],
        dataInitialized: data[6] === 1,
        pinLocked: data[7] === 1,
        aesEncrypted: data.length >= 9 ? data[8] === 1 : stage >= 2 && data[3] === 1,
        rsaReady: data.length >= 10 ? data[9] === 1 : false,
    };
}
function parseCiphertextDump(buf) {
    if (buf.length < 162) {
        throw new Error(`Phản hồi INS_READ_CIPHERTEXT phải đủ 162 byte (nhận ${buf.length} byte).`);
    }
    const keyWrapVersion = buf.readUInt16BE(0);
    const iv = buf.subarray(2, 18);
    const wrappedDek = buf.subarray(18, 34);
    const cipher128 = buf.subarray(34, 162);
    const isBlankCiphertext = cipher128.every((b) => b === 0x00);
    return {
        keyWrapVersion,
        ivHex: toSpacedHex(iv),
        wrappedDekHex: toSpacedHex(wrappedDek),
        ciphertextHex: toSpacedHex(cipher128),
        isBlankCiphertext,
    };
}
function send(name, ins, data, p1 = 0, p2 = 0) {
    return makeApdu(name, name, Buffer.concat([Buffer.from([exports.CLA_PARKCARD, ins, p1, p2, data.length]), data]));
}
const buildVerifyAdmin = (puk) => send('INS_VERIFY_ADMIN', exports.INS.VERIFY_ADMIN, Buffer.from(puk));
exports.buildVerifyAdmin = buildVerifyAdmin;
const buildChangeAdminKey = (oldPuk, newPuk) => send('INS_CHANGE_ADMIN_KEY', exports.INS.CHANGE_ADMIN_KEY, Buffer.from(oldPuk + newPuk));
exports.buildChangeAdminKey = buildChangeAdminKey;
const buildWriteAvatar = (phase, index = 0, data = Buffer.alloc(0)) => send('INS_WRITE_AVATAR', exports.INS.WRITE_AVATAR, data, phase, index);
exports.buildWriteAvatar = buildWriteAvatar;
const buildReadAvatar = (phase, index = 0, length = 8) => makeApdu('INS_READ_AVATAR', 'Đọc ảnh EEPROM', [exports.CLA_PARKCARD, exports.INS.READ_AVATAR, phase, index, length]);
exports.buildReadAvatar = buildReadAvatar;
