"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
const validation_1 = require("./utils/validation");
const node_path_1 = __importDefault(require("node:path"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config({ path: node_path_1.default.resolve(__dirname, '../.env.local') });
dotenv_1.default.config({ path: node_path_1.default.resolve(__dirname, '../.env') });
const cors_1 = __importDefault(require("cors"));
const express_1 = __importDefault(require("express"));
const prisma_1 = require("./db/prisma");
const seed_1 = require("./db/seed");
const auth_middleware_1 = require("./middleware/auth.middleware");
const admin_routes_1 = __importDefault(require("./routes/admin.routes"));
const auth_routes_1 = __importDefault(require("./routes/auth.routes"));
const card_routes_1 = __importDefault(require("./routes/card.routes"));
const game_routes_1 = __importDefault(require("./routes/game.routes"));
const payment_routes_1 = __importDefault(require("./routes/payment.routes"));
const visitor_routes_1 = __importDefault(require("./routes/visitor.routes"));
const card_service_1 = require("./services/card.service");
const apduBuilder_1 = require("./smartcard/apduBuilder");
const pcscBridge_1 = require("./smartcard/pcscBridge");
exports.app = (0, express_1.default)();
const PORT = Number(process.env.PORT || 3001);
exports.app.use((0, cors_1.default)());
exports.app.use(express_1.default.json({ limit: '2mb' }));
exports.app.get('/api/health', async (_req, res) => {
    const [reader, memberCount, txCount] = await Promise.all([
        pcscBridge_1.pcscBridge.getReaderStatusSnapshot(true),
        prisma_1.prisma.cardMember.count(),
        prisma_1.prisma.cardTransaction.count(),
    ]);
    res.json({
        ok: true,
        service: 'ParkSmart Local Backend Bridge (SQLite + Prisma Atomic Sync)',
        milestone: 3,
        database: 'SQLite (Prisma ORM)',
        dbStats: { memberCount, txCount },
        packageAid: apduBuilder_1.PACKAGE_AID_HEX,
        appletAid: apduBuilder_1.APPLET_AID_HEX,
        cardMode: pcscBridge_1.pcscBridge.getMode(),
        reader,
    });
});
// One physical reader. Keep complete APDU sequences together across concurrent HTTP requests.
let readerQueue = Promise.resolve();
exports.app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/payment/webhook/'))
        return next();
    const before = readerQueue;
    readerQueue = new Promise((release) => {
        before.then(() => {
            if (res.destroyed)
                return release();
            res.once('finish', release);
            res.once('close', release);
            next();
        });
    });
});
exports.app.use('/api', (req, res, next) => {
    const session = (0, auth_middleware_1.verifySessionToken)(req.headers.authorization?.replace(/^Bearer /, '') || '');
    if (session?.role === 'USER' &&
        session.mustChangePin &&
        !['/card/pin/change', '/auth/me', '/auth/logout', '/card/reader-status'].includes(req.path)) {
        res
            .status(403)
            .json({ ok: false, code: 'MUST_CHANGE_PIN', message: 'Cần đổi PIN trước khi sử dụng.' });
        return;
    }
    next();
});
exports.app.use('/api/payment', payment_routes_1.default);
exports.app.use('/api/auth', auth_routes_1.default);
exports.app.use('/api/card', card_routes_1.default);
exports.app.use('/api/games', game_routes_1.default);
exports.app.use('/api/visitor', visitor_routes_1.default);
exports.app.use('/api/admin', (0, auth_middleware_1.requireRole)('ADMIN'), admin_routes_1.default);
exports.app.use((err, _req, res, _next) => {
    if (err?.code === 'P2002') {
        res.status(409).json({ ok: false, message: 'Mã hoặc giao dịch đã được sử dụng.' });
        return;
    }
    if (err instanceof validation_1.ValidationError) {
        res.status(400).json({ ok: false, message: err.message });
        return;
    }
    if (err instanceof card_service_1.SmartCardError) {
        res.status(err.statusCode).json({
            ok: false,
            message: err.message,
            swHex: err.swHex,
            triesRemaining: err.triesRemaining,
            isLocked: err.isLocked,
            rolledBack: err.rolledBack,
        });
        return;
    }
    res.status(500).json({
        ok: false,
        message: err?.message || 'Lỗi xử lý nội bộ trên Local Backend Bridge.',
    });
});
async function bootstrap() {
    await (0, seed_1.ensureDatabaseSeeded)();
    await card_service_1.cardService.initializeDeckFromDatabase();
    exports.app.listen(PORT, () => {
        // eslint-disable-next-line no-console
        console.log(`[ParkSmart Bridge Mốc 3] http://localhost:${PORT} | DB=SQLite/Prisma | CARD_MODE=${pcscBridge_1.pcscBridge
            .getMode()
            .toUpperCase()} | AID=${apduBuilder_1.APPLET_AID_HEX}`);
    });
}
if (require.main === module)
    bootstrap().catch((err) => {
        // eslint-disable-next-line no-console
        console.error('[ParkSmart Bootstrap Failed]:', err);
        process.exit(1);
    });
