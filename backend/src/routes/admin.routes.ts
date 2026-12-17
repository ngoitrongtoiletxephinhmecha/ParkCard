import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../db/prisma';
import { CardTierCode } from '../smartcard/cardCodec';
import { ParkZone, ZONE_LABELS } from '../services/mockStore.service';

const router = Router();

function mapGame(g: any) {
  const zone = (g.zone || 'FAMILY') as ParkZone;
  return {
    id: g.id,
    code: g.code,
    name: g.name,
    zone,
    zoneName: ZONE_LABELS[zone] || g.zone,
    price: g.price,
    rewardPoints: g.rewardPoints,
    minTier: g.minTier as CardTierCode,
    minHeightCm: g.minHeightCm,
    durationMin: g.durationMin,
    waitMinutes: g.waitMinutes,
    status: g.status as 'OPEN' | 'MAINTENANCE' | 'FULL',
    description: g.description,
  };
}

function mapPackage(p: any) {
  return {
    id: p.id,
    tier: p.tier as CardTierCode,
    name: p.name,
    price: p.price,
    discountPercent: p.discountPercent,
    pointsMultiplier: p.pointsMultiplier,
    allowedZones: JSON.parse(p.allowedZonesJson || '[]') as ParkZone[],
    validityDays: p.validityDays,
    badgeColor: p.badgeColor,
    perks: JSON.parse(p.perksJson || '[]') as string[],
    active: p.active,
  };
}

router.get('/dashboard', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const [games, packages, gifts, members, transactions, activeCheckIns] = await Promise.all([
      prisma.gameAttraction.findMany({ orderBy: { id: 'asc' } }),
      prisma.ticketPackage.findMany({ orderBy: { tier: 'asc' } }),
      prisma.giftCatalog.findMany({ orderBy: { pointsCost: 'asc' } }),
      prisma.cardMember.findMany({ orderBy: { updatedAt: 'desc' }, omit: { pinHistoryJson: true } }),
      prisma.cardTransaction.findMany({ orderBy: { createdAt: 'desc' }, take: 80 }),
      prisma.gateLog.count({ where: { direction: 'CHECK_IN' } }),
    ]);

    const totalRevenueTap = transactions
      .filter((t: any) => t.type === 'GAME_TAP' && t.syncStatus === 'COMMITTED')
      .reduce((acc: any, t: any) => acc + Math.abs(t.amountDelta), 0);

    const rolledBackCount = transactions.filter((t: any) => t.syncStatus === 'ROLLED_BACK').length;

    res.json({
      ok: true,
      data: {
        stats: {
          totalGames: games.length,
          openGames: games.filter((g: any) => g.status === 'OPEN').length,
          totalPackages: packages.length,
          totalMembers: members.length,
          totalGifts: gifts.length,
          totalTapTransactions: transactions.filter((t: any) => t.type === 'GAME_TAP').length,
          totalRevenueTap,
          rolledBackCount,
          activeCheckIns,
        },
        games: games.map(mapGame),
        packages: packages.map(mapPackage),
        gifts,
        members,
        transactions: transactions.map((t: any) => ({
          ...t,
          createdAt: t.createdAt.toISOString(),
        })),
        zones: ZONE_LABELS,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ======================== CRUD TRÒ CHƠI (SQLITE) ========================
router.get('/games', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const list = await prisma.gameAttraction.findMany({ orderBy: { id: 'asc' } });
    res.json({ ok: true, data: list.map(mapGame) });
  } catch (err) {
    next(err);
  }
});

router.post('/games', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body || {};
    const zone = String(body.zone || 'FAMILY') as ParkZone;
    const created = await prisma.gameAttraction.create({
      data: {
        id: `GAME-${Date.now().toString().slice(-5)}`,
        code: String(body.code || `PARK-${Date.now().toString().slice(-4)}`)
          .trim()
          .toUpperCase(),
        name: String(body.name || 'Trò Chơi Mới').trim(),
        zone,
        price: Math.max(0, Number(body.price || 50000)),
        rewardPoints: Math.max(0, Number(body.rewardPoints || 50)),
        minTier: [1, 2, 3, 4].includes(Number(body.minTier)) ? Number(body.minTier) : 1,
        minHeightCm: Math.max(0, Number(body.minHeightCm || 0)),
        durationMin: Math.max(1, Number(body.durationMin || 5)),
        waitMinutes: Math.max(0, Number(body.waitMinutes || 5)),
        status: body.status || 'OPEN',
        description: String(body.description || 'Trò chơi giải trí công nghệ mới tại ParkSmart.'),
      },
    });
    res.status(201).json({
      ok: true,
      message: 'Đã thêm trò chơi mới vào CSDL SQLite!',
      data: mapGame(created),
    });
  } catch (err) {
    next(err);
  }
});

