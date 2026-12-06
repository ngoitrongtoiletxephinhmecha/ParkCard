"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.cardService = exports.CardService = exports.SmartCardError = void 0;
const prisma_1 = require("../db/prisma");
const apduBuilder_1 = require("../smartcard/apduBuilder");
const cardCodec_1 = require("../smartcard/cardCodec");
const rsaVerifier_1 = require("../smartcard/rsaVerifier");
const pcscBridge_1 = require("../smartcard/pcscBridge");
const cardValidator_1 = require("../utils/cardValidator");
class SmartCardError extends Error {
    statusCode;
    swHex;
    triesRemaining;
    isLocked;
    rolledBack;
    constructor(message, statusCode = 400, extra) {
        super(message);
        this.statusCode = statusCode;
        this.swHex = extra?.swHex;
        this.triesRemaining = extra?.triesRemaining;
        this.isLocked = extra?.isLocked;
        this.rolledBack = extra?.rolledBack;
    }
}
exports.SmartCardError = SmartCardError;
class CardService {
    /**
     * Đồng bộ Khay Thẻ Ảo từ các bản ghi CardMember lưu bền vững trong SQLite khi server khởi động
     */
    async initializeDeckFromDatabase() {
        const members = await prisma_1.prisma.cardMember.findMany({
            where: { slotId: { not: null } },
            orderBy: { slotId: 'asc' },
        });
        const hydratedKeys = pcscBridge_1.pcscBridge.hydrateDeckFromDbMembers(members);
        // Ở chế độ Mock, cập nhật lại khóa RSA vừa khởi tạo của bộ mô phỏng khớp với bản ghi DB
        if (pcscBridge_1.pcscBridge.getMode() === 'mock') {
            for (const hk of hydratedKeys) {
                const { jwkInfo } = (0, rsaVerifier_1.buildRsaPublicKeyFromCardComponents)(Buffer.from(hk.modulusHex, 'hex'), Buffer.from(hk.exponentHex, 'hex'));
                await prisma_1.prisma.cardMember.update({
                    where: { cardId: hk.cardId },
                    data: {
                        publicKeyMod: hk.modulusHex,
                        publicKeyExp: hk.exponentHex,
                        keyFingerprint: jwkInfo.fingerprintSha256,
                    },
                });
            }
        }
        else {
            const active = pcscBridge_1.pcscBridge.getActiveSlotSummary();
            if (active && !active.isBlank && active.pinTriesRemaining < 3) {
                try {
                    await pcscBridge_1.pcscBridge.insertSlot(active.slotId);
                    if (active.cardId) {
                        await this.registerCurrentCardPublicKey(active.cardId);
                    }
                }
                catch {
                    // Ignore if JCIDE reader is not open at server boot
                }
            }
        }
    }
    async generateNextCardIdFromDb() {
        const year = new Date().getFullYear();
        const count = await prisma_1.prisma.cardMember.count();
        let seq = count + 1;
        // Đảm bảo mã thẻ sinh ra không bao giờ trùng trong CSDL
        // eslint-disable-next-line no-constant-condition
        while (true) {
            const candidate = `PK-${year}-${String(seq).padStart(4, '0')}`;
            const exists = await prisma_1.prisma.cardMember.findUnique({ where: { cardId: candidate } });
            if (!exists)
                return candidate;
            seq++;
        }
    }
    parseImageLayout(rawJson) {
        const fallback = {
            mode: 'badge',
            posX: 84,
            posY: 50,
            size: 'md',
            shape: 'rounded',
            overlayDim: 38,
        };
        if (!rawJson)
            return fallback;
        try {
            const p = JSON.parse(rawJson);
            if (!p || typeof p !== 'object')
                return fallback;
            return {
                mode: p.mode === 'full' ? 'full' : 'badge',
                posX: typeof p.posX === 'number' ? Math.max(8, Math.min(92, Math.round(p.posX))) : 84,
                posY: typeof p.posY === 'number' ? Math.max(12, Math.min(88, Math.round(p.posY))) : 50,
                size: p.size === 'sm' || p.size === 'lg' ? p.size : 'md',
                shape: p.shape === 'circle' ? 'circle' : 'rounded',
                overlayDim: typeof p.overlayDim === 'number'
                    ? Math.max(10, Math.min(80, Math.round(p.overlayDim)))
                    : 38,
            };
        }
        catch {
            return fallback;
        }
    }
    mapDesignFromMember(cardId, themeId, dbMember) {
        return {
            cardId,
            themeId: themeId || 1,
            parkSubtitle: dbMember?.parkSubtitle || 'WONDERLAND RESORT & THEME PARK',
            customTagline: dbMember?.customTagline || 'SMART ACCESS • E-WALLET • REWARDS',
            patternStyle: (['aurora', 'circuit', 'waves', 'stars'].includes(dbMember?.patternStyle || '')
                ? dbMember?.patternStyle
                : 'aurora'),
            showChip: dbMember?.showChip ?? true,
            showContactless: dbMember?.showContactless ?? true,
            showQrBack: dbMember?.showQrBack ?? true,
            holoFinish: dbMember?.holoFinish ?? true,
            showAvatar: dbMember?.showAvatar ?? true,
            avatarDataUrl: dbMember?.avatarDataUrl ?? null,
            imageLayout: this.parseImageLayout(dbMember?.avatarLayoutJson),
        };
    }
    async selectAppletExplicit() {
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildSelectApplet)(apduBuilder_1.APPLET_AID_HEX), {
            skipAutoSelect: true,
        });
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 400, { swHex: res.status.swHex });
        }
        return this.getCardStatusDetailed();
    }
    async getCardStatusDetailed() {
        const statusRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetStatus)());
        if (!statusRes.status.ok) {
            throw new SmartCardError(statusRes.status.message, 400, { swHex: statusRes.status.swHex });
        }
        const cardStatus = (0, apduBuilder_1.parseCardStatusBytes)(statusRes.data);
        const snapshot = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        return {
            ...snapshot,
            cardStatus,
        };
    }
    /**
     * Đồng bộ số lượt thử PIN còn lại vào cả Khay Thẻ Ảo trên RAM và bảng CardMember trong SQLite
     */
    async persistPinTriesState(triesRemaining, explicitCardId) {
        const bounded = Math.max(0, Math.min(3, Math.round(triesRemaining)));
        pcscBridge_1.pcscBridge.syncActiveSlotState({ pinTriesRemaining: bounded });
        let cardId = explicitCardId || pcscBridge_1.pcscBridge.getActiveSlotSummary()?.cardId || '';
        if (!cardId) {
            try {
                const peek = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildReadData)(true), { silentLog: true });
                if (peek.status.ok) {
                    cardId = (0, cardCodec_1.decodePublicPeek)(peek.data).cardId;
                }
            }
            catch {
                // Ignore peek error
            }
        }
        if (cardId) {
            try {
                await prisma_1.prisma.cardMember.updateMany({
                    where: { cardId },
                    data: { pinTriesRemaining: bounded },
                });
            }
            catch {
                // Ignore optional DB sync error
            }
        }
    }
    /**
     * Phát hành thẻ mới nguyên tử lên cả Thẻ thông minh (AES-128 + RSA-1024) và CSDL SQLite
     */
    async issueCard(payload) {
        const statusSnap = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        if (!statusSnap.cardPresent) {
            throw new SmartCardError(statusSnap.lastError || 'Không phát hiện thẻ trong đầu đọc để phát hành.', 400);
        }
        const pin = (payload.pin || '').trim();
        const pinErr = (0, cardValidator_1.validatePinFormat)(pin, 'Mã PIN khởi tạo');
        if (pinErr) {
            throw new SmartCardError(pinErr, 400);
        }
        const profileErr = (0, cardValidator_1.validateCardProfileInput)({
            cardId: payload.cardId,
            fullName: payload.fullName,
            birthDate: payload.birthDate,
            phone: payload.phone,
            identityNumber: payload.identityNumber,
            expiryDate: payload.expiryDate || '2027-12-31',
            initialBalance: payload.initialBalance ?? 0,
            isNewIssue: true,
        }, { requireAllFields: true });
        if (profileErr) {
            throw new SmartCardError(profileErr, 400);
        }
        const alreadyHasPin = Boolean(statusSnap.cardStatus?.pinInitialized);
        const adminKey = payload.adminKey || process.env.ADMIN_MASTER_KEY || '99999999';
        if (alreadyHasPin && !payload.overwriteExisting) {
            throw new SmartCardError('Thẻ đang cắm đã được phát hành trước đó. Hãy bấm "Lấy Phôi Thẻ Trắng Mới" hoặc bật tùy chọn Ghi đè.', 409);
        }
        const activeSlotId = statusSnap.activeSlotId || null;
        const cardId = (payload.cardId || '').trim() || (await this.generateNextCardIdFromDb());
        const cleanCccd = (payload.identityNumber || '').trim();
        if (cleanCccd) {
            const dupCccd = await prisma_1.prisma.cardMember.findFirst({
                where: {
                    identityNumber: cleanCccd,
                    status: { not: 0 },
                    cardId: { not: cardId },
                    ...(activeSlotId ? { OR: [{ slotId: null }, { slotId: { not: activeSlotId } }] } : {}),
                },
            });
            if (dupCccd) {
                throw new SmartCardError(`Số căn cước công dân ${cleanCccd} đã được đăng ký cho thẻ ${dupCccd.cardId} (${dupCccd.fullName}).`, 409);
            }
        }
        const tier = ([1, 2, 3, 4].includes(Number(payload.tier)) ? Number(payload.tier) : 1);
        const initialBalance = Math.max(0, Math.round(Number(payload.initialBalance || 0)));
        const bonusPoints = Math.floor(initialBalance / 10000);
        // Pha 1: Cài PIN + Sinh khóa AES/RSA & Ghi 128-byte mã hóa xuống Thẻ
        const setupRes = await pcscBridge_1.pcscBridge.execute(alreadyHasPin ? (0, apduBuilder_1.buildSetupPin)(pin, adminKey) : (0, apduBuilder_1.buildSetupPin)(pin));
        if (!setupRes.status.ok) {
            throw new SmartCardError(setupRes.status.message, 400, {
                swHex: setupRes.status.swHex,
            });
        }
        const customerProfile = {
            cardId,
            fullName: (0, cardValidator_1.normalizeFullName)(payload.fullName),
            birthDate: payload.birthDate.trim(),
            phone: payload.phone.trim(),
            balance: initialBalance,
            points: bonusPoints,
            expiryDate: (payload.expiryDate || '2027-12-31').trim(),
            tier,
            status: 1,
            themeId: payload.themeId || tier,
            gender: ([0, 1, 2].includes(Number(payload.gender)) ? Number(payload.gender) : 0),
            gamesPlayed: 0,
            identityNumber: cleanCccd,
            keyVersion: 1,
            txCounter: 1,
        };
        const raw128 = (0, cardCodec_1.encodeCustomerData)(customerProfile);
        const crcHex = (0, cardCodec_1.computeCrc16)(raw128, 0, 126).toString(16).toUpperCase().padStart(4, '0');
        const writeRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildWriteData)(raw128));
        if (!writeRes.status.ok) {
            throw new SmartCardError(writeRes.status.message, 400, {
                swHex: writeRes.status.swHex,
            });
        }
        pcscBridge_1.pcscBridge.syncActiveSlotState({
            pin,
            raw128,
            pinTriesRemaining: 3,
            pinHistoryHashes: [],
        });
        // Đọc khóa công khai RSA-1024 từ chip thẻ
        let modHex = null;
        let expHex = null;
        let fp = null;
        try {
            const pk = await this.getCardRsaPublicKey();
            modHex = pk.modulusRawHex;
            expHex = pk.exponentRawHex;
            fp = pk.jwk.fingerprintSha256;
        }
        catch {
            // Dự phòng tương thích ngược
        }
        // Pha 2: Lưu nguyên tử vào SQLite qua Prisma Transaction
        try {
            await prisma_1.prisma.$transaction(async (tx) => {
                if (activeSlotId) {
                    // Giải phóng slotId cũ nếu phôi thẻ đó vừa được cấp đè sang mã thẻ mới
                    await tx.cardMember.updateMany({
                        where: { slotId: activeSlotId, cardId: { not: cardId } },
                        data: { slotId: null },
                    });
                }
                await tx.cardMember.upsert({
                    where: { cardId },
                    create: {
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
                        mockPinBackup: pin,
                        pinTriesRemaining: 3,
                        pinHistoryJson: '[]',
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
                        avatarLayoutJson: payload.design?.imageLayout
                            ? JSON.stringify(payload.design.imageLayout)
                            : '{}',
                    },
                    update: {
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
                        mockPinBackup: pin,
                        pinTriesRemaining: 3,
                        pinHistoryJson: '[]',
                        txCounter: 1,
                        lastSyncedCrc: crcHex,
                        ...(payload.design?.avatarDataUrl !== undefined
                            ? { avatarDataUrl: payload.design.avatarDataUrl }
                            : {}),
                        ...(payload.design?.showAvatar !== undefined
                            ? { showAvatar: payload.design.showAvatar }
                            : {}),
                        ...(payload.design?.imageLayout !== undefined
                            ? { avatarLayoutJson: JSON.stringify(payload.design.imageLayout) }
                            : {}),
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
        }
        catch (dbErr) {
            // Rollback bù trừ: Xóa trắng lại thẻ nếu ghi CSDL thất bại!
            await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildClearCard)(adminKey));
            pcscBridge_1.pcscBridge.syncActiveSlotState({ blank: true });
            throw new SmartCardError(`Lỗi ghi CSDL khi phát hành thẻ (${dbErr?.message}) -> Đã tự động xóa hoàn trả phôi thẻ về trạng thái trắng!`, 500, { rolledBack: true });
        }
        const dbMember = await prisma_1.prisma.cardMember.findUnique({ where: { cardId } });
        const decoded = (0, cardCodec_1.decodeCustomerData)(raw128);
        return {
            profile: decoded,
            rawHex: (0, apduBuilder_1.toSpacedHex)(raw128),
            segments: (0, cardCodec_1.inspectMemorySegments)(raw128),
            design: this.mapDesignFromMember(cardId, customerProfile.themeId, dbMember),
            rsaKeyInfo: fp ? { cardId, fingerprintSha256: fp } : null,
        };
    }
    async verifyPin(pin) {
        const cleanPin = (pin || '').trim();
        if (!/^\d{4,8}$/.test(cleanPin)) {
            throw new SmartCardError('Mã PIN phải gồm từ 4 đến 8 chữ số.', 400);
        }
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildVerifyPin)(cleanPin));
        const statusAfter = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetStatus)(), { silentLog: true });
        const cardStatus = statusAfter.status.ok ? (0, apduBuilder_1.parseCardStatusBytes)(statusAfter.data) : null;
        const effectiveTries = res.status.ok
            ? 3
            : (res.status.triesRemaining ?? cardStatus?.pinTriesRemaining ?? 0);
        await this.persistPinTriesState(effectiveTries);
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 401, {
                swHex: res.status.swHex,
                triesRemaining: effectiveTries,
                isLocked: res.status.isLocked ?? (cardStatus?.pinLocked || effectiveTries === 0),
            });
        }
        let cardData = null;
        if (cardStatus?.dataInitialized) {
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
    async changePin(oldPin, newPin) {
        const cleanOld = (oldPin || '').trim();
        const cleanNew = (newPin || '').trim();
        const oldErr = (0, cardValidator_1.validatePinFormat)(cleanOld, 'Mã PIN hiện tại');
        if (oldErr)
            throw new SmartCardError(oldErr, 400);
        const newErr = (0, cardValidator_1.validatePinFormat)(cleanNew, 'Mã PIN mới');
        if (newErr)
            throw new SmartCardError(newErr, 400);
        if (cleanNew === cleanOld) {
            throw new SmartCardError('Mã PIN mới không được trùng với mã PIN hiện tại.', 400, { swHex: '6A89' });
        }
        // Tra cứu lịch sử 2 lần mã PIN gần nhất của thẻ đang cắm (kết hợp RAM Slot & SQLite)
        let cardId = pcscBridge_1.pcscBridge.getActiveSlotSummary()?.cardId || '';
        if (!cardId) {
            try {
                const peek = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildReadData)(true), { silentLog: true });
                if (peek.status.ok) {
                    cardId = (0, cardCodec_1.decodePublicPeek)(peek.data).cardId;
                }
            }
            catch {
                // Ignore
            }
        }
        const dbMember = cardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId } })
            : null;
        const slotHistory = pcscBridge_1.pcscBridge.getActiveSlotPinHistory();
        const dbHistory = (0, cardValidator_1.parsePinHistoryHashes)(dbMember?.pinHistoryJson);
        const prevHashes = slotHistory.length >= dbHistory.length ? slotHistory : dbHistory;
        if (prevHashes.includes((0, cardValidator_1.hashPinForHistory)(cleanNew))) {
            // Xác thực oldPin trước để nếu nhập sai oldPin vẫn trừ lượt thử đúng quy chuẩn bảo mật
            const verifyOld = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildVerifyPin)(cleanOld));
            if (!verifyOld.status.ok) {
                const stErr = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetStatus)(), { silentLog: true });
                const parsedErr = stErr.status.ok ? (0, apduBuilder_1.parseCardStatusBytes)(stErr.data) : null;
                const triesAfterErr = verifyOld.status.triesRemaining ?? parsedErr?.pinTriesRemaining;
                if (typeof triesAfterErr === 'number') {
                    await this.persistPinTriesState(triesAfterErr, cardId || undefined);
                }
                throw new SmartCardError(verifyOld.status.message, 400, {
                    swHex: verifyOld.status.swHex,
                    triesRemaining: triesAfterErr,
                    isLocked: verifyOld.status.isLocked ?? parsedErr?.pinLocked,
                });
            }
            await this.persistPinTriesState(3, cardId || undefined);
            throw new SmartCardError('Mã PIN mới không được trùng với 2 lần đổi PIN trước đó. Vui lòng chọn mã PIN khác.', 400, { swHex: '6A89' });
        }
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildChangePin)(cleanOld, cleanNew));
        if (!res.status.ok) {
            const statusErr = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetStatus)(), { silentLog: true });
            const parsedErr = statusErr.status.ok ? (0, apduBuilder_1.parseCardStatusBytes)(statusErr.data) : null;
            const triesAfterErr = res.status.triesRemaining ?? parsedErr?.pinTriesRemaining;
            if (typeof triesAfterErr === 'number' && res.status.swHex !== '6A89') {
                await this.persistPinTriesState(triesAfterErr, cardId || undefined);
            }
            throw new SmartCardError(res.status.message, 400, {
                swHex: res.status.swHex,
                triesRemaining: triesAfterErr,
                isLocked: res.status.isLocked ?? parsedErr?.pinLocked,
            });
        }
        const nextHistory = (0, cardValidator_1.pushPreviousPinHash)(prevHashes, cleanOld);
        const statusAfter = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetStatus)(), { silentLog: true });
        pcscBridge_1.pcscBridge.syncActiveSlotState({
            pin: cleanNew,
            pinTriesRemaining: 3,
            pinHistoryHashes: nextHistory,
        });
        // Đồng bộ keyWrapVersion, lịch sử 2 lần PIN cũ & khôi phục 3 lượt thử vào CSDL
        try {
            if (!cardId) {
                const peek = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildReadData)(true), { silentLog: true });
                cardId = peek.status.ok ? (0, cardCodec_1.decodePublicPeek)(peek.data).cardId : '';
            }
            if (cardId) {
                await prisma_1.prisma.cardMember.updateMany({
                    where: { cardId },
                    data: {
                        keyWrapVersion: { increment: 1 },
                        mockPinBackup: cleanNew,
                        pinTriesRemaining: 3,
                        pinHistoryJson: JSON.stringify(nextHistory),
                    },
                });
            }
        }
        catch {
            // Ignore optional metadata sync failure
        }
        return {
            ok: true,
            swHex: res.status.swHex,
            message: 'Đổi PIN & bọc lại khóa AES-128 Master Key (Key-Wrap) thành công! Bản mã 128-byte trên EEPROM giữ nguyên 100%.',
            cardStatus: statusAfter.status.ok ? (0, apduBuilder_1.parseCardStatusBytes)(statusAfter.data) : null,
        };
    }
    async unblockPinByAdmin(adminKey, newPin) {
        const cleanAdmin = (adminKey || '').trim();
        if (cleanAdmin.length !== 8) {
            throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
        }
        const cleanNewPin = newPin ? newPin.trim() : undefined;
        if (cleanNewPin && !/^\d{4,8}$/.test(cleanNewPin)) {
            throw new SmartCardError('Mã PIN đặt lại phải gồm từ 4 đến 8 chữ số (0-9).', 400);
        }
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildUnblockPin)(cleanAdmin, cleanNewPin));
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 403, {
                swHex: res.status.swHex,
            });
        }
        const statusAfter = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetStatus)(), { silentLog: true });
        pcscBridge_1.pcscBridge.syncActiveSlotState({ pin: cleanNewPin, pinTriesRemaining: 3 });
        await this.persistPinTriesState(3);
        if (cleanNewPin) {
            try {
                const peek = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildReadData)(true), { silentLog: true });
                const cardId = peek.status.ok ? (0, cardCodec_1.decodePublicPeek)(peek.data).cardId : '';
                if (cardId) {
                    const existingMember = await prisma_1.prisma.cardMember.findUnique({ where: { cardId } });
                    const oldPin = existingMember?.mockPinBackup;
                    let nextHist = (0, cardValidator_1.parsePinHistoryHashes)(existingMember?.pinHistoryJson);
                    if (oldPin && oldPin !== cleanNewPin) {
                        nextHist = (0, cardValidator_1.pushPreviousPinHash)(nextHist, oldPin);
                    }
                    pcscBridge_1.pcscBridge.syncActiveSlotState({ pinHistoryHashes: nextHist });
                    await prisma_1.prisma.cardMember.updateMany({
                        where: { cardId },
                        data: {
                            keyWrapVersion: { increment: 1 },
                            mockPinBackup: cleanNewPin,
                            pinTriesRemaining: 3,
                            pinHistoryJson: JSON.stringify(nextHist),
                        },
                    });
                }
            }
            catch {
                // Ignore
            }
        }
        return {
            ok: true,
            swHex: res.status.swHex,
            message: cleanNewPin
                ? 'Admin mở khóa PUK & bọc lại khóa AES-128 sang PIN mới thành công (Khôi phục 3/3 lượt thử)!'
                : 'Admin mở khóa PUK thành công! Đã khôi phục 3/3 lượt thử cho mã PIN hiện tại.',
            cardStatus: statusAfter.status.ok ? (0, apduBuilder_1.parseCardStatusBytes)(statusAfter.data) : null,
        };
    }
    async logoutPinSession() {
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildLogoutPin)());
        const statusAfter = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetStatus)(), { silentLog: true });
        return {
            ok: res.status.ok,
            message: 'Đã khóa phiên PIN & xóa khóa AES-128 DEK khỏi RAM thẻ.',
            cardStatus: statusAfter.status.ok ? (0, apduBuilder_1.parseCardStatusBytes)(statusAfter.data) : null,
        };
    }
    /**
     * Đọc 128-byte giải mã từ thẻ kết hợp cấu hình thiết kế lưu trong SQLite
     */
    async readCardData(pinIfNeeded) {
        if (pinIfNeeded) {
            const verifyRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildVerifyPin)(pinIfNeeded.trim()));
            if (!verifyRes.status.ok) {
                const stErr = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetStatus)(), { silentLog: true });
                const parsedSt = stErr.status.ok ? (0, apduBuilder_1.parseCardStatusBytes)(stErr.data) : null;
                const effectiveTries = verifyRes.status.triesRemaining ?? parsedSt?.pinTriesRemaining ?? 0;
                await this.persistPinTriesState(effectiveTries);
                throw new SmartCardError(verifyRes.status.message, 401, {
                    swHex: verifyRes.status.swHex,
                    triesRemaining: effectiveTries,
                    isLocked: verifyRes.status.isLocked ?? (parsedSt?.pinLocked || effectiveTries === 0),
                });
            }
            await this.persistPinTriesState(3);
        }
        const readRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildReadData)(false));
        if (!readRes.status.ok) {
            throw new SmartCardError(readRes.status.message, 401, {
                swHex: readRes.status.swHex,
                isLocked: readRes.status.isLocked,
            });
        }
        const profile = (0, cardCodec_1.decodeCustomerData)(readRes.data);
        const dbMember = profile.cardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId: profile.cardId } })
            : null;
        const design = this.mapDesignFromMember(profile.cardId || 'UNASSIGNED', profile.themeId || 1, dbMember);
        return {
            profile,
            rawBuffer: Buffer.from(readRes.data),
            rawHex: readRes.dataHex,
            segments: (0, cardCodec_1.inspectMemorySegments)(readRes.data),
            design,
            dbSync: dbMember
                ? {
                    inDatabase: true,
                    dbBalance: dbMember.balance,
                    dbPoints: dbMember.points,
                    dbTxCounter: dbMember.txCounter,
                    inSync: dbMember.balance === profile.balance &&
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
    async executeAtomicCardDbMutation(mutator, options) {
        // Bước 0: Đọc ảnh chụp 128-byte gốc trước khi biến đổi để sẵn sàng Rollback nếu cần!
        const current = await this.readCardData(options.pinIfNeeded);
        const rawBefore = current.rawBuffer;
        const prevProfile = current.profile;
        const dbExisting = prevProfile.cardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId: prevProfile.cardId } })
            : null;
        const computedChanges = mutator(prevProfile);
        const nextTxCounter = Math.max(prevProfile.txCounter || 0, dbExisting?.txCounter || 0) + 1;
        const merged = {
            ...prevProfile,
            ...computedChanges,
            status: (computedChanges.status ?? prevProfile.status ?? 1),
            tier: (computedChanges.tier ?? prevProfile.tier ?? 1),
            gender: (computedChanges.gender ?? prevProfile.gender ?? 0),
            txCounter: nextTxCounter,
        };
        const rawAfter = (0, cardCodec_1.encodeCustomerData)(merged);
        const crcHex = (0, cardCodec_1.computeCrc16)(rawAfter, 0, 126).toString(16).toUpperCase().padStart(4, '0');
        // PHA 1: Ghi khối 128-byte mới xuống EEPROM Thẻ thông minh (mã hóa AES-128-CBC)
        const writeRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildWriteData)(rawAfter));
        if (!writeRes.status.ok) {
            throw new SmartCardError(writeRes.status.message, 400, {
                swHex: writeRes.status.swHex,
            });
        }
        pcscBridge_1.pcscBridge.syncActiveSlotState({ raw128: rawAfter });
        // PHA 2: Commit ACID Transaction vào CSDL SQLite
        try {
            await prisma_1.prisma.$transaction(async (tx) => {
                if (options.simulateDbFailure) {
                    throw new Error('MÔ PHỎNG SỰ CỐ CSDL (SIMULATED_DB_CRASH): Mất kết nối SQLite đột ngột ngay ở Pha 2 sau khi đã ghi thẻ!');
                }
                await tx.cardMember.upsert({
                    where: { cardId: merged.cardId },
                    create: {
                        cardId: merged.cardId,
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
                    },
                    update: {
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
                                ...(computedChanges.design.parkSubtitle !== undefined
                                    ? { parkSubtitle: computedChanges.design.parkSubtitle }
                                    : {}),
                                ...(computedChanges.design.customTagline !== undefined
                                    ? { customTagline: computedChanges.design.customTagline }
                                    : {}),
                                ...(computedChanges.design.patternStyle !== undefined
                                    ? { patternStyle: computedChanges.design.patternStyle }
                                    : {}),
                                ...(computedChanges.design.showChip !== undefined
                                    ? { showChip: computedChanges.design.showChip }
                                    : {}),
                                ...(computedChanges.design.showContactless !== undefined
                                    ? { showContactless: computedChanges.design.showContactless }
                                    : {}),
                                ...(computedChanges.design.showQrBack !== undefined
                                    ? { showQrBack: computedChanges.design.showQrBack }
                                    : {}),
                                ...(computedChanges.design.holoFinish !== undefined
                                    ? { holoFinish: computedChanges.design.holoFinish }
                                    : {}),
                                ...(computedChanges.design.showAvatar !== undefined
                                    ? { showAvatar: computedChanges.design.showAvatar }
                                    : {}),
                                ...(computedChanges.design.avatarDataUrl !== undefined
                                    ? { avatarDataUrl: computedChanges.design.avatarDataUrl }
                                    : {}),
                                ...(computedChanges.design.imageLayout !== undefined
                                    ? { avatarLayoutJson: JSON.stringify(computedChanges.design.imageLayout) }
                                    : {}),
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
        }
        catch (dbErr) {
            // ======================== BÙ TRỪ HOÀN TRẢ NGUYÊN TỬ (COMPENSATING ROLLBACK) ========================
            // Ghi trả lại đúng 128-byte rawBefore xuống EEPROM Thẻ để Thẻ và CSDL không bao giờ bị lệch tiền!
            const rollbackWrite = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildWriteData)(rawBefore));
            if (rollbackWrite.status.ok) {
                pcscBridge_1.pcscBridge.syncActiveSlotState({ raw128: rawBefore });
            }
            // Ghi nhận sự kiện kiểm toán ROLLED_BACK vào bảng lịch sử giao dịch
            try {
                await prisma_1.prisma.cardTransaction.create({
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
            }
            catch {
                // Ignore audit write error if DB file itself is locked
            }
            throw new SmartCardError(`Giao dịch CSDL gặp sự cố -> Hệ thống đã TỰ ĐỘNG ROLLBACK hoàn trả nguyên trạng số dư (${prevProfile.balance.toLocaleString('vi-VN')} ₫) và Tx#${prevProfile.txCounter} trên Thẻ thông minh! Chi tiết: ${dbErr?.message}`, 500, { rolledBack: true });
        }
        const updatedDbMember = await prisma_1.prisma.cardMember.findUnique({
            where: { cardId: merged.cardId },
        });
        return {
            profile: (0, cardCodec_1.decodeCustomerData)(rawAfter),
            rawHex: (0, apduBuilder_1.toSpacedHex)(rawAfter),
            segments: (0, cardCodec_1.inspectMemorySegments)(rawAfter),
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
    async updateCardProfile(updates, pinIfNeeded) {
        const validationErr = (0, cardValidator_1.validateCardProfileInput)({
            fullName: updates.fullName,
            birthDate: updates.birthDate,
            phone: updates.phone,
            identityNumber: updates.identityNumber,
            expiryDate: updates.expiryDate,
        }, { requireAllFields: false });
        if (validationErr) {
            throw new SmartCardError(validationErr, 400);
        }
        const current = await this.readCardData(pinIfNeeded);
        const mergedBirth = (updates.birthDate ?? current.profile.birthDate).trim();
        const mergedExpiry = (updates.expiryDate ?? current.profile.expiryDate).trim();
        const crossDateErr = (0, cardValidator_1.validateCardProfileInput)({ birthDate: mergedBirth, expiryDate: mergedExpiry }, { requireAllFields: false });
        if (crossDateErr) {
            throw new SmartCardError(crossDateErr, 400);
        }
        if (updates.identityNumber !== undefined) {
            const cleanCccd = updates.identityNumber.trim();
            const dupCccd = await prisma_1.prisma.cardMember.findFirst({
                where: {
                    identityNumber: cleanCccd,
                    status: { not: 0 },
                    cardId: { not: current.profile.cardId },
                },
            });
            if (dupCccd) {
                throw new SmartCardError(`Số căn cước công dân ${cleanCccd} đã được đăng ký cho thẻ ${dupCccd.cardId} (${dupCccd.fullName}).`, 409);
            }
        }
        const sanitizedUpdates = {
            ...updates,
            ...(updates.fullName !== undefined ? { fullName: (0, cardValidator_1.normalizeFullName)(updates.fullName) } : {}),
            ...(updates.phone !== undefined ? { phone: updates.phone.trim() } : {}),
            ...(updates.identityNumber !== undefined
                ? { identityNumber: updates.identityNumber.trim() }
                : {}),
            ...(updates.birthDate !== undefined ? { birthDate: updates.birthDate.trim() } : {}),
            ...(updates.expiryDate !== undefined ? { expiryDate: updates.expiryDate.trim() } : {}),
        };
        return this.executeAtomicCardDbMutation(() => sanitizedUpdates, {
            txType: 'PROFILE_EDIT',
            txReason: 'Cập nhật hồ sơ khách hàng đồng bộ Thẻ <-> SQLite',
        });
    }
    async topUpBalance(amount, pinIfNeeded, simulateDbFailure = false) {
        const addAmount = Math.round(Number(amount || 0));
        if (!Number.isFinite(addAmount) || addAmount < 10000) {
            throw new SmartCardError('Số tiền nạp tối thiểu là 10.000 VNĐ.', 400);
        }
        const packages = await prisma_1.prisma.ticketPackage.findMany();
        let bonusPoints = 0;
        const updated = await this.executeAtomicCardDbMutation((curr) => {
            const pkg = packages.find((p) => p.tier === curr.tier);
            const multiplier = pkg?.pointsMultiplier ?? 1;
            bonusPoints = Math.round(Math.floor(addAmount / 10000) * 5 * multiplier);
            return {
                balance: curr.balance + addAmount,
                points: curr.points + bonusPoints,
            };
        }, {
            pinIfNeeded,
            simulateDbFailure,
            txType: 'TOPUP',
            txReason: `Nạp ví +${addAmount.toLocaleString('vi-VN')} ₫ (Đồng bộ nguyên tử Thẻ & CSDL)`,
            amountDelta: addAmount,
        });
        return {
            ...updated,
            topUpAmount: addAmount,
            bonusPoints,
        };
    }
    /**
     * Kiểm tra & Đồng bộ khôi phục nếu Thẻ và CSDL bị lệch (Reconciliation)
     */
    async getSyncStatusWithDb(pinIfNeeded) {
        const card = await this.readCardData(pinIfNeeded);
        const dbMember = card.profile.cardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId: card.profile.cardId } })
            : null;
        return {
            cardId: card.profile.cardId,
            inSync: Boolean(dbMember &&
                dbMember.balance === card.profile.balance &&
                dbMember.points === card.profile.points &&
                dbMember.txCounter === card.profile.txCounter),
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
    async saveCardDesignToDb(cardId, design) {
        const existing = await prisma_1.prisma.cardMember.findUnique({ where: { cardId } });
        if (existing) {
            const updated = await prisma_1.prisma.cardMember.update({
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
                    showAvatar: design.showAvatar ?? existing.showAvatar,
                    ...(design.avatarDataUrl !== undefined ? { avatarDataUrl: design.avatarDataUrl } : {}),
                    ...(design.imageLayout !== undefined
                        ? { avatarLayoutJson: JSON.stringify(design.imageLayout) }
                        : {}),
                },
            });
            return this.mapDesignFromMember(cardId, updated.themeId, updated);
        }
        return this.mapDesignFromMember(cardId, design.themeId || 1, null);
    }
    async factoryReset(adminKey) {
        const cleanAdmin = (adminKey || '').trim();
        if (cleanAdmin.length !== 8) {
            throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
        }
        const peek = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildReadData)(true), { silentLog: true });
        const oldCardId = peek.status.ok ? (0, cardCodec_1.decodePublicPeek)(peek.data).cardId : '';
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildClearCard)(cleanAdmin));
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 403, { swHex: res.status.swHex });
        }
        pcscBridge_1.pcscBridge.syncActiveSlotState({ blank: true });
        if (oldCardId) {
            await prisma_1.prisma.cardMember.updateMany({
                where: { cardId: oldCardId },
                data: { status: 0, slotId: null },
            });
        }
        const statusAfter = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        return {
            ok: true,
            message: 'Đã xóa trắng EEPROM, khóa AES-128 & cặp khóa RSA-1024 về xuất xưởng.',
            readerStatus: statusAfter,
        };
    }
    // ======================== NGHIỆP VỤ MẬT MÃ HỌC GIAI ĐOẠN 2 + LƯU KHÓA TRONG SQLITE ========================
    async inspectEepromCipher() {
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildReadCiphertext)());
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 400, { swHex: res.status.swHex });
        }
        return (0, apduBuilder_1.parseCiphertextDump)(res.data);
    }
    async getCardRsaPublicKey() {
        const modRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetPubKeyModulus)());
        if (!modRes.status.ok) {
            throw new SmartCardError(modRes.status.message, 400, { swHex: modRes.status.swHex });
        }
        const expRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGetPubKeyExponent)());
        if (!expRes.status.ok) {
            throw new SmartCardError(expRes.status.message, 400, { swHex: expRes.status.swHex });
        }
        const { jwkInfo } = (0, rsaVerifier_1.buildRsaPublicKeyFromCardComponents)(modRes.data, expRes.data);
        const peekRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildReadData)(true), { silentLog: true });
        const cardId = peekRes.status.ok ? (0, cardCodec_1.decodePublicPeek)(peekRes.data).cardId : '';
        const dbMember = cardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId } })
            : null;
        const modRawHex = modRes.data.toString('hex').toUpperCase();
        const expRawHex = expRes.data.toString('hex').toUpperCase();
        return {
            cardId,
            modulusBytes: modRes.data,
            exponentBytes: expRes.data,
            modulusHex: (0, apduBuilder_1.toSpacedHex)(modRes.data),
            exponentHex: (0, apduBuilder_1.toSpacedHex)(expRes.data),
            modulusRawHex: modRawHex,
            exponentRawHex: expRawHex,
            jwk: jwkInfo,
            isRegisteredInBackend: Boolean(dbMember?.publicKeyMod && dbMember.publicKeyMod === modRawHex),
        };
    }
    /**
     * Lưu khóa công khai RSA-1024 của thẻ đang cắm vào bảng CardMember trong SQLite
     */
    async registerCurrentCardPublicKey(explicitCardId) {
        const pk = await this.getCardRsaPublicKey();
        const cardId = explicitCardId || pk.cardId;
        if (cardId) {
            await prisma_1.prisma.cardMember.updateMany({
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
    async regenerateCardRsaKeyPair(adminKey) {
        const cleanAdmin = (adminKey || '').trim();
        if (cleanAdmin.length !== 8) {
            throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
        }
        const genRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildGenRsaKeyPair)(cleanAdmin));
        if (!genRes.status.ok) {
            throw new SmartCardError(genRes.status.message, 403, { swHex: genRes.status.swHex });
        }
        return this.registerCurrentCardPublicKey();
    }
    async verifyCardAuthenticityRsa(options) {
        const t0 = performance.now();
        const pk = await this.getCardRsaPublicKey();
        const challenge = (0, rsaVerifier_1.generateChallenge)(16);
        const loadRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildSignChallengeLoad)(challenge));
        if (!loadRes.status.ok) {
            throw new SmartCardError(loadRes.status.message, 400, { swHex: loadRes.status.swHex });
        }
        const sigRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_1.buildSignChallengeRead)());
        if (!sigRes.status.ok) {
            throw new SmartCardError(sigRes.status.message, 400, { swHex: sigRes.status.swHex });
        }
        const signatureBuf = Buffer.from(sigRes.data);
        const tampered = Boolean(options?.simulateTamper);
        if (tampered && signatureBuf.length > 0) {
            signatureBuf[0] ^= 0xff;
        }
        const { valid: signatureValid, jwkInfo } = (0, rsaVerifier_1.verifyCardChallengeSignature)(challenge, signatureBuf, pk.modulusBytes, pk.exponentBytes);
        const cardId = pk.cardId || 'UNASSIGNED';
        const dbMember = cardId !== 'UNASSIGNED'
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId } })
            : null;
        let registryStatus = 'UNREGISTERED';
        if (dbMember?.publicKeyMod) {
            registryStatus = dbMember.publicKeyMod === pk.modulusRawHex ? 'MATCHED' : 'MISMATCHED';
        }
        const authentic = signatureValid && registryStatus !== 'MISMATCHED';
        const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
        let verdictMessage = '';
        if (!signatureValid) {
            verdictMessage = tampered
                ? 'PHÁT HIỆN GIẢ MẠO (TAMPER DETECTED): Chữ ký RSA-1024 bị biến đổi, không khớp với Public Key JWK!'
                : 'CẢNH BÁO THẺ GIẢ: Chữ ký số RSA-1024 không hợp lệ!';
        }
        else if (registryStatus === 'MISMATCHED') {
            verdictMessage =
                'CẢNH BÁO CLONE THẺ: Chữ ký toán học đúng nhưng Public Key KHÔNG khớp với thẻ gốc trong CSDL SQLite!';
        }
        else if (registryStatus === 'MATCHED') {
            verdictMessage =
                'XÁC THỰC THÀNH CÔNG: Thẻ thật chính hãng ParkSmart (Chữ ký RSA-1024 & CSDL SQLite khớp 100%)!';
        }
        else {
            verdictMessage =
                'Chữ ký RSA-1024 hợp lệ trên thẻ (Chưa lưu khóa trong CSDL — Admin có thể bấm Đăng ký khóa).';
        }
        return {
            cardId,
            algorithm: 'RSA-1024 / SHA-1 PKCS#1 v1.5 (ALG_RSA_SHA_PKCS1)',
            challengeHex: (0, apduBuilder_1.toSpacedHex)(challenge),
            signatureHex: (0, apduBuilder_1.toSpacedHex)(signatureBuf),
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
exports.CardService = CardService;
exports.cardService = new CardService();
