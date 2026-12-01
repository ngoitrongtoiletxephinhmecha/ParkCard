/**
 * rsaVerifier.ts
 * Module xác thực thẻ thật bằng chữ ký số RSA-1024 Challenge-Response
 * sử dụng thư viện chuẩn `node:crypto` dựng Public Key qua định dạng JWK (Modulus n + Exponent e)
 * để tránh mọi lỗi đóng gói ASN.1 DER thủ công.
 */

import crypto from 'node:crypto';
import { toSpacedHex } from './apduBuilder';

export interface RsaJwkInfo {
  kty: 'RSA';
  n: string;
  e: string;
  modulusBits: number;
  fingerprintSha256: string;
  pem: string;
}

export interface RsaChallengeVerificationReport {
  cardId: string;
  algorithm: 'RSA-1024 / SHA-1 PKCS#1 v1.5 (ALG_RSA_SHA_PKCS1)';
  challengeHex: string;
  signatureHex: string;
  modulusHex: string;
  exponentHex: string;
  jwk: RsaJwkInfo;
  signatureValid: boolean;
  registryStatus: 'MATCHED' | 'MISMATCHED' | 'UNREGISTERED';
  authentic: boolean;
  tamperedSimulation: boolean;
  elapsedMs: number;
  verdictMessage: string;
}

export function generateChallenge(byteLength: number = 16): Buffer {
  return crypto.randomBytes(byteLength);
}

/**
 * Loại bỏ các byte 0x00 thừa ở đầu (nếu có) theo chuẩn Base64URL UInt của RFC 7518 (JWK)
 */
function stripLeadingZeros(buf: Buffer): Buffer {
  let idx = 0;
  while (idx < buf.length - 1 && buf[idx] === 0x00) {
    idx++;
  }
  return buf.subarray(idx);
}

/**
 * Dựng đối tượng KeyObject RSA Public Key từ mảng byte Modulus & Exponent trả về từ thẻ Java Card
 */
export function buildRsaPublicKeyFromCardComponents(
  modulusBytes: Buffer,
  exponentBytes: Buffer
): { keyObject: crypto.KeyObject; jwkInfo: RsaJwkInfo } {
  const cleanMod = stripLeadingZeros(modulusBytes);
  const cleanExp = stripLeadingZeros(exponentBytes);

  const n = cleanMod.toString('base64url');
  const e = cleanExp.toString('base64url');

  const keyObject = crypto.createPublicKey({
    key: {
      kty: 'RSA',
      n,
      e,
    },
    format: 'jwk',
  });

  const pem = keyObject.export({ type: 'spki', format: 'pem' }).toString();
  const fp = crypto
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
export function verifyCardChallengeSignature(
  challenge: Buffer,
  signature: Buffer,
  modulusBytes: Buffer,
  exponentBytes: Buffer
): { valid: boolean; jwkInfo: RsaJwkInfo } {
  const { keyObject, jwkInfo } = buildRsaPublicKeyFromCardComponents(modulusBytes, exponentBytes);
  const verifier = crypto.createVerify('RSA-SHA1');
  verifier.update(challenge);
  verifier.end();
  const valid = verifier.verify(keyObject, signature);
  return { valid, jwkInfo };
}

export function formatHexPreview(buf: Buffer): string {
  return toSpacedHex(buf);
}