router.put('/games/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const current = await prisma.gameAttraction.findUnique({ where: { id: req.params.id } });
    if (!current) {
      res.status(404).json({ ok: false, message: 'Không tìm thấy trò chơi.' });
      return;
    }
    const updated = await prisma.gameAttraction.update({
      where: { id: current.id },
      data: {
        code: req.body?.code ? String(req.body.code).toUpperCase() : current.code,
        name: req.body?.name ?? current.name,
        zone: req.body?.zone ?? current.zone,
        price: req.body?.price !== undefined ? Number(req.body.price) : current.price,
        rewardPoints:
          req.body?.rewardPoints !== undefined
            ? Number(req.body.rewardPoints)
            : current.rewardPoints,
        minTier: req.body?.minTier !== undefined ? Number(req.body.minTier) : current.minTier,
        minHeightCm:
          req.body?.minHeightCm !== undefined ? Number(req.body.minHeightCm) : current.minHeightCm,
        durationMin:
          req.body?.durationMin !== undefined ? Number(req.body.durationMin) : current.durationMin,
        status: req.body?.status ?? current.status,
        description: req.body?.description ?? current.description,
      },
    });
    res.json({
      ok: true,
      message: 'Cập nhật trò chơi trên SQLite thành công!',
      data: mapGame(updated),
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/games/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const removed = await prisma.gameAttraction.delete({ where: { id: req.params.id } });
    res.json({
      ok: true,
      message: `Đã xóa trò chơi "${removed.name}" khỏi CSDL.`,
      data: mapGame(removed),
    });
  } catch (err) {
    next(err);
  }
});

// ======================== CRUD GÓI VÉ (SQLITE) ========================
router.get('/packages', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const list = await prisma.ticketPackage.findMany({ orderBy: { tier: 'asc' } });
    res.json({ ok: true, data: list.map(mapPackage) });
  } catch (err) {
    next(err);
  }
});

router.post('/packages', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body || {};
    const perksArr = Array.isArray(body.perks)
      ? body.perks
      : String(body.perks || 'Quyền lợi vé tiêu chuẩn')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    const zonesArr = Array.isArray(body.allowedZones) ? body.allowedZones : ['FAMILY', 'WATER'];

    const created = await prisma.ticketPackage.create({
      data: {
        id: `PKG-${Date.now().toString().slice(-5)}`,
        tier: [1, 2, 3, 4].includes(Number(body.tier)) ? Number(body.tier) : 1,
        name: String(body.name || 'Gói Vé Mới').trim(),
        price: Math.max(0, Number(body.price || 200000)),
        discountPercent: Math.max(0, Math.min(100, Number(body.discountPercent || 0))),
        pointsMultiplier: Math.max(1, Number(body.pointsMultiplier || 1)),
        allowedZonesJson: JSON.stringify(zonesArr),
        validityDays: Math.max(1, Number(body.validityDays || 365)),
        badgeColor: body.badgeColor || 'emerald',
        perksJson: JSON.stringify(perksArr),
        active: body.active ?? true,
      },
    });
    res.status(201).json({
      ok: true,
      message: 'Tạo gói vé mới vào SQLite thành công!',
      data: mapPackage(created),
    });
  } catch (err) {
    next(err);
  }
});

