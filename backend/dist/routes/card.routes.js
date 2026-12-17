"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../db/prisma");
const auth_middleware_1 = require("../middleware/auth.middleware");
const pcscBridge_1 = require("../smartcard/pcscBridge");
const card_service_1 = require("../services/card.service");
const router = (0, express_1.Router)();
function deckFor(req) {
    const deck = pcscBridge_1.pcscBridge.getDeckOverview();
    const session = (0, auth_middleware_1.verifySessionToken)(req.headers.authorization?.replace(/^Bearer /, '') || '');
    if (session?.role !== 'ADMIN') {
        deck.slots = deck.slots.map((s) => ({ ...s, fullName: '', balance: 0, points: 0 }));
    }
    return deck;
}
let lastSeen = '';
// 1. Trạng thái đầu đọc PC/SC JAVACOS & thẻ đang cắm
router.get('/reader-status', async (req, res, next) => {
    try {
        const verbose = req.query.verbose === '1';
        let snapshot = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(!verbose);
        const id = snapshot.publicPeek?.cardId;
        const seen = id ? [snapshot.mode, snapshot.atr, id].join('/') : '';
        if (id && seen !== lastSeen) {
            try {
                await card_service_1.cardService.assertCardAuthenticRsa('CONNECT', { cardId: id });
                snapshot = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot();
            }
            catch (error) {
                snapshot = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot();
                snapshot.lastError = error.message;
            }
        }
        lastSeen = seen;
        res.json({ ok: true, data: snapshot });
    }
    catch (err) {
        next(err);
    }
});
// 2. Chuyển đổi chế độ kết nối thẻ pcsc <-> mock (Tự động khớp lại khóa RSA của thẻ đang cắm với CSDL)
router.post('/mode', async (req, res, next) => {
    try {
        const mode = req.body?.mode;
        if (mode !== 'pcsc' && mode !== 'mock') {
            res.status(400).json({ ok: false, message: 'Chế độ thẻ chỉ nhận "pcsc" hoặc "mock".' });
            return;
        }
        pcscBridge_1.pcscBridge.setMode(mode);
        const snapshot = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(false);
        if (snapshot.cardStatus?.dataInitialized)
            await card_service_1.cardService.assertCardAuthenticRsa('CONNECT');
        res.json({
            ok: true,
            message: mode === 'pcsc'
                ? 'Đã chuyển sang chế độ PC/SC thật (Kết nối JCIDE JAVACOS Virtual Reader).'
                : 'Đã chuyển sang chế độ Mock Simulator (Đồng bộ CSDL SQLite).',
            data: await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/connect', async (_req, res, next) => {
    try {
        const snapshot = await card_service_1.cardService.selectAppletExplicit();
        if (snapshot.cardStatus?.dataInitialized)
            await card_service_1.cardService.assertCardAuthenticRsa('CONNECT');
        const data = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot();
        res.json({
            ok: true,
            message: 'Kết nối và SELECT Applet 112233445501 thành công!',
            data,
        });
    }
    catch (err) {
        next(err);
    }
});
// ======================== KHAY NHIỀU THẺ ẢO BỀN VỮNG VỚI SQLITE ========================
router.get('/deck', (req, res) => {
    res.json({
        ok: true,
        data: deckFor(req),
    });
});
router.post('/deck/create-blank', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        if (pcscBridge_1.pcscBridge.getMode() !== 'mock')
            throw new card_service_1.SmartCardError('Chỉ có thể thêm phôi vào khay ảo trong chế độ mock.', 409);
        const autoInsert = req.body?.autoInsert !== false;
        const slot = await pcscBridge_1.pcscBridge.createBlankSlot(autoInsert);
        const readerStatus = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        res.status(201).json({
            ok: true,
            message: autoInsert
                ? `Đã lấy ${slot.label} mới tinh và đút vào đầu đọc sẵn sàng phát hành!`
                : `Đã thêm ${slot.label} vào Khay Thẻ Ảo.`,
            data: {
                slot,
                deck: deckFor(req),
                readerStatus,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/deck/insert/:slotId', async (req, res, next) => {
    try {
        if (pcscBridge_1.pcscBridge.getMode() !== 'mock')
            throw new card_service_1.SmartCardError('Khay ảo chỉ dùng trong chế độ mock.', 409);
        const { slot } = await pcscBridge_1.pcscBridge.insertSlot(req.params.slotId);
        if (!slot.isBlank)
            await card_service_1.cardService.assertCardAuthenticRsa('CONNECT', { cardId: slot.cardId });
        const readerStatus = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        res.json({
            ok: true,
            message: 'Đã chọn ' + slot.label + (slot.pinLocked ? ' (Thẻ đang bị khoá PIN · 0/3 lượt)' : ''),
            data: {
                slot: deckFor(req).slots.find((s) => s.slotId === slot.slotId),
                deck: deckFor(req),
                readerStatus,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/deck/eject', async (req, res, next) => {
    try {
        pcscBridge_1.pcscBridge.ejectActiveSlot();
        const readerStatus = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        res.json({
            ok: true,
            message: 'Đã rút thẻ ra khỏi đầu đọc (Khe đọc trống).',
            data: {
                deck: deckFor(req),
                readerStatus,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.delete('/deck/:slotId', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        const slotId = req.params.slotId;
        pcscBridge_1.pcscBridge.deleteSlot(slotId);
        await prisma_1.prisma.cardMember.updateMany({
            where: { slotId },
            data: { slotId: null },
        });
        const readerStatus = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        res.json({
            ok: true,
            message: `Đã gỡ phôi thẻ ${slotId} khỏi khay (Hồ sơ CSDL vẫn được lưu trữ).`,
            data: {
                deck: deckFor(req),
                readerStatus,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
// 3. PHÁT HÀNH THẺ MỚI (Đồng bộ nguyên tử Thẻ + SQLite)
router.post('/issue', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        const result = await card_service_1.cardService.issueCard(req.body);
        res.json({
            ok: true,
            message: `Phát hành thẻ ${result.profile.cardId} thành công lên EEPROM & CSDL SQLite!`,
            data: result,
        });
    }
    catch (err) {
        next(err);
    }
});
// 4. Danh sách toàn bộ Thẻ Thành Viên đã lưu trong SQLite (ADMIN)
router.get('/members', (0, auth_middleware_1.requireRole)('ADMIN'), async (_req, res, next) => {
    try {
        const members = await prisma_1.prisma.cardMember.findMany({
            omit: { pinHistoryJson: true },
            orderBy: { updatedAt: 'desc' },
        });
        res.json({ ok: true, data: members });
    }
    catch (err) {
        next(err);
    }
});
// 5. Kiểm tra đối chiếu đồng bộ Thẻ <-> SQLite
router.get('/sync-status', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        const status = await card_service_1.cardService.getSyncStatusWithDb();
        res.json({ ok: true, data: status });
    }
    catch (err) {
        next(err);
    }
});
// 6. QUẢN LÝ PIN
router.post('/pin/verify', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        const result = await card_service_1.cardService.verifyPin(req.body?.pin);
        res.json({ ok: true, ...result });
    }
    catch (err) {
        next(err);
    }
});
router.post('/pin/change', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        const result = await card_service_1.cardService.changePin(req.body?.oldPin, req.body?.newPin);
        const renewed = req.auth?.role === 'USER'
            ? (0, auth_middleware_1.signSessionToken)({
                ...req.auth,
                mustChangePin: false,
                displayName: (await card_service_1.cardService.readCardData()).profile.fullName,
            })
            : {};
        res.json({ ...result, ...renewed });
    }
    catch (err) {
        next(err);
    }
});
router.post('/pin/unblock', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        const result = await card_service_1.cardService.unblockPinByAdmin(req.body?.adminKey, req.body?.newPin);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
router.post('/pin/logout', auth_middleware_1.requireAuth, async (_req, res, next) => {
    try {
        const result = await card_service_1.cardService.logoutPinSession();
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
// 7. ĐỌC / GHI KHỐI 128-BYTE ĐỒNG BỘ NGUYÊN TỬ VỚI SQLITE
router.get('/data', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        const data = await card_service_1.cardService.readCardData();
        res.json({ ok: true, data });
    }
    catch (err) {
        next(err);
    }
});
router.put('/data', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        const { pin, ...rawUpdates } = req.body || {};
        const personal = req.auth?.role === 'USER';
        const allowed = ['phone', 'birthDate', 'identityNumber', 'gender', 'themeId', 'design'];
        if (!personal)
            allowed.push('fullName', 'tier', 'expiryDate', 'status');
        if (Object.keys(rawUpdates).some((k) => !allowed.includes(k))) {
            throw new card_service_1.SmartCardError('Không được sửa trường bảo vệ.', 403, { swHex: '6982' });
        }
        const data = await card_service_1.cardService.updateCardProfile(rawUpdates, pin, personal);
        res.json({
            ok: true,
            message: 'Đã ghi cập nhật nguyên tử lên cả EEPROM Thẻ và CSDL SQLite!',
            data,
        });
    }
    catch (err) {
        next(err);
    }
});
// 8. NẠP TIỀN VÍ THẺ NGUYÊN TỬ (hỗ trợ simulateDbFailure cho ADMIN để demo Rollback bù trừ!)
router.post('/topup', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        const simulateDbFailure = req.auth?.role === 'ADMIN' && Boolean(req.body?.simulateDbFailure);
        const result = await card_service_1.cardService.topUpBalance(req.body?.amount, req.body?.pin, simulateDbFailure);
        res.json({
            ok: true,
            message: `Nạp nguyên tử thành công +${result.topUpAmount.toLocaleString('vi-VN')} ₫ (Thưởng +${result.bonusPoints} điểm • Tx#${result.profile.txCounter})!`,
            data: result,
        });
    }
    catch (err) {
        next(err);
    }
});
// 9. Lưu cấu hình thiết kế mặt thẻ vào SQLite
router.put('/design/:cardId', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        const { cardId } = req.params;
        if (req.auth?.role === 'USER' && req.auth.cardId && req.auth.cardId !== cardId) {
            res.status(403).json({
                ok: false,
                message: 'Bạn chỉ được phép lưu thiết kế cho thẻ của chính mình.',
            });
            return;
        }
        const saved = await card_service_1.cardService.saveCardDesignToDb(cardId, req.body || {});
        res.json({
            ok: true,
            message: 'Đã lưu thiết kế mặt thẻ vào CSDL SQLite!',
            data: saved,
        });
    }
    catch (err) {
        next(err);
    }
});
// 10. XÓA TRẮNG THẺ VỀ XUẤT XƯỞNG
router.post('/factory-reset', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        const result = await card_service_1.cardService.factoryReset(req.body?.adminKey);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
});
// ======================== CRYPTO INSPECTOR (AES-128 & RSA-1024) ========================
router.get('/crypto/eeprom', (0, auth_middleware_1.requireRole)('ADMIN'), async (_req, res, next) => {
    try {
        const cipherDump = await card_service_1.cardService.inspectEepromCipher();
        res.json({ ok: true, data: cipherDump });
    }
    catch (err) {
        next(err);
    }
});
router.get('/crypto/public-key', auth_middleware_1.requireAuth, async (_req, res, next) => {
    try {
        const pk = await card_service_1.cardService.getCardRsaPublicKey();
        res.json({
            ok: true,
            data: {
                cardId: pk.cardId,
                modulusHex: pk.modulusHex,
                exponentHex: pk.exponentHex,
                jwk: pk.jwk,
                isRegisteredInBackend: pk.isRegisteredInBackend,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/crypto/challenge', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        const report = await card_service_1.cardService.verifyCardAuthenticityRsa({
            simulateTamper: Boolean(req.body?.simulateTamper),
        });
        res.json({
            ok: true,
            data: report,
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/crypto/register-key', (0, auth_middleware_1.requireRole)('ADMIN'), async (_req, res, next) => {
    try {
        const info = await card_service_1.cardService.registerCurrentCardPublicKey();
        res.json({
            ok: true,
            message: `Đã đăng ký khóa công khai RSA-1024 cho thẻ ${info.cardId} vào CSDL SQLite!`,
            data: info,
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/crypto/regen-rsa', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        const info = await card_service_1.cardService.regenerateCardRsaKeyPair(req.body?.adminKey);
        res.json({
            ok: true,
            message: `Đã sinh mới cặp khóa RSA-1024 trên chip thẻ (${info.fingerprintSha256})!`,
            data: info,
        });
    }
    catch (err) {
        next(err);
    }
});
// 11. RAW APDU & APDU LOGS
router.post('/apdu/raw', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        const rawHex = String(req.body?.hex || '');
        const result = await pcscBridge_1.pcscBridge.executeRawHex(rawHex, req.body?.label || 'CUSTOM_APDU');
        res.json({
            ok: true,
            data: {
                rxDataHex: result.dataHex,
                swHex: result.status.swHex,
                swCodeName: result.status.codeName,
                swMessage: result.status.message,
                commandOk: result.status.ok,
                logEntry: result.logEntry,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/apdu/logs', (0, auth_middleware_1.requireRole)('ADMIN'), (req, res) => {
    const limit = Number(req.query.limit || 100);
    res.json({ ok: true, data: pcscBridge_1.pcscBridge.getLogs(limit) });
});
router.delete('/apdu/logs', (0, auth_middleware_1.requireRole)('ADMIN'), (_req, res) => {
    pcscBridge_1.pcscBridge.clearLogs();
    res.json({ ok: true, message: 'Đã xóa lịch sử nhật ký APDU.' });
});
router.get('/next-id', (0, auth_middleware_1.requireRole)('ADMIN'), async (_req, res, next) => {
    try {
        res.json({ ok: true, data: await card_service_1.cardService.generateNextCardIdFromDb() });
    }
    catch (e) {
        next(e);
    }
});
router.get('/avatar', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        res.json({ ok: true, data: await card_service_1.cardService.readAvatar(req.auth?.role === 'ADMIN') });
    }
    catch (e) {
        next(e);
    }
});
router.put('/avatar', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        res.json({ ok: true, data: await card_service_1.cardService.updateAvatar(req.body.avatar) });
    }
    catch (e) {
        next(e);
    }
});
router.get('/crypto/avatar-eeprom', (0, auth_middleware_1.requireRole)('ADMIN'), async (_req, res, next) => {
    try {
        res.json({ ok: true, data: await card_service_1.cardService.inspectAvatar() });
    }
    catch (e) {
        next(e);
    }
});
router.get('/my-transactions', auth_middleware_1.requireAuth, async (_req, res, next) => {
    try {
        const cardId = await card_service_1.cardService.activeId();
        const data = await prisma_1.prisma.cardTransaction.findMany({
            where: { cardId },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        res.json({ ok: true, data });
    }
    catch (e) {
        next(e);
    }
});
exports.default = router;
