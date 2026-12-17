import { Router } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { activeOrder, createOrder, credit, getOrder, webhook } from '../services/payment.service';

const router = Router();
router.post('/webhook/:provider', async (req, res, next) => {
  try {
    await webhook(req.params.provider, req.headers.authorization, req.body);
    res.json({ success: true });
  } catch (e) {
    next(e);
  }
});
router.get('/orders', requireRole('ADMIN'), async (_req, res, next) => {
  try {
    res.json({
      ok: true,
      data: await prisma.paymentOrder.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    });
  } catch (e) {
    next(e);
  }
});
router.use(requireAuth);
router.get('/topup/current', async (_req, res, next) => {
  try {
    res.json({ ok: true, data: await activeOrder() });
  } catch (e) {
    next(e);
  }
});
router.post('/topup/create', async (req, res, next) => {
  try {
    res.json({ ok: true, data: await createOrder(req.body.amount) });
  } catch (e) {
    next(e);
  }
});
router.get('/topup/:orderCode/status', async (req, res, next) => {
  try {
    res.json({ ok: true, data: await getOrder(req.params.orderCode, true) });
  } catch (e) {
    next(e);
  }
});
router.post('/topup/:orderCode/credit', async (req, res, next) => {
  try {
    res.json({ ok: true, data: await credit(req.params.orderCode) });
  } catch (e) {
    next(e);
  }
});
export default router;
