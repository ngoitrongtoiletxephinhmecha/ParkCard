import crypto from 'node:crypto';
import {
  validateAmount,
  validateProfile,
  validateSecret,
  today,
  avatarBytes,
  check,
} from '../utils/validation';
import {
  BuiltApdu,
  buildVerifyAdmin,
  buildWriteAvatar,
  buildReadAvatar,
} from '../smartcard/apduBuilder';
/**
 * card.service.ts
 * Tầng nghiệp vụ lõi Giai đoạn 3 (Mốc 3 — SQLite/Prisma + Đồng Bộ Giao Dịch Nguyên Tử 2 Pha):
 * - Quản lý PIN, Bọc khóa kép AES-128 & Xác thực thẻ thật RSA-1024 (lưu khóa trong bảng CardMember)
 * - Cơ chế Two-Phase Commit & Compensating Rollback giữa EEPROM Thẻ thông minh và SQLite:
 *   + Pha 1: Ghi trạng thái mới (txCounter + 1, CRC-16 mới) xuống EEPROM Thẻ ảo.
 *   + Pha 2: Commit ACID Transaction trên SQLite qua Prisma (`prisma.$transaction`).
 *   + Nếu Pha 2 gặp sự cố: Tự động bắn lệnh bù trừ (Compensating Write) khôi phục nguyên trạng 128-byte cũ
 *     trên Thẻ thông minh và ghi nhật ký kiểm toán `ROLLED_BACK`!
 */

import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma';
import {
  APPLET_AID_HEX,
  ParsedCiphertextDump,
  buildChangePin,
  buildClearCard,
  buildGenRsaKeyPair,
  buildGetPubKeyExponent,
  buildGetPubKeyModulus,
  buildGetStatus,
  buildLogoutPin,
  buildReadCiphertext,
  buildReadData,
  buildSelectApplet,
  buildSetupPin,
  buildSignChallengeLoad,
  buildSignChallengeRead,
  buildUnblockPin,
  buildVerifyPin,
  buildWriteData,
  parseCardStatusBytes,
  parseCiphertextDump,
  toSpacedHex,
} from '../smartcard/apduBuilder';
import {
  CardStatusCode,
  CardTierCode,
  CustomerCardData,
  GenderCode,
  computeCrc16,
  decodeCustomerData,
  decodePublicPeek,
  encodeCustomerData,
  inspectMemorySegments,
} from '../smartcard/cardCodec';
import {
  RsaChallengeVerificationReport,
  buildRsaPublicKeyFromCardComponents,
  generateChallenge,
  verifyCardChallengeSignature,
} from '../smartcard/rsaVerifier';
import { pcscBridge } from '../smartcard/pcscBridge';
import { normalizeFullName } from '../utils/cardValidator';
import { CardDesignConfig, CardImageLayout } from './mockStore.service';

export class SmartCardError extends Error {
  public statusCode: number;
  public swHex?: string;
  public triesRemaining?: number;
  public isLocked?: boolean;
  public rolledBack?: boolean;

  constructor(
    message: string,
    statusCode: number = 400,
    extra?: {
      swHex?: string;
      triesRemaining?: number;
      isLocked?: boolean;
      rolledBack?: boolean;
    },
  ) {
    super(message);
    this.statusCode = statusCode;
    this.swHex = extra?.swHex;
    this.triesRemaining = extra?.triesRemaining;
    this.isLocked = extra?.isLocked;
    this.rolledBack = extra?.rolledBack;
  }
}

export interface IssueCardPayload {
  cardId?: string;
  fullName: string;
  birthDate: string;
  phone: string;
  identityNumber?: string;
  gender?: GenderCode;
  tier?: CardTierCode;
  initialBalance?: number;
  expiryDate?: string;
  themeId?: number;
  pin?: string;
  avatar?: string;
  adminKey?: string;
  design?: Partial<CardDesignConfig>;
}

export interface AtomicMutationOptions {
  personal?: boolean;
  orderCode?: string;
  pinIfNeeded?: string;
  simulateDbFailure?: boolean;
  txType: string;
  txReason: string;
  amountDelta?: number;
  pointsDelta?: number;
  originalPrice?: number;
  gameId?: string;
  gameName?: string;
  zone?: string;
  giftId?: string;
  giftName?: string;
  extraDbOps?: (tx: Prisma.TransactionClient, nextProfile: CustomerCardData) => Promise<void>;
}

export class CardService {
  /**
   * Đồng bộ Khay Thẻ Ảo từ các bản ghi CardMember lưu bền vững trong SQLite khi server khởi động
   */
  public async initializeDeckFromDatabase(): Promise<void> {
    const members = await prisma.cardMember.findMany({
      where: { slotId: { not: null }, status: { gt: 0 }, cardId: { not: '' } },
      orderBy: { slotId: 'asc' },
    });

    const chips = new Map((await prisma.mockChip.findMany()).map((chip) => [chip.cardId, chip.sealed]));
    const hydratedKeys = pcscBridge.hydrateDeckFromDbMembers(
      members.map((m) => ({
        ...m,
        sealed: chips.get(m.cardId),
        legacyPin: chips.get('legacy:' + m.id),
      })),
    );
    // Enrol simulated slots exactly once. Never trust keys obtained during insertion.
    for (const hk of hydratedKeys) {
      const { jwkInfo } = buildRsaPublicKeyFromCardComponents(
        Buffer.from(hk.modulusHex, 'hex'),
        Buffer.from(hk.exponentHex, 'hex'),
      );
      await prisma.$transaction(async (tx) => {
        await pcscBridge.saveChip(hk.cardId, tx, pcscBridge.simulatorFor(hk.slotId));
        const member = await tx.cardMember.update({
          where: { cardId: hk.cardId },
          data: {
            publicKeyMod: hk.modulusHex,
            publicKeyExp: hk.exponentHex,
            keyFingerprint: jwkInfo.fingerprintSha256,
            mustChangePin: true,
          },
        });
        await tx.mockChip.deleteMany({ where: { cardId: 'legacy:' + member.id } });
      });
    }
  }

