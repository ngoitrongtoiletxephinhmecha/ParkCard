/**
 * mockCardSimulator.ts
 * Trình mô phỏng thẻ ảo Java Card 2.2.2 trong bộ nhớ (Phiên bản Giai đoạn 2 — Mốc 2).
 * Thực thi 100% thuật toán mật mã học thật bằng `node:crypto` khớp từng byte với `ParkCardApplet.java`:
 * - Mã hóa khối dữ liệu 128-byte trên EEPROM bằng AES-128-CBC (NOPAD).
 * - Bọc khóa kép (Dual Key-Wrapping): DEK 16-byte được bọc bởi KEK = SHA1(cardSalt || PIN)[0..15]
 *   và dự phòng bởi KEK_ADMIN = SHA1(cardSalt || AdminKey)[0..15].
 * - Sinh cặp khóa thật RSA-1024, xuất Modulus (128B) / Exponent (3B) & ký số RSA-SHA1 PKCS#1 v1.5.
 */

import crypto from 'node:crypto';
import { APPLET_AID_HEX, CLA_PARKCARD, INS } from './apduBuilder';
import { hashPinForHistory, pushPreviousPinHash } from '../utils/cardValidator';
import {
  CARD_BLOCK_SIZE,
  CardTierCode,
  CustomerCardData,
  TIER_LABELS,
  decodePublicPeek,
  encodeCustomerData,
} from './cardCodec';

const MAX_PIN_TRIES = 3;
const MIN_PIN_LEN = 4;
const MAX_PIN_LEN = 8;

export interface CardSlotSeed {
  slotIndex?: number;
  blank?: boolean;
  pin?: string;
  profile?: CustomerCardData;
}

export interface CardSlotSummary {
  slotId: string;
  label: string;
  isActiveInReader: boolean;
  isBlank: boolean;
  pinInitialized: boolean;
  pinLocked: boolean;
  pinTriesRemaining: number;
  cardId: string;
  fullName: string;
  tier: CardTierCode;
  tierName: string;
  balance: number;
  points: number;
  themeId: number;
  rsaReady: boolean;
  keyWrapVersion: number;
}

export class MockCardSimulator {
  private appletSelected = false;
  private pinValue: Buffer;
  private pinInitialized = false;
  private pinValidated = false;
  private pinTriesRemaining = MAX_PIN_TRIES;
  private dataInitialized = false;
  private rsaInitialized = false;

  // Vùng lưu trữ EEPROM (Không lưu bản rõ Customer Data và không lưu bản rõ DEK!)
  private encryptedCustomerData: Buffer = Buffer.alloc(CARD_BLOCK_SIZE, 0x00);
  private publicHeaderPeek: Buffer = Buffer.alloc(20, 0x00);
  private cardSalt: Buffer = Buffer.alloc(8, 0x00);
  private aesIv: Buffer = Buffer.alloc(16, 0x00);
  private wrappedDekByPin: Buffer = Buffer.alloc(16, 0x00);
  private wrappedDekByAdmin: Buffer = Buffer.alloc(16, 0x00);
  private pinHistoryHashes: string[] = [];
  private keyWrapVersion = 0;

  // RSA-1024 KeyPair bên trong chip
  private rsaPrivateKey: crypto.KeyObject | null = null;
  private rsaModulusBytes: Buffer = Buffer.alloc(128, 0x00);
  private rsaExponentBytes: Buffer = Buffer.from([0x01, 0x00, 0x01]);

  // RAM tạm thời (tự xóa sạch khi rút thẻ / hủy chọn thẻ)
  private sessionDek: Buffer | null = null;
  private rsaSigCache: Buffer = Buffer.alloc(128, 0x00);

  // Cache chỉ dùng cho hiển thị nhanh tóm tắt tên thẻ trên thanh Khay Đổi Thẻ UI
  private summaryMeta = {
    balance: 0,
    points: 0,
    fullName: '',
    themeId: 1,
  };

  private adminMasterKey: Buffer;
  private atrHex: string;

