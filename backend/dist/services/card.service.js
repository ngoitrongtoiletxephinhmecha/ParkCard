"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cardService = exports.CardService = exports.SmartCardError = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const validation_1 = require("../utils/validation");
const apduBuilder_1 = require("../smartcard/apduBuilder");
const prisma_1 = require("../db/prisma");
const apduBuilder_2 = require("../smartcard/apduBuilder");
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
            where: { slotId: { not: null }, status: { gt: 0 }, cardId: { not: '' } },
            orderBy: { slotId: 'asc' },
        });
        const chips = new Map((await prisma_1.prisma.mockChip.findMany()).map((chip) => [chip.cardId, chip.sealed]));
        const hydratedKeys = pcscBridge_1.pcscBridge.hydrateDeckFromDbMembers(members.map((m) => ({
            ...m,
            sealed: chips.get(m.cardId),
            legacyPin: chips.get('legacy:' + m.id),
        })));
        // Enrol simulated slots exactly once. Never trust keys obtained during insertion.
        for (const hk of hydratedKeys) {
            const { jwkInfo } = (0, rsaVerifier_1.buildRsaPublicKeyFromCardComponents)(Buffer.from(hk.modulusHex, 'hex'), Buffer.from(hk.exponentHex, 'hex'));
            await prisma_1.prisma.$transaction(async (tx) => {
                await pcscBridge_1.pcscBridge.saveChip(hk.cardId, tx, pcscBridge_1.pcscBridge.simulatorFor(hk.slotId));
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
    async checkIdentity(identityNumber, cardId) {
        const duplicate = await prisma_1.prisma.cardMember.findFirst({
            where: { identityNumber, status: { not: 0 }, cardId: { not: cardId } },
            select: { id: true },
        });
        if (duplicate)
            throw new SmartCardError('Số căn cước công dân đã được đăng ký cho một thẻ khác.', 409);
    }
    async generateNextCardIdFromDb() {
        const prefix = 'PK-' + (0, validation_1.today)().replaceAll('-', '') + '-';
        const last = await prisma_1.prisma.cardMember.findFirst({
            where: { cardId: { startsWith: prefix } },
            orderBy: { cardId: 'desc' },
        });
        const seq = Number(last?.cardId.slice(-4) || 0) + 1;
        (0, validation_1.check)(seq <= 9999, 'Đã hết số thứ tự phát hành hôm nay.');
        return prefix + String(seq).padStart(4, '0');
    }
    async run(cmd) {
        const { data, status } = await pcscBridge_1.pcscBridge.execute(cmd);
        if (!status.ok)
            throw new SmartCardError(status.message, 403, status);
        return data;
    }
    async asAdmin(action) {
        await this.run((0, apduBuilder_1.buildVerifyAdmin)((0, validation_1.validateSecret)(process.env.ADMIN_MASTER_KEY || '99999999', true)));
        try {
            return await action();
        }
        finally {
            await this.run((0, apduBuilder_2.buildLogoutPin)(true));
        }
    }
    async activeId() {
        const id = (0, cardCodec_1.decodePublicPeek)(await this.run((0, apduBuilder_2.buildReadData)(true))).cardId;
        if (!id)
            throw new SmartCardError('Chưa có thẻ đã phát hành.', 409);
        return id;
    }
    hash(bytes) {
        return node_crypto_1.default.createHash('sha256').update(bytes).digest('hex');
    }
    async writeAvatar(bytes) {
        const len = Buffer.alloc(2);
        len.writeUInt16BE(bytes.length);
        await this.run((0, apduBuilder_1.buildWriteAvatar)(0, 0, len));
        const padded = Buffer.alloc(Math.ceil(bytes.length / 16) * 16);
        bytes.copy(padded);
        for (let i = 0; i < padded.length; i += 192) {
            await this.run((0, apduBuilder_1.buildWriteAvatar)(1, i / 192, padded.subarray(i, i + 192)));
        }
        await this.run((0, apduBuilder_1.buildWriteAvatar)(2));
    }
    async avatarInfo() {
        const info = await this.run((0, apduBuilder_1.buildReadAvatar)(0));
        (0, validation_1.check)(info.length === 8, 'Sai định dạng thông tin ảnh.');
        const length = info.readUInt16BE(), padded = info.readUInt16BE(2), chunks = info.readUInt16BE(6);
        (0, validation_1.check)(length <= 6144 && padded === Math.ceil(length / 16) * 16 && chunks === Math.ceil(length / 192), 'Sai độ dài ảnh.');
        return { length, padded, chunks };
    }
    async readAvatar(admin = false) {
        const read = async () => {
            const cardId = await this.activeId();
            const { length, padded, chunks } = await this.avatarInfo();
            const parts = [];
            for (let i = 0; i < chunks; i++)
                parts.push(await this.run((0, apduBuilder_1.buildReadAvatar)(1, i, Math.min(192, padded - i * 192))));
            const data = Buffer.concat(parts).subarray(0, length);
            const member = await prisma_1.prisma.cardMember.findUnique({ where: { cardId } });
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
    async updateAvatar(value) {
        const bytes = (0, validation_1.avatarBytes)(value);
        const { cardId } = await this.assertCardAuthenticRsa('AVATAR');
        return this.asAdmin(async () => {
            const old = await this.readAvatar();
            try {
                await this.writeAvatar(bytes);
                await prisma_1.prisma.$transaction(async (tx) => {
                    await pcscBridge_1.pcscBridge.saveChip(cardId, tx);
                    await tx.cardMember.update({ where: { cardId }, data: { avatarHash: this.hash(bytes) } });
                });
            }
            catch (error) {
                if (old.avatar)
                    await this.writeAvatar((0, validation_1.avatarBytes)(old.avatar));
                throw error;
            }
            return this.readAvatar();
        });
    }
    async inspectAvatar() {
        await this.assertCardAuthenticRsa('AVATAR');
        return this.asAdmin(async () => {
            const info = await this.avatarInfo();
            const raw = info.length
                ? await this.run((0, apduBuilder_1.buildReadAvatar)(2, 0, 16 + Math.min(192, info.padded)))
                : Buffer.alloc(0);
            return {
                ...info,
                avatarIv: (0, apduBuilder_2.toSpacedHex)(raw.subarray(0, 16)),
                ciphertextHex: (0, apduBuilder_2.toSpacedHex)(raw.subarray(16)),
            };
        });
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
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildSelectApplet)(apduBuilder_2.APPLET_AID_HEX), {
            skipAutoSelect: true,
        });
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 400, { swHex: res.status.swHex });
        }
        return this.getCardStatusDetailed();
    }
    async getCardStatusDetailed() {
        const statusRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildGetStatus)());
        if (!statusRes.status.ok) {
            throw new SmartCardError(statusRes.status.message, 400, { swHex: statusRes.status.swHex });
        }
        const cardStatus = (0, apduBuilder_2.parseCardStatusBytes)(statusRes.data);
        const snapshot = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        return {
            ...snapshot,
            cardStatus,
        };
    }
    /**
     * Phát hành thẻ mới nguyên tử lên cả Thẻ thông minh (AES-128 + RSA-1024) và CSDL SQLite
     */
    async issueCard(payload) {
        const statusSnap = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        if (!statusSnap.cardPresent) {
            throw new SmartCardError(statusSnap.lastError || 'Không phát hiện thẻ trong đầu đọc để phát hành.', 400);
        }
        const pin = '123456';
        (0, validation_1.check)(!payload.pin || payload.pin === pin, 'PIN phát hành phải là 123456.');
        const adminKey = (0, validation_1.validateSecret)(payload.adminKey || process.env.ADMIN_MASTER_KEY || '99999999', true);
        if (statusSnap.cardStatus?.pinInitialized) {
            throw new SmartCardError('Hãy chọn phôi trắng. Cần xóa thẻ cũ trước khi phát hành lại.', 409);
        }
        const cardId = await this.generateNextCardIdFromDb();
        (0, validation_1.check)(!payload.cardId || payload.cardId === cardId, 'Mã dự kiến đã thay đổi. Vui lòng tải lại.');
        const tier = payload.tier ?? 1;
        const initialBalance = (0, validation_1.validateAmount)(payload.initialBalance ?? 0, true);
        const bonusPoints = Math.floor(initialBalance / 10000);
        const avatar = payload.avatar ? (0, validation_1.avatarBytes)(payload.avatar) : null;
        (0, validation_1.check)(typeof payload.fullName === 'string', 'Thiếu họ tên.');
        const customerProfile = {
            cardId,
            fullName: (0, cardValidator_1.normalizeFullName)(payload.fullName),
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
        (0, validation_1.validateProfile)(customerProfile);
        await this.checkIdentity(customerProfile.identityNumber, cardId);
        const raw128 = (0, cardCodec_1.encodeCustomerData)(customerProfile);
        const crcHex = (0, cardCodec_1.computeCrc16)(raw128, 0, 126).toString(16).toUpperCase().padStart(4, '0');
        await this.run((0, apduBuilder_2.buildSetupPin)(pin, adminKey));
        const activeSlotId = pcscBridge_1.pcscBridge.getMode() === 'mock' ? statusSnap.activeSlotId : null;
        let fp;
        try {
            await this.run((0, apduBuilder_2.buildWriteData)(raw128));
            if (avatar)
                await this.writeAvatar(avatar);
            const pk = await this.getCardRsaPublicKey();
            const modHex = pk.modulusRawHex, expHex = pk.exponentRawHex;
            fp = pk.jwk.fingerprintSha256;
            await prisma_1.prisma.$transaction(async (tx) => {
                if (activeSlotId) {
                    // Giải phóng slotId cũ nếu phôi thẻ đó vừa được cấp đè sang mã thẻ mới
                    await tx.cardMember.updateMany({
                        where: { slotId: activeSlotId, cardId: { not: cardId } },
                        data: { slotId: null },
                    });
                }
                if (activeSlotId)
                    await pcscBridge_1.pcscBridge.saveChip(cardId, tx);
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
        }
        catch (dbErr) {
            // Rollback bù trừ: Xóa trắng lại thẻ nếu ghi CSDL thất bại!
            await this.run((0, apduBuilder_2.buildClearCard)(adminKey));
            throw new SmartCardError(`Lỗi ghi CSDL khi phát hành thẻ (${dbErr?.message}) -> Đã tự động xóa hoàn trả phôi thẻ về trạng thái trắng!`, 500, { rolledBack: true });
        }
        await this.run((0, apduBuilder_2.buildLogoutPin)());
        const dbMember = await prisma_1.prisma.cardMember.findUnique({ where: { cardId } });
        const decoded = (0, cardCodec_1.decodeCustomerData)(raw128);
        return {
            profile: decoded,
            rawHex: (0, apduBuilder_2.toSpacedHex)(raw128),
            segments: (0, cardCodec_1.inspectMemorySegments)(raw128),
            design: this.mapDesignFromMember(cardId, customerProfile.themeId, dbMember),
            rsaKeyInfo: fp ? { cardId, fingerprintSha256: fp } : null,
        };
    }
    async verifyPin(pin) {
        const cleanPin = (0, validation_1.validateSecret)(pin);
        if (!/^\d{4,8}$/.test(cleanPin)) {
            throw new SmartCardError('Mã PIN phải gồm từ 4 đến 8 chữ số.', 400);
        }
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildVerifyPin)(cleanPin));
        const statusAfter = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildGetStatus)(), { silentLog: true });
        const cardStatus = statusAfter.status.ok ? (0, apduBuilder_2.parseCardStatusBytes)(statusAfter.data) : null;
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
    async changePin(oldPin, newPin) {
        const cleanOld = (0, validation_1.validateSecret)(oldPin);
        const cleanNew = (0, validation_1.validateSecret)(newPin);
        if (!/^\d{4,8}$/.test(cleanOld) || !/^\d{4,8}$/.test(cleanNew)) {
            throw new SmartCardError('Mã PIN cũ và mã PIN mới đều phải gồm 4 đến 8 chữ số (0-9).', 400);
        }
        await this.assertCardAuthenticRsa('PIN_CHANGE');
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildChangePin)(cleanOld, cleanNew));
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 400, {
                swHex: res.status.swHex,
                triesRemaining: res.status.triesRemaining,
                isLocked: res.status.isLocked,
            });
        }
        const statusAfter = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildGetStatus)(), { silentLog: true });
        await prisma_1.prisma.cardMember.update({
            where: { cardId: await this.activeId() },
            data: { keyWrapVersion: { increment: 1 }, mustChangePin: false },
        });
        return {
            ok: true,
            swHex: res.status.swHex,
            message: 'Đổi PIN & bọc lại khóa AES-128 Master Key (Key-Wrap) thành công! Bản mã 128-byte trên EEPROM giữ nguyên 100%.',
            cardStatus: statusAfter.status.ok ? (0, apduBuilder_2.parseCardStatusBytes)(statusAfter.data) : null,
        };
    }
    async unblockPinByAdmin(adminKey, newPin) {
        const cleanAdmin = (0, validation_1.validateSecret)(adminKey, true);
        if (cleanAdmin.length !== 8) {
            throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
        }
        const cleanNewPin = newPin ? (0, validation_1.validateSecret)(newPin) : undefined;
        if (cleanNewPin && !/^\d{4,8}$/.test(cleanNewPin)) {
            throw new SmartCardError('Mã PIN đặt lại phải gồm từ 4 đến 8 chữ số (0-9).', 400);
        }
        await this.assertCardAuthenticRsa('UNBLOCK');
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildUnblockPin)(cleanAdmin, cleanNewPin));
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 403, {
                swHex: res.status.swHex,
            });
        }
        const statusAfter = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildGetStatus)(), { silentLog: true });
        if (cleanNewPin) {
            await prisma_1.prisma.cardMember.update({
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
            cardStatus: statusAfter.status.ok ? (0, apduBuilder_2.parseCardStatusBytes)(statusAfter.data) : null,
        };
    }
    async logoutPinSession() {
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildLogoutPin)());
        const statusAfter = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildGetStatus)(), { silentLog: true });
        return {
            ok: res.status.ok,
            message: 'Đã khóa phiên PIN & xóa khóa AES-128 DEK khỏi RAM thẻ.',
            cardStatus: statusAfter.status.ok ? (0, apduBuilder_2.parseCardStatusBytes)(statusAfter.data) : null,
        };
    }
    /**
     * Đọc 128-byte giải mã từ thẻ kết hợp cấu hình thiết kế lưu trong SQLite
     */
    async readCardData(pinIfNeeded) {
        if (pinIfNeeded) {
            const verifyRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildVerifyPin)((0, validation_1.validateSecret)(pinIfNeeded)));
            if (!verifyRes.status.ok) {
                throw new SmartCardError(verifyRes.status.message, 401, {
                    swHex: verifyRes.status.swHex,
                    triesRemaining: verifyRes.status.triesRemaining,
                    isLocked: verifyRes.status.isLocked,
                });
            }
        }
        const readRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildReadData)(false));
        if (!readRes.status.ok) {
            throw new SmartCardError(readRes.status.message, 401, {
                swHex: readRes.status.swHex,
                isLocked: readRes.status.isLocked,
            });
        }
        const profile = (0, cardCodec_1.decodeCustomerData)(readRes.data);
        if (!profile.crcValid)
            throw new SmartCardError('Sai CRC của hồ sơ thẻ.', 409);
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
                    inSync: dbMember.tier === profile.tier &&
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
    async executeAtomicCardDbMutation(mutator, options) {
        // Bước 0: Đọc ảnh chụp 128-byte gốc trước khi biến đổi để sẵn sàng Rollback nếu cần!
        const current = await this.readCardData(options.pinIfNeeded);
        const rawBefore = current.rawBuffer;
        const prevProfile = current.profile;
        const dbExisting = prevProfile.cardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId: prevProfile.cardId } })
            : null;
        if (!current.dbSync.inSync || !prevProfile.crcValid)
            throw new SmartCardError('Thẻ lệch dữ liệu SQLite hoặc sai CRC. Cần đối soát.', 409);
        if (prevProfile.status === 2 && options.txType !== 'PROFILE_EDIT') {
            throw new SmartCardError('Thẻ đang tạm ngưng.', 403);
        }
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
        if (typeof computedChanges.fullName === 'string')
            merged.fullName = (0, cardValidator_1.normalizeFullName)(merged.fullName);
        (0, validation_1.validateProfile)(merged);
        if (merged.identityNumber !== prevProfile.identityNumber)
            await this.checkIdentity(merged.identityNumber, merged.cardId);
        await this.assertCardAuthenticRsa(options.txType, {
            cardId: prevProfile.cardId,
            txCounter: prevProfile.txCounter,
            delta: merged.balance - prevProfile.balance,
            points: merged.points - prevProfile.points,
            ref: options.orderCode || options.giftId || options.gameId,
        });
        const rawAfter = (0, cardCodec_1.encodeCustomerData)(merged);
        const crcHex = (0, cardCodec_1.computeCrc16)(rawAfter, 0, 126).toString(16).toUpperCase().padStart(4, '0');
        // PHA 1: Ghi khối 128-byte mới xuống EEPROM Thẻ thông minh (mã hóa AES-128-CBC)
        const commit = async () => {
            const writeRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildWriteData)(rawAfter, options.personal));
            if (!writeRes.status.ok) {
                throw new SmartCardError(writeRes.status.message, 400, {
                    swHex: writeRes.status.swHex,
                });
            }
            // PHA 2: Commit ACID Transaction vào CSDL SQLite
            try {
                await prisma_1.prisma.$transaction(async (tx) => {
                    if (options.simulateDbFailure) {
                        throw new Error('MÔ PHỎNG SỰ CỐ CSDL (SIMULATED_DB_CRASH): Mất kết nối SQLite đột ngột ngay ở Pha 2 sau khi đã ghi thẻ!');
                    }
                    if (pcscBridge_1.pcscBridge.getMode() === 'mock')
                        await pcscBridge_1.pcscBridge.saveChip(merged.cardId, tx);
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
            }
            catch (dbErr) {
                // ======================== BÙ TRỪ HOÀN TRẢ NGUYÊN TỬ (COMPENSATING ROLLBACK) ========================
                // Ghi trả lại đúng 128-byte rawBefore xuống EEPROM Thẻ để Thẻ và CSDL không bao giờ bị lệch tiền!
                const rollbackWrite = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildWriteData)(rawBefore, options.personal));
                if (!rollbackWrite.status.ok)
                    throw new SmartCardError('Không hoàn tác được thẻ. Cần đối soát trước khi thử lại.', 500, {
                        rolledBack: false,
                    });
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
        };
        if (options.personal)
            await commit();
        else
            await this.asAdmin(commit);
        const updatedDbMember = await prisma_1.prisma.cardMember.findUnique({
            where: { cardId: merged.cardId },
        });
        return {
            profile: (0, cardCodec_1.decodeCustomerData)(rawAfter),
            rawHex: (0, apduBuilder_2.toSpacedHex)(rawAfter),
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
    async updateCardProfile(updates, pinIfNeeded, personal = false) {
        return this.executeAtomicCardDbMutation(() => updates, {
            personal,
            pinIfNeeded,
            txType: 'PROFILE_EDIT',
            txReason: 'Cập nhật hồ sơ khách hàng đồng bộ Thẻ <-> SQLite',
        });
    }
    async topUpBalance(amount, pinIfNeeded, simulateDbFailure = false, order) {
        const addAmount = (0, validation_1.validateAmount)(amount);
        const packages = await prisma_1.prisma.ticketPackage.findMany();
        let bonusPoints = 0;
        const updated = await this.executeAtomicCardDbMutation((curr) => {
            if (order && order.cardId !== curr.cardId)
                throw new SmartCardError('Đơn thuộc thẻ khác.', 403);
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
            orderCode: order?.orderCode,
            extraDbOps: order?.complete,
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
                    showAvatar: design.showAvatar,
                    avatarDataUrl: design.avatarDataUrl,
                    avatarLayoutJson: design.imageLayout ? JSON.stringify(design.imageLayout) : undefined,
                },
            });
            return this.mapDesignFromMember(cardId, updated.themeId, updated);
        }
        return this.mapDesignFromMember(cardId, design.themeId || 1, null);
    }
    async factoryReset(adminKey) {
        const cleanAdmin = (0, validation_1.validateSecret)(adminKey, true);
        if (cleanAdmin.length !== 8) {
            throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
        }
        const peek = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildReadData)(true), { silentLog: true });
        const oldCardId = peek.status.ok ? (0, cardCodec_1.decodePublicPeek)(peek.data).cardId : '';
        if (oldCardId)
            await this.assertCardAuthenticRsa('RESET');
        const res = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildClearCard)(cleanAdmin));
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 403, { swHex: res.status.swHex });
        }
        if (oldCardId) {
            await prisma_1.prisma.$transaction(async (tx) => {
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
        const statusAfter = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        return {
            ok: true,
            message: 'Đã xóa trắng EEPROM, khóa AES-128 & cặp khóa RSA-1024 về xuất xưởng.',
            readerStatus: statusAfter,
        };
    }
    // ======================== NGHIỆP VỤ MẬT MÃ HỌC GIAI ĐOẠN 2 + LƯU KHÓA TRONG SQLITE ========================
    async inspectEepromCipher() {
        await this.assertCardAuthenticRsa('INSPECT');
        const res = await this.asAdmin(() => pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildReadCiphertext)()));
        if (!res.status.ok) {
            throw new SmartCardError(res.status.message, 400, { swHex: res.status.swHex });
        }
        return (0, apduBuilder_2.parseCiphertextDump)(res.data);
    }
    async getCardRsaPublicKey() {
        const modRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildGetPubKeyModulus)());
        if (!modRes.status.ok) {
            throw new SmartCardError(modRes.status.message, 400, { swHex: modRes.status.swHex });
        }
        const expRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildGetPubKeyExponent)());
        if (!expRes.status.ok) {
            throw new SmartCardError(expRes.status.message, 400, { swHex: expRes.status.swHex });
        }
        const { jwkInfo } = (0, rsaVerifier_1.buildRsaPublicKeyFromCardComponents)(modRes.data, expRes.data);
        const peekRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildReadData)(true), { silentLog: true });
        const cardId = peekRes.status.ok ? (0, cardCodec_1.decodePublicPeek)(peekRes.data).cardId : '';
        const dbMember = cardId ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId } }) : null;
        const modRawHex = modRes.data.toString('hex').toUpperCase();
        const expRawHex = expRes.data.toString('hex').toUpperCase();
        return {
            cardId,
            modulusBytes: modRes.data,
            exponentBytes: expRes.data,
            modulusHex: (0, apduBuilder_2.toSpacedHex)(modRes.data),
            exponentHex: (0, apduBuilder_2.toSpacedHex)(expRes.data),
            modulusRawHex: modRawHex,
            exponentRawHex: expRawHex,
            jwk: jwkInfo,
            isRegisteredInBackend: Boolean(dbMember?.publicKeyMod && dbMember.publicKeyMod === modRawHex),
        };
    }
    /**
     * Lưu khóa công khai RSA-1024 của thẻ đang cắm vào bảng CardMember trong SQLite
     */
    async registerCurrentCardPublicKey(explicitCardId, rotated = false) {
        const pk = await this.getCardRsaPublicKey();
        const cardId = explicitCardId || pk.cardId;
        if (!cardId || cardId !== pk.cardId)
            throw new SmartCardError('Sai mã thẻ.', 403);
        if (!rotated && !pk.isRegisteredInBackend)
            throw new SmartCardError('Chỉ đăng ký khóa khi phát hành hoặc đổi khóa đã xác thực.', 403);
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
        const cleanAdmin = (0, validation_1.validateSecret)(adminKey, true);
        if (cleanAdmin.length !== 8) {
            throw new SmartCardError('Khóa Admin Master PUK phải đúng 8 ký tự.', 400);
        }
        await this.assertCardAuthenticRsa('ROTATE');
        const genRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildGenRsaKeyPair)(cleanAdmin));
        if (!genRes.status.ok) {
            throw new SmartCardError(genRes.status.message, 403, { swHex: genRes.status.swHex });
        }
        await this.run((0, apduBuilder_2.buildLogoutPin)(true));
        return this.registerCurrentCardPublicKey(undefined, true);
    }
    async assertCardAuthenticRsa(checkpoint, context) {
        const cardId = await this.activeId();
        try {
            const report = await this.verifyCardAuthenticityRsa({ checkpoint, context });
            if (!report.authentic ||
                report.cardId !== cardId ||
                (context?.cardId && context.cardId !== cardId)) {
                throw new SmartCardError('Xác thực RSA thất bại.', 403);
            }
            pcscBridge_1.pcscBridge.recordCheck(cardId, checkpoint, true);
            return report;
        }
        catch {
            pcscBridge_1.pcscBridge.recordCheck(cardId, checkpoint, false);
            throw new SmartCardError('Từ chối thẻ. Chữ ký RSA hoặc khóa đã đăng ký không khớp.', 403);
        }
    }
    async verifyCardAuthenticityRsa(options) {
        const t0 = performance.now();
        const pk = await this.getCardRsaPublicKey();
        const dbMember = await prisma_1.prisma.cardMember.findUnique({ where: { cardId: pk.cardId } });
        if (!dbMember?.publicKeyMod || !dbMember.publicKeyExp || !dbMember.status)
            throw new SmartCardError('Thẻ chưa đăng ký khóa RSA.', 403);
        const nonce = (0, rsaVerifier_1.generateChallenge)(16);
        const challenge = options?.context
            ? node_crypto_1.default
                .createHash('sha256')
                .update(nonce)
                .update(JSON.stringify([pk.cardId, options.checkpoint, options.context]))
                .digest()
            : nonce;
        const loadRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildSignChallengeLoad)(challenge));
        if (!loadRes.status.ok) {
            throw new SmartCardError(loadRes.status.message, 400, { swHex: loadRes.status.swHex });
        }
        const sigRes = await pcscBridge_1.pcscBridge.execute((0, apduBuilder_2.buildSignChallengeRead)());
        if (!sigRes.status.ok) {
            throw new SmartCardError(sigRes.status.message, 400, { swHex: sigRes.status.swHex });
        }
        const signatureBuf = Buffer.from(sigRes.data);
        const tampered = Boolean(options?.simulateTamper);
        if (tampered && signatureBuf.length > 0) {
            signatureBuf[0] ^= 0xff;
        }
        const { valid: signatureValid, jwkInfo } = (0, rsaVerifier_1.verifyCardChallengeSignature)(challenge, signatureBuf, Buffer.from(dbMember.publicKeyMod, 'hex'), Buffer.from(dbMember.publicKeyExp, 'hex'));
        const cardId = pk.cardId;
        const registryStatus = dbMember.publicKeyMod === pk.modulusRawHex && dbMember.publicKeyExp === pk.exponentRawHex
            ? 'MATCHED'
            : 'MISMATCHED';
        const authentic = signatureValid && registryStatus === 'MATCHED';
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
            challengeHex: (0, apduBuilder_2.toSpacedHex)(challenge),
            signatureHex: (0, apduBuilder_2.toSpacedHex)(signatureBuf),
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