  private async checkIdentity(identityNumber: string, cardId: string) {
    const duplicate = await prisma.cardMember.findFirst({
      where: { identityNumber, status: { not: 0 }, cardId: { not: cardId } },
      select: { id: true },
    });
    if (duplicate) throw new SmartCardError('Số căn cước công dân đã được đăng ký cho một thẻ khác.', 409);
  }

  public async generateNextCardIdFromDb() {
    const prefix = 'PK-' + today().replaceAll('-', '') + '-';
    const last = await prisma.cardMember.findFirst({
      where: { cardId: { startsWith: prefix } },
      orderBy: { cardId: 'desc' },
    });
    const seq = Number(last?.cardId.slice(-4) || 0) + 1;
    check(seq <= 9999, 'Đã hết số thứ tự phát hành hôm nay.');
    return prefix + String(seq).padStart(4, '0');
  }

  private async run(cmd: BuiltApdu) {
    const { data, status } = await pcscBridge.execute(cmd);
    if (!status.ok) throw new SmartCardError(status.message, 403, status);
    return data;
  }

  private async asAdmin<T>(action: () => Promise<T>) {
    await this.run(buildVerifyAdmin(validateSecret(process.env.ADMIN_MASTER_KEY || '99999999', true)));
    try {
      return await action();
    } finally {
      await this.run(buildLogoutPin(true));
    }
  }

  public async activeId() {
    const id = decodePublicPeek(await this.run(buildReadData(true))).cardId;
    if (!id) throw new SmartCardError('Chưa có thẻ đã phát hành.', 409);
    return id;
  }

  private hash(bytes: Buffer) {
    return crypto.createHash('sha256').update(bytes).digest('hex');
  }

  private async writeAvatar(bytes: Buffer) {
    const len = Buffer.alloc(2);
    len.writeUInt16BE(bytes.length);
    await this.run(buildWriteAvatar(0, 0, len));
    const padded = Buffer.alloc(Math.ceil(bytes.length / 16) * 16);
    bytes.copy(padded);
    for (let i = 0; i < padded.length; i += 192) {
      await this.run(buildWriteAvatar(1, i / 192, padded.subarray(i, i + 192)));
    }
    await this.run(buildWriteAvatar(2));
  }

  private async avatarInfo() {
    const info = await this.run(buildReadAvatar(0));
    check(info.length === 8, 'Sai định dạng thông tin ảnh.');
    const length = info.readUInt16BE(),
      padded = info.readUInt16BE(2),
      chunks = info.readUInt16BE(6);
    check(
      length <= 6144 && padded === Math.ceil(length / 16) * 16 && chunks === Math.ceil(length / 192),
      'Sai độ dài ảnh.',
    );
    return { length, padded, chunks };
  }

  public async readAvatar(admin = false) {
    const read = async () => {
      const cardId = await this.activeId();
      const { length, padded, chunks } = await this.avatarInfo();
      const parts: Buffer[] = [];
      for (let i = 0; i < chunks; i++)
        parts.push(await this.run(buildReadAvatar(1, i, Math.min(192, padded - i * 192))));
      const data = Buffer.concat(parts).subarray(0, length);
      const member = await prisma.cardMember.findUnique({ where: { cardId } });
      return {
        cardId,
        length,
        chunks,
        avatar: length ? 'data:image/jpeg;base64,' + data.toString('base64') : null,
        integrityOk: !!length && this.hash(data) === member?.avatarHash,
      };
    };
    if (admin) {
      await this.assertCardAuthenticRsa('AVATAR');
      return this.asAdmin(read);
    }
    return read();
  }

  public async updateAvatar(value: string) {
    const bytes = avatarBytes(value);
    const { cardId } = await this.assertCardAuthenticRsa('AVATAR');
    return this.asAdmin(async () => {
      const old = await this.readAvatar();
      try {
        await this.writeAvatar(bytes);
        await prisma.$transaction(async (tx) => {
          await pcscBridge.saveChip(cardId, tx);
          await tx.cardMember.update({ where: { cardId }, data: { avatarHash: this.hash(bytes) } });
        });
      } catch (error) {
        if (old.avatar) await this.writeAvatar(avatarBytes(old.avatar));
        throw error;
      }
      return this.readAvatar();
    });
  }

  public async inspectAvatar() {
    await this.assertCardAuthenticRsa('AVATAR');
    return this.asAdmin(async () => {
      const info = await this.avatarInfo();
      const raw = info.length
        ? await this.run(buildReadAvatar(2, 0, 16 + Math.min(192, info.padded)))
        : Buffer.alloc(0);
      return {
        ...info,
        avatarIv: toSpacedHex(raw.subarray(0, 16)),
        ciphertextHex: toSpacedHex(raw.subarray(16)),
      };
    });
  }

  private parseImageLayout(rawJson?: string | null): CardImageLayout {
    const fallback: CardImageLayout = {
      mode: 'badge',
      posX: 84,
      posY: 50,
      size: 'md',
      shape: 'rounded',
      overlayDim: 38,
    };
    if (!rawJson) return fallback;
    try {
      const p = JSON.parse(rawJson);
      if (!p || typeof p !== 'object') return fallback;
      return {
        mode: p.mode === 'full' ? 'full' : 'badge',
        posX: typeof p.posX === 'number' ? Math.max(8, Math.min(92, Math.round(p.posX))) : 84,
        posY: typeof p.posY === 'number' ? Math.max(12, Math.min(88, Math.round(p.posY))) : 50,
        size: p.size === 'sm' || p.size === 'lg' ? p.size : 'md',
        shape: p.shape === 'circle' ? 'circle' : 'rounded',
        overlayDim:
          typeof p.overlayDim === 'number'
            ? Math.max(10, Math.min(80, Math.round(p.overlayDim)))
            : 38,
      };
    } catch {
      return fallback;
    }
  }

