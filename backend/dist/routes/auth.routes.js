"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../db/prisma");
const seed_1 = require("../db/seed");
const auth_middleware_1 = require("../middleware/auth.middleware");
const card_service_1 = require("../services/card.service");
const pcscBridge_1 = require("../smartcard/pcscBridge");
const router = (0, express_1.Router)();
/**
 * 1. Đăng nhập cổng Quản trị viên (ADMIN) xác thực từ bảng AdminAccount trong SQLite
 */
router.post('/admin-login', async (req, res, next) => {
    try {
        const username = String(req.body?.username || '').trim();
        const password = String(req.body?.password || '');
        const adminRecord = await prisma_1.prisma.adminAccount.findUnique({
            where: { username },
        });
        const validDb = adminRecord && (0, seed_1.verifyAdminPassword)(password, adminRecord.passwordHash);
        if (!validDb) {
            res.status(401).json({
                ok: false,
                message: 'Sai tên đăng nhập hoặc mật khẩu Quản trị viên!',
            });
            return;
        }
        const { token, session } = (0, auth_middleware_1.signSessionToken)({
            role: 'ADMIN',
            subject: adminRecord.username,
            displayName: adminRecord.displayName,
        });
        res.json({
            ok: true,
            message: 'Đăng nhập Cổng Quản Trị Viên (ADMIN) thành công!',
            token,
            session,
        });
    }
    catch (err) {
        next(err);
    }
});
/**
 * 2. Đăng nhập Kiosk Du Khách (USER) bằng Thẻ + Mã PIN + Xác thực RSA-1024 với khóa lưu trong SQLite
 */
router.post('/user-card-login', async (req, res, next) => {
    try {
        const pin = req.body?.pin;
        const snap = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        if (!snap.cardPresent) {
            throw new card_service_1.SmartCardError(snap.lastError || 'Chưa phát hiện thẻ trên đầu đọc. Vui lòng đặt thẻ lên đầu đọc trước!', 400);
        }
        if (!snap.cardStatus?.pinInitialized || !snap.cardStatus?.dataInitialized) {
            throw new card_service_1.SmartCardError('Thẻ này là thẻ trắng chưa phát hành dữ liệu. Vui lòng liên hệ Quầy Admin để phát hành thẻ!', 400);
        }
        const rsaAuthReport = await card_service_1.cardService.assertCardAuthenticRsa("LOGIN");
        const verifyResult = await card_service_1.cardService.verifyPin(pin);
        const profile = verifyResult.cardData?.profile;
        const cardId = rsaAuthReport.cardId;
        if (cardId !== snap.publicPeek?.cardId || (profile && cardId !== profile.cardId)) {
            await card_service_1.cardService.logoutPinSession();
            throw new card_service_1.SmartCardError('Thẻ đã thay đổi khi đăng nhập.', 403);
        }
        const fullName = profile?.fullName || 'Du Khách ParkSmart';
        const { token, session } = (0, auth_middleware_1.signSessionToken)({
            role: 'USER',
            subject: cardId,
            mustChangePin: !!verifyResult.cardStatus?.mustChangePin,
            displayName: fullName,
            cardId,
        });
        res.json({
            ok: true,
            message: session.mustChangePin ? 'Đổi PIN để mở hồ sơ.' : 'Đã xác thực thẻ và PIN.',
            token,
            session,
            cardStatus: verifyResult.cardStatus,
            cardData: verifyResult.cardData,
            rsaAuth: rsaAuthReport,
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/me', auth_middleware_1.requireAuth, (req, res) => {
    res.json({
        ok: true,
        session: req.auth,
    });
});
router.post('/logout', async (_req, res) => {
    try {
        await card_service_1.cardService.logoutPinSession();
    }
    catch {
        // Ignore if card already removed
    }
    res.json({
        ok: true,
        message: 'Đã đăng xuất và khóa phiên bảo mật PIN trên thẻ.',
    });
});
exports.default = router;
