import { hashPinForHistory, parsePinHistoryHashes } from '../utils/cardValidator';
import { serialize, deserialize } from 'node:v8';
import { validateProfile } from '../utils/validation';
import crypto from 'node:crypto';
import { APPLET_AID_HEX, CLA_PARKCARD, INS } from './apduBuilder';
import {
  CARD_BLOCK_SIZE,
  CardTierCode,
  CustomerCardData,
  TIER_LABELS,
  decodePublicPeek,
  decodeCustomerData,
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
  private adminValid = false;
  private pukTriesRemaining = 5;
  private mustChangePin = false;
  private avatar = Buffer.alloc(6144);
  private avatarIv: Buffer = Buffer.alloc(16);
  private avatarLength = 0;
  private pendingLength = 0;
  private written = 0;
  private appletSelected = false;
  private pinValue: Buffer;
  private previousPins: Buffer[] = [];
  private legacyPins: string[] = [];

  public importPinState(tries: number, history: string) {
    this.pinTriesRemaining = Math.max(0, Math.min(MAX_PIN_TRIES, tries));
    this.legacyPins = parsePinHistoryHashes(history).slice(0, 2);
  }

  private rotatePin(verifier: Buffer) {
    if (this.pinValue.equals(verifier)) return;
    this.previousPins = [this.pinValue, ...this.previousPins].slice(0, 2);
    this.legacyPins = this.legacyPins.slice(0, 2 - this.previousPins.length);
    this.pinValue = verifier;
  }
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
    this.pinValue = Buffer.alloc(32);

    if (!seed?.blank) {
      const initialPin = seed?.pin || '123456';
      const initialProfile: CustomerCardData = seed?.profile || {
        cardId: 'PK-20261216-0001',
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

      // Khởi tạo hồ sơ mẫu bằng thuật toán của applet v3.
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

  // Only non-session fields are persisted. The outer AEAD binds the simulated chip to its ID.
  public seal(key: Buffer, id: string) {
    const {
      sessionDek,
      pinValidated,
      adminValid,
      rsaSigCache,
      appletSelected,
      pendingLength,
      written,
      rsaPrivateKey,
      ...state
    } = this;
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.from(id));
    const payload = serialize({
      state,
      privateDer: rsaPrivateKey?.export({ type: 'pkcs8', format: 'der' }),
    });
    return Buffer.concat([nonce, cipher.update(payload), cipher.final(), cipher.getAuthTag()]);
  }

  public restore(key: Buffer, id: string, data: Buffer) {
    const cipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    cipher.setAAD(Buffer.from(id));
    cipher.setAuthTag(data.subarray(-16));
    const { state, privateDer } = deserialize(
      Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]),
    );
    Object.assign(this, state);
    this.rsaPrivateKey = crypto.createPrivateKey({ key: privateDer, format: 'der', type: 'pkcs8' });
    this.resetSession();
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
      fullName: isBlank ? 'Phôi Thẻ Trắng (Chưa phát hành)' : this.summaryMeta.fullName || peek.cardId,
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
    return crypto.pbkdf2Sync(secret, this.cardSalt, 100, 16, 'sha1');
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

  private verifier(secret: Buffer) {
    return crypto.createHash('sha256').update(this.deriveKek(secret)).digest();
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

    this.previousPins = [];
    this.legacyPins = [];
    this.pinValue = this.verifier(pinBuf);
    this.mustChangePin = true;
    this.avatarLength = this.pendingLength = 0;
    this.avatar.fill(0);
    this.pinInitialized = true;
    this.pinTriesRemaining = MAX_PIN_TRIES;
    this.pinValidated = false;
    this.sessionDek = dek;
    this.dataInitialized = false;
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
    const nameSlice = zeroIdx >= 0 ? plain128.subarray(20, 20 + zeroIdx) : plain128.subarray(20, 56);
    this.summaryMeta = {
      fullName: nameSlice.toString('utf8').trim(),
      balance: plain128.readUInt32BE(72),
      points: plain128.readUInt32BE(76),
      themeId: plain128[84] || 1,
    };
  }

  private clearSessionSecrets(): void {
    this.pinValidated = this.adminValid = false;
    this.pendingLength = 0;
    this.rsaSigCache.fill(0);
    if (this.sessionDek) {
      this.sessionDek.fill(0x00);
      this.sessionDek = null;
    }
  }

  private wipeAll(): void {
    this.clearSessionSecrets();
    this.avatar.fill(0);
    this.avatarIv.fill(0);
    this.avatarLength = 0;
    this.mustChangePin = false;
    this.cardSalt.fill(0);
    this.previousPins = [];
    this.legacyPins = [];
    this.pinValue.fill(0);
    this.rsaModulusBytes.fill(0);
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
      const aidHex = command
        .subarray(5, 5 + lc)
        .toString('hex')
        .toUpperCase();
      if (aidHex === APPLET_AID_HEX) {
        this.clearSessionSecrets();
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

    const idx = command[3];
    const sw = (n = 0x9000) => Buffer.from([n >> 8, n & 255]);
    const out = (data: Buffer) => Buffer.concat([data, sw()]);
    if (cdata.length !== lc || (lc && command.length > lc + 6)) return sw(0x6700);
    if (idx && ins !== INS.WRITE_AVATAR && ins !== INS.READ_AVATAR) return sw(0x6a86);
    const admin = (candidate: Buffer) => {
      this.adminValid = false;
      if (!this.pukTriesRemaining) return sw(0x6983);
      if (candidate.length !== 8 || this.validatePinFormat(candidate)) return sw(0x6a80);
      if (!this.checkAdminKey(candidate)) {
        this.clearSessionSecrets();
        return sw(--this.pukTriesRemaining ? 0x63c0 | this.pukTriesRemaining : 0x6983);
      }
      this.pukTriesRemaining = 5;
      this.adminValid = true;
      if (this.pinInitialized) this.sessionDek = this.unwrapDek(candidate, this.wrappedDekByAdmin);
      return null;
    };
    const user = (candidate: Buffer) => {
      this.clearSessionSecrets();
      if (!this.pinInitialized) return sw(0x6985);
      if (!this.pinTriesRemaining) return sw(0x6983);
      if (this.validatePinFormat(candidate)) return sw(0x6a80);
      if (!crypto.timingSafeEqual(this.verifier(candidate), this.pinValue)) {
        return sw(--this.pinTriesRemaining ? 0x63c0 | this.pinTriesRemaining : 0x6983);
      }
      this.pinTriesRemaining = 3;
      this.pinValidated = true;
      this.sessionDek = this.unwrapDek(candidate, this.wrappedDekByPin);
      return null;
    };
    const access = () => {
      if (!this.sessionDek || !(this.adminValid || this.pinValidated)) return sw(0x6982);
      if (!this.adminValid && this.mustChangePin) return sw(0x6986);
      return null;
    };
    const plain = () => {
      const d = crypto.createDecipheriv('aes-128-cbc', this.sessionDek!, this.aesIv);
      d.setAutoPadding(false);
      return Buffer.concat([d.update(this.encryptedCustomerData), d.final()]);
    };
    switch (ins) {
      case INS.GET_STATUS:
        return out(
          Buffer.from([
            3,
            0,
            3,
            +this.pinInitialized,
            +this.pinValidated,
            this.pinTriesRemaining,
            +this.dataInitialized,
            +(this.pinTriesRemaining === 0),
            +this.pinInitialized,
            +this.rsaInitialized,
            +this.mustChangePin,
            +this.adminValid,
            this.pukTriesRemaining,
            +(this.avatarLength > 0),
          ]),
        );
      case INS.VERIFY_ADMIN:
        return admin(cdata) || sw();
      case INS.SETUP_PIN: {
        if (p1 > 1) return sw(0x6a86);
        if (p1) {
          const fail = admin(cdata.subarray(0, 8));
          if (fail) return fail;
        }
        if (!this.adminValid) return sw(0x6982);
        if (this.pinInitialized && !p1) return sw(0x6985);
        const pin = cdata.subarray(p1 ? 8 : 0);
        if (!pin.equals(Buffer.from('123456'))) return sw(0x6a80);
        this.rsaInitialized = false;
        this.initializePinAndKeys(pin);
        return sw();
      }
      case INS.VERIFY_PIN:
        return user(cdata) || sw();
      case INS.CHANGE_PIN: {
        const split = 1 + cdata[0];
        if (split + 1 + cdata[split] !== lc) return sw(0x6700);
        const old = cdata.subarray(1, split),
          next = cdata.subarray(split + 1);
        if (this.validatePinFormat(next)) return sw(0x6a80);
        const fail = user(old);
        if (fail) return fail;
        if (old.equals(next)) return sw(0x6984);
        const verifier = this.verifier(next);
        if (this.previousPins.some((pin) => pin.equals(verifier)) ||
            this.legacyPins.includes(hashPinForHistory(next.toString('ascii')))) return sw(0x6a89);
        this.wrappedDekByPin = this.wrapDek(next, this.sessionDek!);
        this.rotatePin(verifier);
        this.mustChangePin = false;
        this.keyWrapVersion++;
        return sw();
      }
      case INS.CHANGE_ADMIN_KEY: {
        if (lc !== 16 || this.validatePinFormat(cdata.subarray(8))) return sw(0x6a80);
        const fail = admin(cdata.subarray(0, 8));
        if (fail) return fail;
        if (this.checkAdminKey(cdata.subarray(8))) return sw(0x6984);
        this.adminMasterKey = Buffer.from(cdata.subarray(8));
        if (this.sessionDek) this.wrappedDekByAdmin = this.wrapDek(this.adminMasterKey, this.sessionDek);
        this.clearSessionSecrets();
        return sw();
      }
      case INS.UNBLOCK_PIN: {
        if (!this.pinInitialized) return sw(0x6985);
        const next = cdata.subarray(8);
        if (lc !== 8 && this.validatePinFormat(next)) return sw(0x6a80);
        const fail = admin(cdata.subarray(0, 8));
        if (fail) return fail;
        if (next.length) {
          this.wrappedDekByPin = this.wrapDek(next, this.sessionDek!);
          this.rotatePin(this.verifier(next));
          this.keyWrapVersion++;
          this.mustChangePin = true;
        }
        this.pinTriesRemaining = 3;
        this.clearSessionSecrets();
        return sw();
      }
      case INS.LOGOUT_PIN:
        if (p1 === 1 && this.pinValidated) this.adminValid = false;
        else this.clearSessionSecrets();
        return sw();
      case INS.WRITE_DATA: {
        if (p1 > 1) return sw(0x6a86);
        if (p1 ? !this.pinValidated || !this.dataInitialized : !this.adminValid) return sw(0x6982);
        if (p1 && this.mustChangePin) return sw(0x6986);
        const fail = access();
        if (fail) return fail;
        if (lc !== 128) return sw(0x6700);
        if (p1) {
          const previous = plain();
          for (const [lo, hi] of [
            [0, 56],
            [72, 84],
            [86, 88],
            [120, 122],
          ]) {
            if (!previous.subarray(lo, hi).equals(cdata.subarray(lo, hi))) return sw(0x6982);
          }
        }
        try {
          const decoded = decodeCustomerData(cdata);
          if (!decoded.crcValid || !encodeCustomerData(decoded).equals(cdata)) return sw(0x6a80);
          validateProfile(decoded);
          if (!this.dataInitialized && decoded.balance > 50000000) return sw(0x6a80);
          if (this.dataInitialized) {
            const delta = decoded.balance - plain().readUInt32BE(72);
            if (delta > 20000000 || (delta > 0 && delta < 2000)) return sw(0x6a80);
          }
        } catch {
          return sw(0x6a80);
        }
        this.aesIv = crypto.randomBytes(16);
        this.encryptAndStore128(cdata);
        return sw();
      }
      case INS.READ_DATA:
        if (p1 === 1) return out(this.publicHeaderPeek);
        if (p1) return sw(0x6a86);
        return access() || (this.dataInitialized ? out(plain()) : sw(0x6985));
      case INS.READ_CIPHERTEXT: {
        if (!this.adminValid) return sw(0x6982);
        if (!this.pinInitialized) return sw(0x6985);
        const version = Buffer.alloc(2);
        version.writeUInt16BE(this.keyWrapVersion & 65535);
        return out(
          Buffer.concat([version, this.aesIv, this.wrappedDekByPin, this.encryptedCustomerData]),
        );
      }
      case INS.WRITE_AVATAR:
      case INS.READ_AVATAR: {
        if ((ins === INS.WRITE_AVATAR || p1 === 2) && !this.adminValid) return sw(0x6982);
        const fail = access();
        if (fail) return fail;
        if (idx > 31 || p1 > 2) return sw(0x6a86);
        const offset = idx * 192;
        const iv = idx ? this.avatar.subarray(offset - 16, offset) : this.avatarIv;
        if (ins === INS.WRITE_AVATAR) {
          if (!p1) {
            if (lc !== 2) return sw(0x6700);
            const len = cdata.readUInt16BE();
            if (len < 5 || len > 6144) return sw(0x6a80);
            this.avatarLength = this.written = 0;
            this.pendingLength = len;
            this.avatarIv = crypto.randomBytes(16);
            return sw();
          }
          const padded = Math.ceil(this.pendingLength / 16) * 16;
          if (!padded) return sw(0x6985);
          if (p1 === 2) {
            if (this.written !== padded || lc) return sw(0x6985);
            this.avatarLength = this.pendingLength;
            this.pendingLength = 0;
            return sw();
          }
          if (offset !== this.written || !lc || lc !== Math.min(192, padded - offset)) return sw(0x6700);
          if (!idx && cdata.subarray(0, 3).toString('hex') !== 'ffd8ff') return sw(0x6a80);
          for (let i = 0; i < lc; i++) {
            const pos = i + offset - this.pendingLength;
            if (
              (pos === -2 && cdata[i] !== 255) ||
              (pos === -1 && cdata[i] !== 217) ||
              (pos >= 0 && cdata[i])
            )
              return sw(0x6a80);
          }
          const c = crypto.createCipheriv('aes-128-cbc', this.sessionDek!, iv);
          c.setAutoPadding(false);
          Buffer.concat([c.update(cdata), c.final()]).copy(this.avatar, offset);
          this.written += lc;
          return sw();
        }
        const padded = Math.ceil(this.avatarLength / 16) * 16;
        if (!p1) {
          const info = Buffer.alloc(8);
          info.writeUInt16BE(this.avatarLength);
          info.writeUInt16BE(padded, 2);
          info.writeUInt16BE(192, 4);
          info.writeUInt16BE(Math.ceil(padded / 192), 6);
          return out(info);
        }
        if (offset >= padded) return sw(0x6a86);
        const chunk = this.avatar.subarray(offset, Math.min(offset + 192, padded));
        if (p1 === 2) return out(Buffer.concat([iv, chunk]));
        const d = crypto.createDecipheriv('aes-128-cbc', this.sessionDek!, iv);
        d.setAutoPadding(false);
        return out(Buffer.concat([d.update(chunk), d.final()]));
      }
      case INS.CLEAR_CARD: {
        const fail = admin(cdata);
        if (fail) return fail;
        this.wipeAll();
        return sw();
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
        const fail = admin(cdata);
        if (fail) return fail;
        this.generateRsa1024KeyPair();
        return Buffer.from([0x90, 0x00]);
      }

      default:
        return Buffer.from([0x6d, 0x00]);
    }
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