  private mapDesignFromMember(
    cardId: string,
    themeId: number,
    dbMember?: {
      parkSubtitle: string;
      customTagline: string;
      patternStyle: string;
      showChip: boolean;
      showContactless: boolean;
      showQrBack: boolean;
      holoFinish: boolean;
      showAvatar?: boolean;
      avatarDataUrl?: string | null;
      avatarLayoutJson?: string | null;
    } | null
  ): CardDesignConfig {
    return {
      cardId,
      themeId: themeId || 1,
      parkSubtitle: dbMember?.parkSubtitle || 'WONDERLAND RESORT & THEME PARK',
      customTagline: dbMember?.customTagline || 'SMART ACCESS • E-WALLET • REWARDS',
      patternStyle: (['aurora', 'circuit', 'waves', 'stars'].includes(
        dbMember?.patternStyle || ''
      )
        ? dbMember?.patternStyle
        : 'aurora') as CardDesignConfig['patternStyle'],
      showChip: dbMember?.showChip ?? true,
      showContactless: dbMember?.showContactless ?? true,
      showQrBack: dbMember?.showQrBack ?? true,
      holoFinish: dbMember?.holoFinish ?? true,
      showAvatar: dbMember?.showAvatar ?? true,
      avatarDataUrl: dbMember?.avatarDataUrl ?? null,
      imageLayout: this.parseImageLayout(dbMember?.avatarLayoutJson),
    };
  }

  public async selectAppletExplicit() {
    const res = await pcscBridge.execute(buildSelectApplet(APPLET_AID_HEX), {
      skipAutoSelect: true,
    });
    if (!res.status.ok) {
      throw new SmartCardError(res.status.message, 400, { swHex: res.status.swHex });
    }
    return this.getCardStatusDetailed();
  }

  public async getCardStatusDetailed() {
    const statusRes = await pcscBridge.execute(buildGetStatus());
    if (!statusRes.status.ok) {
      throw new SmartCardError(statusRes.status.message, 400, { swHex: statusRes.status.swHex });
    }
    const cardStatus = parseCardStatusBytes(statusRes.data);
    const snapshot = await pcscBridge.getReaderStatusSnapshot(true);
    return {
      ...snapshot,
      cardStatus,
    };
  }

  /**
   * Phát hành thẻ mới nguyên tử lên cả Thẻ thông minh (AES-128 + RSA-1024) và CSDL SQLite
   */
  public async issueCard(payload: IssueCardPayload) {
    const statusSnap = await pcscBridge.getReaderStatusSnapshot(true);
    if (!statusSnap.cardPresent) {
      throw new SmartCardError(
        statusSnap.lastError || 'Không phát hiện thẻ trong đầu đọc để phát hành.',
        400,
      );
    }

    const pin = '123456';
    check(!payload.pin || payload.pin === pin, 'PIN phát hành phải là 123456.');
    const adminKey = validateSecret(
      payload.adminKey || process.env.ADMIN_MASTER_KEY || '99999999',
      true,
    );
    if (statusSnap.cardStatus?.pinInitialized) {
      throw new SmartCardError('Hãy chọn phôi trắng. Cần xóa thẻ cũ trước khi phát hành lại.', 409);
    }
    const cardId = await this.generateNextCardIdFromDb();
    check(!payload.cardId || payload.cardId === cardId, 'Mã dự kiến đã thay đổi. Vui lòng tải lại.');
    const tier = payload.tier ?? 1;
    const initialBalance = validateAmount(payload.initialBalance ?? 0, true);
    const bonusPoints = Math.floor(initialBalance / 10000);
    const avatar = payload.avatar ? avatarBytes(payload.avatar) : null;
    check(typeof payload.fullName === 'string', 'Thiếu họ tên.');
    const customerProfile: CustomerCardData = {
      cardId,
      fullName: normalizeFullName(payload.fullName),
      birthDate: payload.birthDate,
      phone: payload.phone,
      balance: initialBalance,
      points: bonusPoints,
      expiryDate: payload.expiryDate || '',
      tier,
      status: 1,
      themeId: payload.themeId ?? tier,
      gender: payload.gender ?? 0,
      gamesPlayed: 0,
      identityNumber: payload.identityNumber || '',
      keyVersion: 1,
      txCounter: 1,
    };

    validateProfile(customerProfile);
    await this.checkIdentity(customerProfile.identityNumber, cardId);
    const raw128 = encodeCustomerData(customerProfile);
    const crcHex = computeCrc16(raw128, 0, 126).toString(16).toUpperCase().padStart(4, '0');

    await this.run(buildSetupPin(pin, adminKey));
    const activeSlotId = pcscBridge.getMode() === 'mock' ? statusSnap.activeSlotId : null;
    let fp: string;
    try {
      await this.run(buildWriteData(raw128));
      if (avatar) await this.writeAvatar(avatar);
      const pk = await this.getCardRsaPublicKey();
      const modHex = pk.modulusRawHex,
        expHex = pk.exponentRawHex;
      fp = pk.jwk.fingerprintSha256;
      await prisma.$transaction(async (tx) => {
        if (activeSlotId) {
          // Giải phóng slotId cũ nếu phôi thẻ đó vừa được cấp đè sang mã thẻ mới
          await tx.cardMember.updateMany({
            where: { slotId: activeSlotId, cardId: { not: cardId } },
            data: { slotId: null },
          });
        }

        if (activeSlotId) await pcscBridge.saveChip(cardId, tx);
        await tx.cardMember.create({
          data: {
            cardId,
            slotId: activeSlotId,
            fullName: customerProfile.fullName,
            birthDate: customerProfile.birthDate,
            phone: customerProfile.phone,
            identityNumber: customerProfile.identityNumber,
            gender: customerProfile.gender,
            tier: customerProfile.tier,
            status: 1,
            balance: initialBalance,
            points: bonusPoints,
            gamesPlayed: 0,
            expiryDate: customerProfile.expiryDate,
            themeId: customerProfile.themeId,
            publicKeyMod: modHex,
            publicKeyExp: expHex,
            keyFingerprint: fp,
            keyWrapVersion: 1,
            avatarHash: avatar ? this.hash(avatar) : null,
            txCounter: 1,
            lastSyncedCrc: crcHex,
            parkSubtitle: payload.design?.parkSubtitle || 'WONDERLAND RESORT & THEME PARK',
            customTagline: payload.design?.customTagline || 'SMART ACCESS • E-WALLET • REWARDS',
            patternStyle: payload.design?.patternStyle || 'aurora',
            showChip: payload.design?.showChip ?? true,
            showContactless: payload.design?.showContactless ?? true,
            showQrBack: payload.design?.showQrBack ?? true,
            holoFinish: payload.design?.holoFinish ?? true,
            showAvatar: payload.design?.showAvatar ?? true,
            avatarDataUrl: payload.design?.avatarDataUrl ?? null,
            avatarLayoutJson: JSON.stringify(payload.design?.imageLayout ?? {}),
          },
        });

        await tx.cardTransaction.create({
          data: {
            cardId,
            memberName: customerProfile.fullName,
            tier: customerProfile.tier,
            type: 'ISSUE',
            amountDelta: initialBalance,
            balanceBefore: 0,
            balanceAfter: initialBalance,
            pointsDelta: bonusPoints,
            pointsAfter: bonusPoints,
            cardTxCounter: 1,
            syncStatus: 'COMMITTED',
            source: 'REAL_CARD',
            reason: `Phát hành thẻ mới & đồng bộ CSDL thành công (CRC: 0x${crcHex})`,
          },
        });
      });
    } catch (dbErr: any) {
      // Rollback bù trừ: Xóa trắng lại thẻ nếu ghi CSDL thất bại!
      await this.run(buildClearCard(adminKey));
      throw new SmartCardError(
        `Lỗi ghi CSDL khi phát hành thẻ (${dbErr?.message}) -> Đã tự động xóa hoàn trả phôi thẻ về trạng thái trắng!`,
        500,
        { rolledBack: true },
      );
    }

    await this.run(buildLogoutPin());
    const dbMember = await prisma.cardMember.findUnique({ where: { cardId } });
    const decoded = decodeCustomerData(raw128);
    return {
      profile: decoded,
      rawHex: toSpacedHex(raw128),
      segments: inspectMemorySegments(raw128),
      design: this.mapDesignFromMember(cardId, customerProfile.themeId, dbMember),
      rsaKeyInfo: fp ? { cardId, fingerprintSha256: fp } : null,
    };
  }