router.put('/packages/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const current = await prisma.ticketPackage.findUnique({ where: { id: req.params.id } });
    if (!current) {
      res.status(404).json({ ok: false, message: 'Không tìm thấy gói vé.' });
      return;
    }

    const perksArr = Array.isArray(req.body?.perks)
      ? req.body.perks
      : typeof req.body?.perks === 'string'
        ? req.body.perks
          .split('\n')
          .map((s: string) => s.trim())
          .filter(Boolean)
        : JSON.parse(current.perksJson || '[]');

    const zonesArr = Array.isArray(req.body?.allowedZones)
      ? req.body.allowedZones
      : JSON.parse(current.allowedZonesJson || '[]');

    const updated = await prisma.ticketPackage.update({
      where: { id: current.id },
      data: {
        tier: req.body?.tier !== undefined ? Number(req.body.tier) : current.tier,
        name: req.body?.name ?? current.name,
        price: req.body?.price !== undefined ? Number(req.body.price) : current.price,
        discountPercent:
          req.body?.discountPercent !== undefined
            ? Number(req.body.discountPercent)
            : current.discountPercent,
        pointsMultiplier:
          req.body?.pointsMultiplier !== undefined
            ? Number(req.body.pointsMultiplier)
            : current.pointsMultiplier,
        validityDays:
          req.body?.validityDays !== undefined ? Number(req.body.validityDays) : current.validityDays,
        allowedZonesJson: JSON.stringify(zonesArr),
        perksJson: JSON.stringify(perksArr),
      },
    });
    res.json({
      ok: true,
      message: 'Cập nhật gói vé trên SQLite thành công!',
      data: mapPackage(updated),
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/packages/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const removed = await prisma.ticketPackage.delete({ where: { id: req.params.id } });
    res.json({
      ok: true,
      message: `Đã xóa gói vé "${removed.name}" khỏi CSDL.`,
      data: mapPackage(removed),
    });
  } catch (err) {
    next(err);
  }
});

// ======================== CRUD KHO QUÀ TẶNG (SQLITE) ========================
router.post('/gifts', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body || {};
    const gift = await prisma.giftCatalog.create({
      data: {
        id: `GIFT-${Date.now().toString().slice(-5)}`,
        name: String(body.name || 'Quà Lưu Niệm Mới').trim(),
        category: String(body.category || 'Lưu niệm'),
        pointsCost: Math.max(10, Number(body.pointsCost || 300)),
        stock: Math.max(0, Number(body.stock || 20)),
        badge: String(body.badge || 'Mới'),
        description: String(body.description || 'Phần quà đổi điểm thưởng tại ParkSmart.'),
      },
    });
    res.status(201).json({ ok: true, message: 'Đã thêm quà tặng vào kho SQLite!', data: gift });
  } catch (err) {
    next(err);
  }
});

router.put('/gifts/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const updated = await prisma.giftCatalog.update({
      where: { id: req.params.id },
      data: {
        name: req.body?.name,
        category: req.body?.category,
        pointsCost: req.body?.pointsCost !== undefined ? Number(req.body.pointsCost) : undefined,
        stock: req.body?.stock !== undefined ? Number(req.body.stock) : undefined,
        badge: req.body?.badge,
        description: req.body?.description,
      },
    });
    res.json({ ok: true, message: 'Đã cập nhật quà tặng!', data: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/gifts/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const removed = await prisma.giftCatalog.delete({ where: { id: req.params.id } });
    res.json({ ok: true, message: `Đã xóa quà tặng "${removed.name}".`, data: removed });
  } catch (err) {
    next(err);
  }
});

export default router;