  constructor(adminKey: string = '99999999', seed?: CardSlotSeed) {
    this.adminMasterKey = Buffer.from(adminKey.padEnd(8, '9').slice(0, 8), 'ascii');
    const serialByte = ((seed?.slotIndex ?? 1) & 0xff).toString(16).toUpperCase().padStart(2, '0');
    this.atrHex = `3B8F8001804F0CA000000306030002000000${serialByte}6A`;
    this.pinValue = Buffer.from('000000', 'ascii');

    if (!seed?.blank) {
      const initialPin = seed?.pin || '123456';
      const initialProfile: CustomerCardData = seed?.profile || {
        cardId: 'PK-2026-0001',
        fullName: 'Nguyễn Minh Anh',
        birthDate: '2003-08-15',
        phone: '0908123456',
        balance: 850000,
        points: 1250,
        expiryDate: '2027-12-31',
        tier: 3,
        status: 1,
        themeId: 3,
        gender: 2,
        gamesPlayed: 14,
        identityNumber: '079203008899',
        keyVersion: 1,
        txCounter: 1,
      };

      // Cá thể hóa thẻ mẫu bằng đúng quy trình mật mã học Mốc 2:
      this.initializePinAndKeys(Buffer.from(initialPin, 'ascii'));
      const rawPlain = encodeCustomerData(initialProfile);
      this.encryptAndStore128(rawPlain);
      this.clearSessionSecrets();
      this.pinValidated = false;
    }
  }

  public getAtr(): string {
    return this.atrHex;
  }

  public getReaderName(): string {
    return 'MOCK Virtual Contact Reader (AES-128 + RSA-1024)';
  }

  public getPublicKeyComponents(): { modulusHex: string; exponentHex: string } | null {
    if (!this.rsaInitialized) return null;
    return {
      modulusHex: this.rsaModulusBytes.toString('hex').toUpperCase(),
      exponentHex: this.rsaExponentBytes.toString('hex').toUpperCase(),
    };
  }

  public resetSession(): void {
    this.clearSessionSecrets();
    this.pinValidated = false;
    this.appletSelected = false;
  }

  public getRawCustomerData(): Buffer {
    if (!this.dataInitialized) return Buffer.alloc(CARD_BLOCK_SIZE, 0x00);
    // Giải mã nội bộ thông qua khóa dự phòng Admin phục vụ đồng bộ nạp sang chip JCIDE khi đổi thẻ
    const dek = this.unwrapDek(this.adminMasterKey, this.wrappedDekByAdmin);
    const decipher = crypto.createDecipheriv('aes-128-cbc', dek, this.aesIv);
    decipher.setAutoPadding(false);
    return Buffer.concat([decipher.update(this.encryptedCustomerData), decipher.final()]);
  }

  public getPinAsciiForSwap(): string | null {
    return this.pinInitialized ? this.pinValue.toString('ascii') : null;
  }

  public getPinHistoryHashes(): string[] {
    return [...this.pinHistoryHashes];
  }

  public setPinHistoryHashes(hashes: string[]): void {
    this.pinHistoryHashes = hashes.slice(0, 2);
  }

  public syncFromRealCardState(opts: {
    blank?: boolean;
    pin?: string;
    raw128?: Buffer;
    pinTriesRemaining?: number;
    pinHistoryHashes?: string[];
  }): void {
    if (opts.blank) {
      this.wipeAll();
      return;
    }
    if (opts.pin && !this.pinInitialized) {
      this.initializePinAndKeys(Buffer.from(opts.pin, 'ascii'));
    } else if (opts.pin && this.pinInitialized) {
      const dek = this.unwrapDek(this.adminMasterKey, this.wrappedDekByAdmin);
      this.pinValue = Buffer.from(opts.pin, 'ascii');
      this.wrappedDekByPin = this.wrapDek(this.pinValue, dek);
      this.keyWrapVersion++;
    }
    if (opts.raw128 && opts.raw128.length === CARD_BLOCK_SIZE && this.pinInitialized) {
      const dek = this.unwrapDek(this.adminMasterKey, this.wrappedDekByAdmin);
      this.sessionDek = dek;
      this.encryptAndStore128(opts.raw128);
      this.clearSessionSecrets();
    }
    if (opts.pinTriesRemaining !== undefined) {
      this.pinTriesRemaining = opts.pinTriesRemaining;
    }
    if (opts.pinHistoryHashes !== undefined) {
      this.pinHistoryHashes = opts.pinHistoryHashes.slice(0, 2);
    }
  }

