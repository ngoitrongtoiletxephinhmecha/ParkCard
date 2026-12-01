"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = __importDefault(require("node:crypto"));
const express_1 = require("express");
const prisma_1 = require("../db/prisma");
const seed_1 = require("../db/seed");
const auth_middleware_1 = require("../middleware/auth.middleware");
const card_service_1 = require("../services/card.service");
const pcscBridge_1 = require("../smartcard/pcscBridge");
const router = (0, express_1.Router)();
function safeStringEqual(a, b) {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length)
        return false;
    return node_crypto_1.default.timingSafeEqual(bufA, bufB);
}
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
        const inputHash = (0, seed_1.hashAdminPassword)(password);
        const validDb = adminRecord && safeStringEqual(inputHash, adminRecord.passwordHash);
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
        const pin = String(req.body?.pin || '').trim();
        const snap = await pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true);
        if (!snap.cardPresent) {
            throw new card_service_1.SmartCardError(snap.lastError || 'Chưa phát hiện thẻ trên đầu đọc. Vui lòng đặt thẻ lên đầu đọc trước!', 400);
        }
        if (!snap.cardStatus?.pinInitialized || !snap.cardStatus?.dataInitialized) {
            throw new card_service_1.SmartCardError('Thẻ này là thẻ trắng chưa phát hành dữ liệu. Vui lòng liên hệ Quầy Admin để phát hành thẻ!', 400);
        }
        const verifyResult = await card_service_1.cardService.verifyPin(pin);
        const profile = verifyResult.cardData?.profile;
        const cardId = profile?.cardId || snap.publicPeek?.cardId || 'UNKNOWN-CARD';
        const fullName = profile?.fullName || 'Du Khách ParkSmart';
        let rsaAuthReport = null;
        if (verifyResult.cardStatus?.rsaReady) {
            rsaAuthReport = await card_service_1.cardService.verifyCardAuthenticityRsa();
            if (!rsaAuthReport.authentic) {
                throw new card_service_1.SmartCardError(`Từ chối đăng nhập Kiosk: ${rsaAuthReport.verdictMessage}`, 403);
            }
        }
        const { token, session } = (0, auth_middleware_1.signSessionToken)({
            role: 'USER',
            subject: cardId,
            displayName: fullName,
            cardId,
        });
        res.json({
            ok: true,
            message: rsaAuthReport
                ? `Xin chào ${fullName}! Đã giải mã AES-128 & đối chứng RSA-1024 với CSDL SQLite thành công.`
                : `Xin chào ${fullName}! Đăng nhập bằng Thẻ thông minh thành công.`,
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
