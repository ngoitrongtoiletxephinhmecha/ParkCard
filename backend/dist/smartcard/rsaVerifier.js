"use strict";
/**
 * rsaVerifier.ts
 * Module xác thực thẻ thật bằng chữ ký số RSA-1024 Challenge-Response
 * sử dụng thư viện chuẩn `node:crypto` dựng Public Key qua định dạng JWK (Modulus n + Exponent e)
 * để tránh mọi lỗi đóng gói ASN.1 DER thủ công.
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateChallenge = generateChallenge;
exports.buildRsaPublicKeyFromCardComponents = buildRsaPublicKeyFromCardComponents;
exports.verifyCardChallengeSignature = verifyCardChallengeSignature;
exports.formatHexPreview = formatHexPreview;
const node_crypto_1 = __importDefault(require("node:crypto"));
const apduBuilder_1 = require("./apduBuilder");
function generateChallenge(byteLength = 16) {
    return node_crypto_1.default.randomBytes(byteLength);
}
/**
 * Loại bỏ các byte 0x00 thừa ở đầu (nếu có) theo chuẩn Base64URL UInt của RFC 7518 (JWK)
 */
function stripLeadingZeros(buf) {
    let idx = 0;
    while (idx < buf.length - 1 && buf[idx] === 0x00) {
        idx++;
    }
    return buf.subarray(idx);
}
/**
 * Dựng đối tượng KeyObject RSA Public Key từ mảng byte Modulus & Exponent trả về từ thẻ Java Card
 */
function buildRsaPublicKeyFromCardComponents(modulusBytes, exponentBytes) {
    const cleanMod = stripLeadingZeros(modulusBytes);
    const cleanExp = stripLeadingZeros(exponentBytes);
    const n = cleanMod.toString('base64url');
    const e = cleanExp.toString('base64url');
    const keyObject = node_crypto_1.default.createPublicKey({
        key: {
            kty: 'RSA',
            n,
            e,
        },
        format: 'jwk',
    });
    const pem = keyObject.export({ type: 'spki', format: 'pem' }).toString();
    const fp = node_crypto_1.default
        .createHash('sha256')
        .update(cleanMod)
        .update(cleanExp)
        .digest('hex')
        .toUpperCase()
        .slice(0, 32)
        .replace(/(.{4})/g, '$1:')
        .slice(0, -1);
    return {
        keyObject,
        jwkInfo: {
            kty: 'RSA',
            n,
            e,
            modulusBits: cleanMod.length * 8,
            fingerprintSha256: fp,
            pem,
        },
    };
}
/**
 * Xác thực chữ ký RSA-1024 (ALG_RSA_SHA_PKCS1 trên Java Card 2.2.2 tương ứng RSA-SHA1)
 */
function verifyCardChallengeSignature(challenge, signature, modulusBytes, exponentBytes) {
    const { keyObject, jwkInfo } = buildRsaPublicKeyFromCardComponents(modulusBytes, exponentBytes);
    const verifier = node_crypto_1.default.createVerify('RSA-SHA1');
    verifier.update(challenge);
    verifier.end();
    const valid = verifier.verify(keyObject, signature);
    return { valid, jwkInfo };
}
function formatHexPreview(buf) {
    return (0, apduBuilder_1.toSpacedHex)(buf);
}