  public toSummary(slotId: string, label: string, isActiveInReader: boolean): CardSlotSummary {
    const peek = decodePublicPeek(this.publicHeaderPeek);
    const isBlank = !this.pinInitialized && !this.dataInitialized;
    const tier = (peek.tier || 1) as CardTierCode;
    return {
      slotId,
      label,
      isActiveInReader,
      isBlank,
      pinInitialized: this.pinInitialized,
      pinLocked: this.pinInitialized && this.pinTriesRemaining === 0,
      pinTriesRemaining: this.pinTriesRemaining,
      cardId: isBlank ? '' : peek.cardId,
      fullName: isBlank
        ? 'Phôi Thẻ Trắng (Chưa phát hành)'
        : this.summaryMeta.fullName || peek.cardId,
      tier,
      tierName: isBlank ? 'Blank EEPROM' : TIER_LABELS[tier],
      balance: isBlank ? 0 : this.summaryMeta.balance,
      points: isBlank ? 0 : this.summaryMeta.points,
      themeId: isBlank ? 1 : this.summaryMeta.themeId,
      rsaReady: this.rsaInitialized,
      keyWrapVersion: this.keyWrapVersion,
    };
  }

  // ======================== ENGINE MẬT MÃ HỌC NỘI BỘ ========================

  private deriveKek(secret: Buffer): Buffer {
    return crypto.createHash('sha1').update(this.cardSalt).update(secret).digest().subarray(0, 16);
  }

  private wrapDek(secret: Buffer, plainDek: Buffer): Buffer {
    const kek = this.deriveKek(secret);
    const cipher = crypto.createCipheriv('aes-128-ecb', kek, null);
    cipher.setAutoPadding(false);
    return Buffer.concat([cipher.update(plainDek), cipher.final()]);
  }

  private unwrapDek(secret: Buffer, wrappedDek: Buffer): Buffer {
    const kek = this.deriveKek(secret);
    const decipher = crypto.createDecipheriv('aes-128-ecb', kek, null);
    decipher.setAutoPadding(false);
    return Buffer.concat([decipher.update(wrappedDek), decipher.final()]);
  }