  public async verifyPin(pin: string) {
    const cleanPin = validateSecret(pin);
    if (!/^\d{4,8}$/.test(cleanPin)) {
      throw new SmartCardError('Mã PIN phải gồm từ 4 đến 8 chữ số.', 400);
    }

    const res = await pcscBridge.execute(buildVerifyPin(cleanPin));
    const statusAfter = await pcscBridge.execute(buildGetStatus(), { silentLog: true });
    const cardStatus = statusAfter.status.ok ? parseCardStatusBytes(statusAfter.data) : null;

    if (!res.status.ok) {
      throw new SmartCardError(res.status.message, 401, {
        swHex: res.status.swHex,
        triesRemaining: res.status.triesRemaining ?? cardStatus?.pinTriesRemaining,
        isLocked: res.status.isLocked ?? cardStatus?.pinLocked,
      });
    }

    let cardData = null;
    if (cardStatus?.dataInitialized && !cardStatus.mustChangePin) {
      cardData = await this.readCardData();
    }

    return {
      verified: true,
      swHex: res.status.swHex,
      message: 'Xác thực PIN & giải bọc khóa AES-128 thành công!',
      cardStatus,
      cardData,
    };
  }

  public async changePin(oldPin: string, newPin: string) {
    const cleanOld = validateSecret(oldPin);
    const cleanNew = validateSecret(newPin);
    if (!/^\d{4,8}$/.test(cleanOld) || !/^\d{4,8}$/.test(cleanNew)) {
      throw new SmartCardError('Mã PIN cũ và mã PIN mới đều phải gồm 4 đến 8 chữ số (0-9).', 400);
    }

    await this.assertCardAuthenticRsa('PIN_CHANGE');
    const res = await pcscBridge.execute(buildChangePin(cleanOld, cleanNew));
    if (!res.status.ok) {
      throw new SmartCardError(res.status.message, 400, {
        swHex: res.status.swHex,
        triesRemaining: res.status.triesRemaining,
        isLocked: res.status.isLocked,
      });
    }

    const statusAfter = await pcscBridge.execute(buildGetStatus(), { silentLog: true });

    await prisma.cardMember.update({
      where: { cardId: await this.activeId() },
      data: { keyWrapVersion: { increment: 1 }, mustChangePin: false },
    });

    return {
      ok: true,
      swHex: res.status.swHex,
      message:
        'Đổi PIN & bọc lại khóa AES-128 Master Key (Key-Wrap) thành công! Bản mã 128-byte trên EEPROM giữ nguyên 100%.',
      cardStatus: statusAfter.status.ok ? parseCardStatusBytes(statusAfter.data) : null,
    };
  }

  public async unblockPinByAdmin(adminKey: string, newPin?: string) {
    const cleanAdmin = validateSecret(adminKey, true);
    if (cleanAdmin.length !== 8) {
      throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
    }
    const cleanNewPin = newPin ? validateSecret(newPin) : undefined;
    if (cleanNewPin && !/^\d{4,8}$/.test(cleanNewPin)) {
      throw new SmartCardError('Mã PIN đặt lại phải gồm từ 4 đến 8 chữ số (0-9).', 400);
    }

    await this.assertCardAuthenticRsa('UNBLOCK');
    const res = await pcscBridge.execute(buildUnblockPin(cleanAdmin, cleanNewPin));
    if (!res.status.ok) {
      throw new SmartCardError(res.status.message, 403, {
        swHex: res.status.swHex,
      });
    }

    const statusAfter = await pcscBridge.execute(buildGetStatus(), { silentLog: true });

    if (cleanNewPin) {
      await prisma.cardMember.update({
        where: { cardId: await this.activeId() },
        data: { keyWrapVersion: { increment: 1 }, mustChangePin: true },
      });
    }

    return {
      ok: true,
      swHex: res.status.swHex,
      message: cleanNewPin
        ? 'Admin mở khóa PUK & bọc lại khóa AES-128 sang PIN mới thành công (Khôi phục 3/3 lượt thử)!'
        : 'Admin mở khóa PUK thành công! Đã khôi phục 3/3 lượt thử cho mã PIN hiện tại.',
      cardStatus: statusAfter.status.ok ? parseCardStatusBytes(statusAfter.data) : null,
    };
  }

