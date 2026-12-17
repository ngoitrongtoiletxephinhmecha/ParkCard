"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../db/prisma");
const auth_middleware_1 = require("../middleware/auth.middleware");
const payment_service_1 = require("../services/payment.service");
const router = (0, express_1.Router)();
router.post('/webhook/:provider', async (req, res, next) => {
    try {
        await (0, payment_service_1.webhook)(req.params.provider, req.headers.authorization, req.body);
        res.json({ success: true });
    }
    catch (e) {
        next(e);
    }
});
router.get('/orders', (0, auth_middleware_1.requireRole)('ADMIN'), async (_req, res, next) => {
    try {
        res.json({
            ok: true,
            data: await prisma_1.prisma.paymentOrder.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
        });
    }
    catch (e) {
        next(e);
    }
});
router.use(auth_middleware_1.requireAuth);
router.get('/topup/current', async (_req, res, next) => {
    try {
        res.json({ ok: true, data: await (0, payment_service_1.activeOrder)() });
    }
    catch (e) {
        next(e);
    }
});
router.post('/topup/create', async (req, res, next) => {
    try {
        res.json({ ok: true, data: await (0, payment_service_1.createOrder)(req.body.amount) });
    }
    catch (e) {
        next(e);
    }
});
router.get('/topup/:orderCode/status', async (req, res, next) => {
    try {
        res.json({ ok: true, data: await (0, payment_service_1.getOrder)(req.params.orderCode, true) });
    }
    catch (e) {
        next(e);
    }
});
router.post('/topup/:orderCode/credit', async (req, res, next) => {
    try {
        res.json({ ok: true, data: await (0, payment_service_1.credit)(req.params.orderCode) });
    }
    catch (e) {
        next(e);
    }
});
exports.default = router;