  private generateRsa1024KeyPair(): void {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 1024,
      publicExponent: 0x10001,
    });
    const jwk = publicKey.export({ format: 'jwk' }) as { n: string; e: string };
    const modRaw = Buffer.from(jwk.n, 'base64url');
    if (modRaw.length === 128) {
      this.rsaModulusBytes = modRaw;
    } else if (modRaw.length > 128) {
      this.rsaModulusBytes = modRaw.subarray(modRaw.length - 128);
    } else {
      this.rsaModulusBytes = Buffer.alloc(128, 0x00);
      modRaw.copy(this.rsaModulusBytes, 128 - modRaw.length);
    }
    this.rsaExponentBytes = Buffer.from(jwk.e, 'base64url');
    this.rsaPrivateKey = privateKey;
    this.rsaInitialized = true;
  }

  private initializePinAndKeys(pinBuf: Buffer): void {
    this.cardSalt = crypto.randomBytes(8);
    this.aesIv = crypto.randomBytes(16);
    const dek = crypto.randomBytes(16);

    this.wrappedDekByPin = this.wrapDek(pinBuf, dek);
    this.wrappedDekByAdmin = this.wrapDek(this.adminMasterKey, dek);

    if (!this.rsaInitialized) {
      this.generateRsa1024KeyPair();
    }

    this.pinValue = Buffer.from(pinBuf);
    this.pinInitialized = true;
    this.pinTriesRemaining = MAX_PIN_TRIES;
    this.pinValidated = true;
    this.sessionDek = dek;
    this.dataInitialized = false;
    this.pinHistoryHashes = [];
    this.keyWrapVersion = 1;
  }

  private encryptAndStore128(plain128: Buffer): void {
    if (!this.sessionDek) {
      throw new Error('Session DEK not unlocked');
    }
    plain128.copy(this.publicHeaderPeek, 0, 0, 20);
    const cipher = crypto.createCipheriv('aes-128-cbc', this.sessionDek, this.aesIv);
    cipher.setAutoPadding(false);
    this.encryptedCustomerData = Buffer.concat([cipher.update(plain128), cipher.final()]);
    this.dataInitialized = true;

    // Cập nhật thông tin tóm tắt cho thanh Khay Đổi Thẻ
    const zeroIdx = plain128.subarray(20, 56).indexOf(0x00);
    const nameSlice =
      zeroIdx >= 0 ? plain128.subarray(20, 20 + zeroIdx) : plain128.subarray(20, 56);
    this.summaryMeta = {
      fullName: nameSlice.toString('utf8').trim(),
      balance: plain128.readUInt32BE(72),
      points: plain128.readUInt32BE(76),
      themeId: plain128[84] || 1,
    };
  }

  private clearSessionSecrets(): void {
    if (this.sessionDek) {
      this.sessionDek.fill(0x00);
      this.sessionDek = null;
    }
  }

  private wipeAll(): void {
    this.clearSessionSecrets();
    this.encryptedCustomerData.fill(0x00);
    this.publicHeaderPeek.fill(0x00);
    this.aesIv.fill(0x00);
    this.wrappedDekByPin.fill(0x00);
    this.wrappedDekByAdmin.fill(0x00);
    this.pinInitialized = false;
    this.pinValidated = false;
    this.dataInitialized = false;
    this.rsaInitialized = false;
    this.rsaPrivateKey = null;
    this.pinHistoryHashes = [];
    this.keyWrapVersion = 0;
    this.pinTriesRemaining = MAX_PIN_TRIES;
    this.summaryMeta = { balance: 0, points: 0, fullName: '', themeId: 1 };
  }

  // ======================== BỘ XỬ LÝ TẬP LỆNH APDU ========================

  public transmit(command: Buffer): Buffer {
    if (command.length < 4) {
      return Buffer.from([0x67, 0x00]);
    }

    const cla = command[0];
    const ins = command[1];
    const p1 = command[2];

    if (cla === 0x00 && ins === 0xa4) {
      const lc = command[4] ?? 0;
      const aidHex = command.subarray(5, 5 + lc).toString('hex').toUpperCase();
      if (aidHex === APPLET_AID_HEX) {
        this.appletSelected = true;
        return Buffer.from([0x90, 0x00]);
      }
      return Buffer.from([0x6a, 0x82]);
    }

    if (!this.appletSelected) {
      this.appletSelected = true;
    }

    if (cla !== CLA_PARKCARD) {
      return Buffer.from([0x6e, 0x00]);
    }

    const lc = command.length > 5 ? command[4] : 0;
    const cdata = command.length > 5 ? command.subarray(5, 5 + lc) : Buffer.alloc(0);

    switch (ins) {
      case INS.GET_STATUS: {
        const isLocked = this.pinInitialized && this.pinTriesRemaining === 0 ? 1 : 0;
        return Buffer.from([
          0x02,
          0x00,
          0x02,
          this.pinInitialized ? 0x01 : 0x00,
          this.pinValidated && this.sessionDek !== null ? 0x01 : 0x00,
          this.pinTriesRemaining,
          this.dataInitialized ? 0x01 : 0x00,
          isLocked,
          this.pinInitialized ? 0x01 : 0x00,
          this.rsaInitialized ? 0x01 : 0x00,
          0x90,
          0x00,
        ]);
      }

      case INS.SETUP_PIN: {
        let pinBuf = cdata;
        if (p1 === 0x00) {
          if (this.pinInitialized) {
            return Buffer.from([0x69, 0x85]);
          }
        } else if (p1 === 0x01) {
          if (cdata.length < 8 + MIN_PIN_LEN || cdata.length > 8 + MAX_PIN_LEN) {
            return Buffer.from([0x67, 0x00]);
          }
          if (!this.checkAdminKey(cdata.subarray(0, 8))) {
            return Buffer.from([0x69, 0x82]);
          }
          pinBuf = cdata.subarray(8);
        } else {
          return Buffer.from([0x6a, 0x86]);
        }

        const formatErr = this.validatePinFormat(pinBuf);
        if (formatErr) return formatErr;

        this.initializePinAndKeys(pinBuf);
        return Buffer.from([0x90, 0x00]);
      }

      case INS.VERIFY_PIN: {
        if (!this.pinInitialized) return Buffer.from([0x69, 0x85]);
        if (this.pinTriesRemaining === 0) return Buffer.from([0x69, 0x83]);
        if (cdata.length < MIN_PIN_LEN || cdata.length > MAX_PIN_LEN) {
          return Buffer.from([0x67, 0x00]);
        }

        if (cdata.equals(this.pinValue)) {
          this.pinTriesRemaining = MAX_PIN_TRIES;
          this.pinValidated = true;
          this.sessionDek = this.unwrapDek(cdata, this.wrappedDekByPin);
          return Buffer.from([0x90, 0x00]);
        } else {
          this.clearSessionSecrets();
          this.pinValidated = false;
          this.pinTriesRemaining = Math.max(0, this.pinTriesRemaining - 1);
          return Buffer.from([0x63, 0xc0 | (this.pinTriesRemaining & 0x0f)]);
        }
      }

      case INS.CHANGE_PIN: {
        if (!this.pinInitialized) return Buffer.from([0x69, 0x85]);
        if (this.pinTriesRemaining === 0) return Buffer.from([0x69, 0x83]);
        if (cdata.length < 2 + MIN_PIN_LEN + MIN_PIN_LEN) {
          return Buffer.from([0x67, 0x00]);
        }

        const oldLen = cdata[0];
        if (oldLen < MIN_PIN_LEN || oldLen > MAX_PIN_LEN) return Buffer.from([0x6a, 0x80]);
        const newLenPos = 1 + oldLen;
        if (newLenPos >= cdata.length) return Buffer.from([0x67, 0x00]);
        const newLen = cdata[newLenPos];
        if (newLenPos + 1 + newLen !== cdata.length) return Buffer.from([0x67, 0x00]);

        const oldPin = cdata.subarray(1, 1 + oldLen);
        const newPin = cdata.subarray(newLenPos + 1, newLenPos + 1 + newLen);

        const formatErr = this.validatePinFormat(newPin);
        if (formatErr) return formatErr;

        if (!oldPin.equals(this.pinValue)) {
          this.clearSessionSecrets();
          this.pinValidated = false;
          this.pinTriesRemaining = Math.max(0, this.pinTriesRemaining - 1);
          return Buffer.from([0x63, 0xc0 | (this.pinTriesRemaining & 0x0f)]);
        }

        const newPinAscii = newPin.toString('ascii');
        if (
          newPin.equals(oldPin) ||
          this.pinHistoryHashes.includes(hashPinForHistory(newPinAscii))
        ) {
          return Buffer.from([0x6a, 0x89]);
        }

        // Giải bọc DEK bằng oldPin -> Bọc lại chính DEK đó bằng newPin (encryptedCustomerData giữ nguyên 100%!)
        const dek = this.unwrapDek(oldPin, this.wrappedDekByPin);
        this.wrappedDekByPin = this.wrapDek(newPin, dek);
        this.pinHistoryHashes = pushPreviousPinHash(
          this.pinHistoryHashes,
          oldPin.toString('ascii')
        );
        this.pinValue = Buffer.from(newPin);
        this.pinTriesRemaining = MAX_PIN_TRIES;
        this.pinValidated = true;
        this.sessionDek = dek;
        this.keyWrapVersion++;
        return Buffer.from([0x90, 0x00]);
      }

      case INS.UNBLOCK_PIN: {
        if (!this.pinInitialized) return Buffer.from([0x69, 0x85]);
        if (
          cdata.length !== 8 &&
          (cdata.length < 8 + MIN_PIN_LEN || cdata.length > 8 + MAX_PIN_LEN)
        ) {
          return Buffer.from([0x67, 0x00]);
        }
        if (!this.checkAdminKey(cdata.subarray(0, 8))) {
          return Buffer.from([0x69, 0x82]);
        }

        this.clearSessionSecrets();
        if (cdata.length > 8) {
          const newPin = cdata.subarray(8);
          const formatErr = this.validatePinFormat(newPin);
          if (formatErr) return formatErr;

          // Khôi phục DEK qua khóa bọc dự phòng Admin rồi bọc lại theo PIN mới!
          const recoveredDek = this.unwrapDek(this.adminMasterKey, this.wrappedDekByAdmin);
          this.wrappedDekByPin = this.wrapDek(newPin, recoveredDek);
          this.pinValue = Buffer.from(newPin);
          this.keyWrapVersion++;
        }
        this.pinTriesRemaining = MAX_PIN_TRIES;
        this.pinValidated = false;
        return Buffer.from([0x90, 0x00]);
      }

      case INS.LOGOUT_PIN: {
        this.clearSessionSecrets();
        this.pinValidated = false;
        return Buffer.from([0x90, 0x00]);
      }

      case INS.WRITE_DATA: {
        const authErr = this.checkPinAndDekUnlocked();
        if (authErr) return authErr;
        if (cdata.length !== CARD_BLOCK_SIZE) return Buffer.from([0x67, 0x00]);

        this.encryptAndStore128(cdata);
        return Buffer.from([0x90, 0x00]);
      }

      case INS.READ_DATA: {
        if (p1 === 0x01) {
          return Buffer.concat([this.publicHeaderPeek.subarray(0, 20), Buffer.from([0x90, 0x00])]);
        }
        if (p1 !== 0x00) {
          return Buffer.from([0x6a, 0x86]);
        }
        const authErr = this.checkPinAndDekUnlocked();
        if (authErr) return authErr;

        if (!this.dataInitialized || !this.sessionDek) {
          return Buffer.concat([Buffer.alloc(CARD_BLOCK_SIZE, 0x00), Buffer.from([0x90, 0x00])]);
        }

        const decipher = crypto.createDecipheriv('aes-128-cbc', this.sessionDek, this.aesIv);
        decipher.setAutoPadding(false);
        const plain128 = Buffer.concat([
          decipher.update(this.encryptedCustomerData),
          decipher.final(),
        ]);
        return Buffer.concat([plain128, Buffer.from([0x90, 0x00])]);
      }

      case INS.READ_CIPHERTEXT: {
        const verBuf = Buffer.alloc(2);
        verBuf.writeUInt16BE(this.keyWrapVersion & 0xffff, 0);
        return Buffer.concat([
          verBuf,
          this.aesIv,
          this.wrappedDekByPin,
          this.encryptedCustomerData,
          Buffer.from([0x90, 0x00]),
        ]);
      }

      case INS.CLEAR_CARD: {
        if (cdata.length !== 8) return Buffer.from([0x67, 0x00]);
        if (!this.checkAdminKey(cdata)) return Buffer.from([0x69, 0x82]);

        this.wipeAll();
        return Buffer.from([0x90, 0x00]);
      }

      case INS.GET_PUBKEY_MOD: {
        if (!this.rsaInitialized) return Buffer.from([0x69, 0x85]);
        return Buffer.concat([this.rsaModulusBytes, Buffer.from([0x90, 0x00])]);
      }

      case INS.GET_PUBKEY_EXP: {
        if (!this.rsaInitialized) return Buffer.from([0x69, 0x85]);
        return Buffer.concat([this.rsaExponentBytes, Buffer.from([0x90, 0x00])]);
      }

      case INS.SIGN_CHALLENGE: {
        if (!this.rsaInitialized || !this.rsaPrivateKey) return Buffer.from([0x69, 0x85]);
        if (p1 === 0x02) {
          return Buffer.concat([this.rsaSigCache, Buffer.from([0x90, 0x00])]);
        }
        if (p1 !== 0x00 && p1 !== 0x01) {
          return Buffer.from([0x6a, 0x86]);
        }
        if (cdata.length < 8 || cdata.length > 64) {
          return Buffer.from([0x67, 0x00]);
        }

        const signer = crypto.createSign('RSA-SHA1');
        signer.update(cdata);
        signer.end();
        this.rsaSigCache = signer.sign(this.rsaPrivateKey);

        if (p1 === 0x00) {
          return Buffer.concat([this.rsaSigCache, Buffer.from([0x90, 0x00])]);
        }
        return Buffer.from([0x90, 0x00]);
      }

      case INS.GEN_RSA_KEYPAIR: {
        if (cdata.length !== 8) return Buffer.from([0x67, 0x00]);
        if (!this.checkAdminKey(cdata)) return Buffer.from([0x69, 0x82]);
        this.generateRsa1024KeyPair();
        return Buffer.from([0x90, 0x00]);
      }

      default:
        return Buffer.from([0x6d, 0x00]);
    }
  }

  private checkPinAndDekUnlocked(): Buffer | null {
    if (!this.pinInitialized) return Buffer.from([0x69, 0x85]);
    if (this.pinTriesRemaining === 0) return Buffer.from([0x69, 0x83]);
    if (!this.pinValidated || !this.sessionDek) return Buffer.from([0x69, 0x82]);
    return null;
  }

  private validatePinFormat(pinBuf: Buffer): Buffer | null {
    if (pinBuf.length < MIN_PIN_LEN || pinBuf.length > MAX_PIN_LEN) {
      return Buffer.from([0x67, 0x00]);
    }
    for (const b of pinBuf) {
      if (b < 0x30 || b > 0x39) {
        return Buffer.from([0x6a, 0x80]);
      }
    }
    return null;
  }

  private checkAdminKey(candidate: Buffer): boolean {
    if (candidate.length !== 8) return false;
    let diff = 0;
    for (let i = 0; i < 8; i++) {
      diff |= candidate[i] ^ this.adminMasterKey[i];
    }
    return diff === 0;
  }
}