  public async logoutPinSession() {
    const res = await pcscBridge.execute(buildLogoutPin());
    const statusAfter = await pcscBridge.execute(buildGetStatus(), { silentLog: true });
    return {
      ok: res.status.ok,
      message: 'Đã khóa phiên PIN & xóa khóa AES-128 DEK khỏi RAM thẻ.',
      cardStatus: statusAfter.status.ok ? parseCardStatusBytes(statusAfter.data) : null,
    };
  }

  /**
   * Đọc 128-byte giải mã từ thẻ kết hợp cấu hình thiết kế lưu trong SQLite
   */
  public async readCardData(pinIfNeeded?: string) {
    if (pinIfNeeded) {
      const verifyRes = await pcscBridge.execute(buildVerifyPin(validateSecret(pinIfNeeded)));
      if (!verifyRes.status.ok) {
        throw new SmartCardError(verifyRes.status.message, 401, {
          swHex: verifyRes.status.swHex,
          triesRemaining: verifyRes.status.triesRemaining,
          isLocked: verifyRes.status.isLocked,
        });
      }
    }

    const readRes = await pcscBridge.execute(buildReadData(false));
    if (!readRes.status.ok) {
      throw new SmartCardError(readRes.status.message, 401, {
        swHex: readRes.status.swHex,
        isLocked: readRes.status.isLocked,
      });
    }

    const profile = decodeCustomerData(readRes.data);
    if (!profile.crcValid) throw new SmartCardError('Sai CRC của hồ sơ thẻ.', 409);
    const dbMember = profile.cardId
      ? await prisma.cardMember.findUnique({ where: { cardId: profile.cardId } })
      : null;

    const design = this.mapDesignFromMember(
      profile.cardId || 'UNASSIGNED',
      profile.themeId || 1,
      dbMember,
    );

    return {
      profile,
      rawBuffer: Buffer.from(readRes.data),
      rawHex: readRes.dataHex,
      segments: inspectMemorySegments(readRes.data),
      design,
      dbSync: dbMember
        ? {
            inDatabase: true,
            dbBalance: dbMember.balance,
            dbPoints: dbMember.points,
            dbTxCounter: dbMember.txCounter,
            inSync:
              dbMember.tier === profile.tier &&
              dbMember.status === profile.status &&
              dbMember.balance === profile.balance &&
              dbMember.points === profile.points &&
              dbMember.txCounter === profile.txCounter,
          }
        : {
            inDatabase: false,
            dbBalance: 0,
            dbPoints: 0,
            dbTxCounter: 0,
            inSync: false,
          },
    };
  }

  /**
   * ENGINE GIAO DỊCH NGUYÊN TỬ 2 PHA (TWO-PHASE ATOMIC CARD <-> SQLITE MUTATION):
   * Đảm bảo trạng thái trên EEPROM Thẻ ảo và bảng CardMember trong SQLite luôn khớp 100%!
   */
  public async executeAtomicCardDbMutation(
    mutator: (current: CustomerCardData) => Partial<CustomerCardData> & {
      design?: Partial<CardDesignConfig>;
    },
    options: AtomicMutationOptions,
  ) {
    // Bước 0: Đọc ảnh chụp 128-byte gốc trước khi biến đổi để sẵn sàng Rollback nếu cần!
    const current = await this.readCardData(options.pinIfNeeded);
    const rawBefore = current.rawBuffer;
    const prevProfile = current.profile;

    const dbExisting = prevProfile.cardId
      ? await prisma.cardMember.findUnique({ where: { cardId: prevProfile.cardId } })
      : null;

    if (!current.dbSync.inSync || !prevProfile.crcValid)
      throw new SmartCardError('Thẻ lệch dữ liệu SQLite hoặc sai CRC. Cần đối soát.', 409);
    if (prevProfile.status === 2 && options.txType !== 'PROFILE_EDIT') {
      throw new SmartCardError('Thẻ đang tạm ngưng.', 403);
    }
    const computedChanges = mutator(prevProfile);
    const nextTxCounter = Math.max(prevProfile.txCounter || 0, dbExisting?.txCounter || 0) + 1;

    const merged: CustomerCardData = {
      ...prevProfile,
      ...computedChanges,
      status: (computedChanges.status ?? prevProfile.status ?? 1) as CardStatusCode,
      tier: (computedChanges.tier ?? prevProfile.tier ?? 1) as CardTierCode,
      gender: (computedChanges.gender ?? prevProfile.gender ?? 0) as GenderCode,
      txCounter: nextTxCounter,
    };

    if (typeof computedChanges.fullName === 'string') merged.fullName = normalizeFullName(merged.fullName);
    validateProfile(merged);
    if (merged.identityNumber !== prevProfile.identityNumber)
      await this.checkIdentity(merged.identityNumber, merged.cardId);
    await this.assertCardAuthenticRsa(options.txType, {
      cardId: prevProfile.cardId,
      txCounter: prevProfile.txCounter,
      delta: merged.balance - prevProfile.balance,
      points: merged.points - prevProfile.points,
      ref: options.orderCode || options.giftId || options.gameId,
    });
    const rawAfter = encodeCustomerData(merged);
    const crcHex = computeCrc16(rawAfter, 0, 126).toString(16).toUpperCase().padStart(4, '0');

    // PHA 1: Ghi khối 128-byte mới xuống EEPROM Thẻ thông minh (mã hóa AES-128-CBC)
    const commit = async () => {
      const writeRes = await pcscBridge.execute(buildWriteData(rawAfter, options.personal));
      if (!writeRes.status.ok) {
        throw new SmartCardError(writeRes.status.message, 400, {
          swHex: writeRes.status.swHex,
        });
      }

      // PHA 2: Commit ACID Transaction vào CSDL SQLite
      try {
        await prisma.$transaction(async (tx) => {
          if (options.simulateDbFailure) {
            throw new Error(
              'MÔ PHỎNG SỰ CỐ CSDL (SIMULATED_DB_CRASH): Mất kết nối SQLite đột ngột ngay ở Pha 2 sau khi đã ghi thẻ!',
            );
          }

          if (pcscBridge.getMode() === 'mock') await pcscBridge.saveChip(merged.cardId, tx);
          await tx.cardMember.update({
            where: { cardId: merged.cardId, txCounter: prevProfile.txCounter },
            data: {
              fullName: merged.fullName,
              birthDate: merged.birthDate,
              phone: merged.phone,
              identityNumber: merged.identityNumber,
              gender: merged.gender,
              tier: merged.tier,
              status: merged.status,
              balance: merged.balance,
              points: merged.points,
              gamesPlayed: merged.gamesPlayed,
              expiryDate: merged.expiryDate,
              themeId: merged.themeId,
              txCounter: nextTxCounter,
              lastSyncedCrc: crcHex,
              ...(computedChanges.design
                ? {
                    parkSubtitle: computedChanges.design.parkSubtitle,
                    customTagline: computedChanges.design.customTagline,
                    patternStyle: computedChanges.design.patternStyle,
                    showChip: computedChanges.design.showChip,
                    showContactless: computedChanges.design.showContactless,
                    showQrBack: computedChanges.design.showQrBack,
                    holoFinish: computedChanges.design.holoFinish,
                    showAvatar: computedChanges.design.showAvatar,
                    avatarDataUrl: computedChanges.design.avatarDataUrl,
                    avatarLayoutJson: computedChanges.design.imageLayout ? JSON.stringify(computedChanges.design.imageLayout) : undefined,
                  }
                : {}),
            },
          });

          await tx.cardTransaction.create({
            data: {
              cardId: merged.cardId,
              memberName: merged.fullName,
              tier: merged.tier,
              type: options.txType,
              gameId: options.gameId,
              gameName: options.gameName,
              zone: options.zone,
              giftId: options.giftId,
              giftName: options.giftName,
              originalPrice: options.originalPrice ?? 0,
              amountDelta: options.amountDelta ?? merged.balance - prevProfile.balance,
              balanceBefore: prevProfile.balance,
              balanceAfter: merged.balance,
              pointsDelta: options.pointsDelta ?? merged.points - prevProfile.points,
              pointsAfter: merged.points,
              cardTxCounter: nextTxCounter,
              syncStatus: 'COMMITTED',
              source: 'REAL_CARD',
              reason: options.txReason,
            },
          });

          if (options.extraDbOps) {
            await options.extraDbOps(tx, merged);
          }
        });
      } catch (dbErr: any) {
        // ======================== BÙ TRỪ HOÀN TRẢ NGUYÊN TỬ (COMPENSATING ROLLBACK) ========================
        // Ghi trả lại đúng 128-byte rawBefore xuống EEPROM Thẻ để Thẻ và CSDL không bao giờ bị lệch tiền!
        const rollbackWrite = await pcscBridge.execute(buildWriteData(rawBefore, options.personal));
        if (!rollbackWrite.status.ok)
          throw new SmartCardError('Không hoàn tác được thẻ. Cần đối soát trước khi thử lại.', 500, {
            rolledBack: false,
          });

        // Ghi nhận sự kiện kiểm toán ROLLED_BACK vào bảng lịch sử giao dịch
        try {
          await prisma.cardTransaction.create({
            data: {
              cardId: prevProfile.cardId,
              memberName: prevProfile.fullName,
              tier: prevProfile.tier,
              type: 'ATOMIC_ROLLBACK',
              amountDelta: 0,
              balanceBefore: prevProfile.balance,
              balanceAfter: prevProfile.balance,
              pointsDelta: 0,
              pointsAfter: prevProfile.points,
              cardTxCounter: prevProfile.txCounter,
              syncStatus: 'ROLLED_BACK',
              source: 'REAL_CARD',
              reason: `Đã tự động ROLLBACK hoàn trả 128-byte trên Thẻ do lỗi CSDL: ${dbErr?.message}`,
            },
          });
        } catch {
          // Ignore audit write error if DB file itself is locked
        }

        throw new SmartCardError(
          `Giao dịch CSDL gặp sự cố -> Hệ thống đã TỰ ĐỘNG ROLLBACK hoàn trả nguyên trạng số dư (${prevProfile.balance.toLocaleString(
            'vi-VN',
          )} ₫) và Tx#${prevProfile.txCounter} trên Thẻ thông minh! Chi tiết: ${dbErr?.message}`,
          500,
          { rolledBack: true },
        );
      }
    };
    if (options.personal) await commit();
    else await this.asAdmin(commit);

    const updatedDbMember = await prisma.cardMember.findUnique({
      where: { cardId: merged.cardId },
    });

    return {
      profile: decodeCustomerData(rawAfter),
      rawHex: toSpacedHex(rawAfter),
      segments: inspectMemorySegments(rawAfter),
      design: this.mapDesignFromMember(merged.cardId, merged.themeId, updatedDbMember),
      dbSync: {
        inDatabase: true,
        dbBalance: merged.balance,
        dbPoints: merged.points,
        dbTxCounter: nextTxCounter,
        inSync: true,
      },
    };
  }

  public async updateCardProfile(
    updates: Partial<CustomerCardData> & { design?: Partial<CardDesignConfig> },
    pinIfNeeded?: string,
    personal = false,
  ) {
    return this.executeAtomicCardDbMutation(() => updates, {
      personal,
      pinIfNeeded,
      txType: 'PROFILE_EDIT',
      txReason: 'Cập nhật hồ sơ khách hàng đồng bộ Thẻ <-> SQLite',
    });
  }

  public async topUpBalance(
    amount: number,
    pinIfNeeded?: string,
    simulateDbFailure = false,
    order?: {
      orderCode: string;
      cardId: string;
      complete: NonNullable<AtomicMutationOptions['extraDbOps']>;
    },
  ) {
    const addAmount = validateAmount(amount);
    const packages = await prisma.ticketPackage.findMany();
    let bonusPoints = 0;

    const updated = await this.executeAtomicCardDbMutation(
      (curr) => {
        if (order && order.cardId !== curr.cardId) throw new SmartCardError('Đơn thuộc thẻ khác.', 403);
        const pkg = packages.find((p) => p.tier === curr.tier);
        const multiplier = pkg?.pointsMultiplier ?? 1;
        bonusPoints = Math.round(Math.floor(addAmount / 10000) * 5 * multiplier);
        return {
          balance: curr.balance + addAmount,
          points: curr.points + bonusPoints,
        };
      },
      {
        pinIfNeeded,
        simulateDbFailure,
        txType: 'TOPUP',
        orderCode: order?.orderCode,
        extraDbOps: order?.complete,
        txReason: `Nạp ví +${addAmount.toLocaleString('vi-VN')} ₫ (Đồng bộ nguyên tử Thẻ & CSDL)`,
        amountDelta: addAmount,
      },
    );

    return {
      ...updated,
      topUpAmount: addAmount,
      bonusPoints,
    };
  }

  /**
   * Kiểm tra & Đồng bộ khôi phục nếu Thẻ và CSDL bị lệch (Reconciliation)
   */
  public async getSyncStatusWithDb(pinIfNeeded?: string) {
    const card = await this.readCardData(pinIfNeeded);
    const dbMember = card.profile.cardId
      ? await prisma.cardMember.findUnique({ where: { cardId: card.profile.cardId } })
      : null;

    return {
      cardId: card.profile.cardId,
      inSync: Boolean(
        dbMember &&
        dbMember.balance === card.profile.balance &&
        dbMember.points === card.profile.points &&
        dbMember.txCounter === card.profile.txCounter,
      ),
      cardSide: {
        balance: card.profile.balance,
        points: card.profile.points,
        txCounter: card.profile.txCounter,
        crc16: card.profile.crc16,
      },
      dbSide: dbMember
        ? {
            balance: dbMember.balance,
            points: dbMember.points,
            txCounter: dbMember.txCounter,
            lastSyncedCrc: dbMember.lastSyncedCrc,
          }
        : null,
    };
  }

  public async saveCardDesignToDb(cardId: string, design: Partial<CardDesignConfig>) {
    const existing = await prisma.cardMember.findUnique({ where: { cardId } });
    if (existing) {
      const updated = await prisma.cardMember.update({
        where: { cardId },
        data: {
          themeId: design.themeId ?? existing.themeId,
          parkSubtitle: design.parkSubtitle ?? existing.parkSubtitle,
          customTagline: design.customTagline ?? existing.customTagline,
          patternStyle: design.patternStyle ?? existing.patternStyle,
          showChip: design.showChip ?? existing.showChip,
          showContactless: design.showContactless ?? existing.showContactless,
          showQrBack: design.showQrBack ?? existing.showQrBack,
          holoFinish: design.holoFinish ?? existing.holoFinish,
          showAvatar: design.showAvatar,
          avatarDataUrl: design.avatarDataUrl,
          avatarLayoutJson: design.imageLayout ? JSON.stringify(design.imageLayout) : undefined,
        },
      });
      return this.mapDesignFromMember(cardId, updated.themeId, updated);
    }
    return this.mapDesignFromMember(cardId, design.themeId || 1, null);
  }

  public async factoryReset(adminKey: string) {
    const cleanAdmin = validateSecret(adminKey, true);
    if (cleanAdmin.length !== 8) {
      throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
    }

    const peek = await pcscBridge.execute(buildReadData(true), { silentLog: true });
    const oldCardId = peek.status.ok ? decodePublicPeek(peek.data).cardId : '';

    if (oldCardId) await this.assertCardAuthenticRsa('RESET');
    const res = await pcscBridge.execute(buildClearCard(cleanAdmin));
    if (!res.status.ok) {
      throw new SmartCardError(res.status.message, 403, { swHex: res.status.swHex });
    }

    if (oldCardId) {
      await prisma.$transaction(async (tx) => {
        await tx.cardMember.updateMany({
          where: { cardId: oldCardId },
          data: {
            status: 0,
            slotId: null,
            avatarHash: null,
            publicKeyMod: null,
            publicKeyExp: null,
            keyFingerprint: null,
          },
        });
        await tx.mockChip.deleteMany({ where: { cardId: oldCardId } });
      });
    }

    const statusAfter = await pcscBridge.getReaderStatusSnapshot(true);
    return {
      ok: true,
      message: 'Đã xóa trắng EEPROM, khóa AES-128 & cặp khóa RSA-1024 về xuất xưởng.',
      readerStatus: statusAfter,
    };
  }

  // ======================== NGHIỆP VỤ MẬT MÃ HỌC GIAI ĐOẠN 2 + LƯU KHÓA TRONG SQLITE ========================

  public async inspectEepromCipher(): Promise<ParsedCiphertextDump> {
    await this.assertCardAuthenticRsa('INSPECT');
    const res = await this.asAdmin(() => pcscBridge.execute(buildReadCiphertext()));
    if (!res.status.ok) {
      throw new SmartCardError(res.status.message, 400, { swHex: res.status.swHex });
    }
    return parseCiphertextDump(res.data);
  }

  public async getCardRsaPublicKey() {
    const modRes = await pcscBridge.execute(buildGetPubKeyModulus());
    if (!modRes.status.ok) {
      throw new SmartCardError(modRes.status.message, 400, { swHex: modRes.status.swHex });
    }

    const expRes = await pcscBridge.execute(buildGetPubKeyExponent());
    if (!expRes.status.ok) {
      throw new SmartCardError(expRes.status.message, 400, { swHex: expRes.status.swHex });
    }

    const { jwkInfo } = buildRsaPublicKeyFromCardComponents(modRes.data, expRes.data);
    const peekRes = await pcscBridge.execute(buildReadData(true), { silentLog: true });
    const cardId = peekRes.status.ok ? decodePublicPeek(peekRes.data).cardId : '';

    const dbMember = cardId ? await prisma.cardMember.findUnique({ where: { cardId } }) : null;

    const modRawHex = modRes.data.toString('hex').toUpperCase();
    const expRawHex = expRes.data.toString('hex').toUpperCase();

    return {
      cardId,
      modulusBytes: modRes.data,
      exponentBytes: expRes.data,
      modulusHex: toSpacedHex(modRes.data),
      exponentHex: toSpacedHex(expRes.data),
      modulusRawHex: modRawHex,
      exponentRawHex: expRawHex,
      jwk: jwkInfo,
      isRegisteredInBackend: Boolean(dbMember?.publicKeyMod && dbMember.publicKeyMod === modRawHex),
    };
  }

  /**
   * Lưu khóa công khai RSA-1024 của thẻ đang cắm vào bảng CardMember trong SQLite
   */
  public async registerCurrentCardPublicKey(explicitCardId?: string, rotated = false) {
    const pk = await this.getCardRsaPublicKey();
    const cardId = explicitCardId || pk.cardId;
    if (!cardId || cardId !== pk.cardId) throw new SmartCardError('Sai mã thẻ.', 403);
    if (!rotated && !pk.isRegisteredInBackend)
      throw new SmartCardError('Chỉ đăng ký khóa khi phát hành hoặc đổi khóa đã xác thực.', 403);
    if (cardId) {
      await prisma.cardMember.updateMany({
        where: { cardId },
        data: {
          publicKeyMod: pk.modulusRawHex,
          publicKeyExp: pk.exponentRawHex,
          keyFingerprint: pk.jwk.fingerprintSha256,
        },
      });
    }
    return {
      cardId: cardId || 'CARD-JCIDE',
      fingerprintSha256: pk.jwk.fingerprintSha256,
      jwk: pk.jwk,
    };
  }

  public async regenerateCardRsaKeyPair(adminKey: string) {
    const cleanAdmin = validateSecret(adminKey, true);
    if (cleanAdmin.length !== 8) {
      throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
    }
    await this.assertCardAuthenticRsa('ROTATE');
    const genRes = await pcscBridge.execute(buildGenRsaKeyPair(cleanAdmin));
    if (!genRes.status.ok) {
      throw new SmartCardError(genRes.status.message, 403, { swHex: genRes.status.swHex });
    }
    await this.run(buildLogoutPin(true));
    return this.registerCurrentCardPublicKey(undefined, true);
  }

  public async assertCardAuthenticRsa(checkpoint: string, context?: Record<string, unknown>) {
    const cardId = await this.activeId();
    try {
      const report = await this.verifyCardAuthenticityRsa({ checkpoint, context });
      if (
        !report.authentic ||
        report.cardId !== cardId ||
        (context?.cardId && context.cardId !== cardId)
      ) {
        throw new SmartCardError('Xác thực RSA thất bại.', 403);
      }
      pcscBridge.recordCheck(cardId, checkpoint, true);
      return report;
    } catch {
      pcscBridge.recordCheck(cardId, checkpoint, false);
      throw new SmartCardError('Từ chối thẻ. Chữ ký RSA hoặc khóa đã đăng ký không khớp.', 403);
    }
  }

  public async verifyCardAuthenticityRsa(options?: {
    checkpoint?: string;
    context?: Record<string, unknown>;
    simulateTamper?: boolean;
  }): Promise<RsaChallengeVerificationReport> {
    const t0 = performance.now();
    const pk = await this.getCardRsaPublicKey();
    const dbMember = await prisma.cardMember.findUnique({ where: { cardId: pk.cardId } });
    if (!dbMember?.publicKeyMod || !dbMember.publicKeyExp || !dbMember.status)
      throw new SmartCardError('Thẻ chưa đăng ký khóa RSA.', 403);
    const nonce = generateChallenge(16);
    const challenge = options?.context
      ? crypto
          .createHash('sha256')
          .update(nonce)
          .update(JSON.stringify([pk.cardId, options.checkpoint, options.context]))
          .digest()
      : nonce;

    const loadRes = await pcscBridge.execute(buildSignChallengeLoad(challenge));
    if (!loadRes.status.ok) {
      throw new SmartCardError(loadRes.status.message, 400, { swHex: loadRes.status.swHex });
    }

    const sigRes = await pcscBridge.execute(buildSignChallengeRead());
    if (!sigRes.status.ok) {
      throw new SmartCardError(sigRes.status.message, 400, { swHex: sigRes.status.swHex });
    }

    const signatureBuf = Buffer.from(sigRes.data);
    const tampered = Boolean(options?.simulateTamper);
    if (tampered && signatureBuf.length > 0) {
      signatureBuf[0] ^= 0xff;
    }

    const { valid: signatureValid, jwkInfo } = verifyCardChallengeSignature(
      challenge,
      signatureBuf,
      Buffer.from(dbMember.publicKeyMod, 'hex'),
      Buffer.from(dbMember.publicKeyExp, 'hex'),
    );
    const cardId = pk.cardId;
    const registryStatus =
      dbMember.publicKeyMod === pk.modulusRawHex && dbMember.publicKeyExp === pk.exponentRawHex
        ? 'MATCHED'
        : 'MISMATCHED';
    const authentic = signatureValid && registryStatus === 'MATCHED';
    const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;

    let verdictMessage = '';
    if (!signatureValid) {
      verdictMessage = tampered
        ? 'PHÁT HIỆN GIẢ MẠO (TAMPER DETECTED): Chữ ký RSA-1024 bị biến đổi, không khớp với Public Key JWK!'
        : 'CẢNH BÁO THẺ GIẢ: Chữ ký số RSA-1024 không hợp lệ!';
    } else if (registryStatus === 'MISMATCHED') {
      verdictMessage =
        'CẢNH BÁO CLONE THẺ: Chữ ký toán học đúng nhưng Public Key KHÔNG khớp với thẻ gốc trong CSDL SQLite!';
    } else if (registryStatus === 'MATCHED') {
      verdictMessage =
        'XÁC THỰC THÀNH CÔNG: Thẻ thật chính hãng ParkSmart (Chữ ký RSA-1024 & CSDL SQLite khớp 100%)!';
    } else {
      verdictMessage =
        'Chữ ký RSA-1024 hợp lệ trên thẻ (Chưa lưu khóa trong CSDL — Admin có thể bấm Đăng ký khóa).';
    }

    return {
      cardId,
      algorithm: 'RSA-1024 / SHA-1 PKCS#1 v1.5 (ALG_RSA_SHA_PKCS1)',
      challengeHex: toSpacedHex(challenge),
      signatureHex: toSpacedHex(signatureBuf),
      modulusHex: pk.modulusHex,
      exponentHex: pk.exponentHex,
      jwk: jwkInfo,
      signatureValid,
      registryStatus,
      authentic,
      tamperedSimulation: tampered,
      elapsedMs,
      verdictMessage,
    };
  }
}

export const cardService = new CardService();
