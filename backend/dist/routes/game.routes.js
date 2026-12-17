"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../db/prisma");
const auth_middleware_1 = require("../middleware/auth.middleware");
const cardCodec_1 = require("../smartcard/cardCodec");
const card_service_1 = require("../services/card.service");
const mockStore_service_1 = require("../services/mockStore.service");
const router = (0, express_1.Router)();
router.use(auth_middleware_1.requireAuth);
function mapDbGame(g) {
    const zone = (g.zone || 'FAMILY');
    return {
        id: g.id,
        code: g.code,
        name: g.name,
        zone,
        zoneName: mockStore_service_1.ZONE_LABELS[zone] || g.zone,
        price: g.price,
        rewardPoints: g.rewardPoints,
        minTier: g.minTier,
        minHeightCm: g.minHeightCm,
        durationMin: g.durationMin,
        waitMinutes: g.waitMinutes,
        status: g.status,
        description: g.description,
    };
}
function mapDbPackage(p) {
    return {
        id: p.id,
        tier: p.tier,
        name: p.name,
        price: p.price,
        discountPercent: p.discountPercent,
        pointsMultiplier: p.pointsMultiplier,
        allowedZones: JSON.parse(p.allowedZonesJson || '[]'),
        validityDays: p.validityDays,
        badgeColor: p.badgeColor,
        perks: JSON.parse(p.perksJson || '[]'),
        active: p.active,
    };
}
function mapDbTapTx(t) {
    return {
        id: t.id,
        timestamp: t.createdAt.toISOString(),
        cardId: t.cardId,
        memberName: t.memberName,
        tier: t.tier,
        gameId: t.gameId || '',
        gameName: t.gameName || t.type,
        zone: (t.zone || 'FAMILY'),
        originalPrice: t.originalPrice,
        chargedAmount: Math.abs(t.amountDelta),
        pointsEarned: Math.max(0, t.pointsDelta),
        balanceAfter: t.balanceAfter,
        allowed: t.syncStatus === 'COMMITTED',
        reason: t.reason,
        source: (t.source === 'SAMPLE_CARD' ? 'SAMPLE_CARD' : 'REAL_CARD'),
    };
}
// Lấy danh mục trò chơi, gói vé và lịch sử quẹt trò chơi trực tiếp từ SQLite
router.get('/', async (req, res, next) => {
    try {
        const isUser = req.auth?.role === 'USER';
        const [dbGames, dbPackages, dbMembers, dbTapTxs] = await Promise.all([
            prisma_1.prisma.gameAttraction.findMany({ orderBy: { id: 'asc' } }),
            prisma_1.prisma.ticketPackage.findMany({ orderBy: { tier: 'asc' } }),
            isUser
                ? Promise.resolve([])
                : prisma_1.prisma.cardMember.findMany({ where: { publicKeyMod: null, slotId: null, cardId: { not: '' }, status: { gt: 0 } }, orderBy: { updatedAt: 'desc' }, take: 20 }),
            prisma_1.prisma.cardTransaction.findMany({
                where: {
                    type: { in: ['GAME_TAP', 'GAME_DENIED'] },
                    ...(isUser ? { cardId: req.auth?.cardId } : {}),
                },
                orderBy: { createdAt: 'desc' },
                take: 50,
            }),
        ]);
        res.json({
            ok: true,
            data: {
                games: dbGames.map(mapDbGame),
                packages: dbPackages.map(mapDbPackage),
                zones: mockStore_service_1.ZONE_LABELS,
                sampleVisitors: dbMembers.map((m) => ({
                    cardId: m.cardId,
                    fullName: m.fullName,
                    tier: m.tier,
                    balance: m.balance,
                    points: m.points,
                    status: m.status,
                })),
                tapLogs: dbTapTxs.map(mapDbTapTx),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
// Quẹt thẻ tại thiết bị đầu cuối trò chơi (Đồng bộ giao dịch nguyên tử Thẻ <-> SQLite)
router.post('/tap', async (req, res, next) => {
    try {
        const isUser = req.auth?.role === 'USER';
        const { gameId, sampleCardId, pin, simulateDbFailure } = req.body || {};
        const useConnectedCard = isUser ? true : Boolean(req.body?.useConnectedCard ?? true);
        const dbGame = await prisma_1.prisma.gameAttraction.findUnique({ where: { id: gameId } });
        if (!dbGame) {
            res.status(404).json({ ok: false, message: 'Không tìm thấy trò chơi được chọn.' });
            return;
        }
        const game = mapDbGame(dbGame);
        if (game.status !== 'OPEN') {
            res.status(400).json({
                ok: false,
                message: `Trò chơi "${game.name}" hiện đang tạm bảo trì hoặc quá tải.`,
            });
            return;
        }
        const dbPackages = await prisma_1.prisma.ticketPackage.findMany();
        const packages = dbPackages.map(mapDbPackage);
        if (useConnectedCard) {
            const cardData = await card_service_1.cardService.readCardData(pin);
            const profile = cardData.profile;
            const pkg = packages.find((p) => p.tier === profile.tier) || packages[0];
            const verifyDeniedTap = () => card_service_1.cardService.assertCardAuthenticRsa('GAME_TAP', {
                cardId: profile.cardId, txCounter: profile.txCounter, gameId, amount: game.price
            });
            const zoneAllowed = pkg.allowedZones.includes(game.zone) && profile.tier >= game.minTier;
            if (!zoneAllowed) {
                await verifyDeniedTap();
                const deniedTx = await prisma_1.prisma.cardTransaction.create({
                    data: {
                        cardId: profile.cardId,
                        memberName: profile.fullName,
                        tier: profile.tier,
                        type: 'GAME_DENIED',
                        gameId: game.id,
                        gameName: game.name,
                        zone: game.zone,
                        originalPrice: game.price,
                        amountDelta: 0,
                        balanceBefore: profile.balance,
                        balanceAfter: profile.balance,
                        pointsDelta: 0,
                        pointsAfter: profile.points,
                        cardTxCounter: profile.txCounter,
                        syncStatus: 'DENIED',
                        source: 'REAL_CARD',
                        reason: `Từ chối phân quyền — Hạng ${cardCodec_1.TIER_LABELS[profile.tier]} chưa mở khóa ${game.zoneName} (Yêu cầu từ ${cardCodec_1.TIER_LABELS[game.minTier]}).`,
                    },
                });
                res.json({ ok: true, allowed: false, log: mapDbTapTx(deniedTx), cardData });
                return;
            }
            const discount = pkg.discountPercent || 0;
            const chargedAmount = Math.round((game.price * (100 - discount)) / 100);
            if (profile.balance < chargedAmount) {
                await verifyDeniedTap();
                const lowTx = await prisma_1.prisma.cardTransaction.create({
                    data: {
                        cardId: profile.cardId,
                        memberName: profile.fullName,
                        tier: profile.tier,
                        type: 'GAME_DENIED',
                        gameId: game.id,
                        gameName: game.name,
                        zone: game.zone,
                        originalPrice: game.price,
                        amountDelta: 0,
                        balanceBefore: profile.balance,
                        balanceAfter: profile.balance,
                        pointsDelta: 0,
                        pointsAfter: profile.points,
                        cardTxCounter: profile.txCounter,
                        syncStatus: 'DENIED',
                        source: 'REAL_CARD',
                        reason: `Số dư trên thẻ không đủ (Cần ${chargedAmount.toLocaleString('vi-VN')} ₫, hiện có ${profile.balance.toLocaleString('vi-VN')} ₫).`,
                    },
                });
                res.json({ ok: true, allowed: false, log: mapDbTapTx(lowTx), cardData });
                return;
            }
            const pointsEarned = Math.round(game.rewardPoints * (pkg.pointsMultiplier || 1));
            const okReason = discount === 100
                ? `Mời qua cổng! Miễn phí 100% đặc quyền ${pkg.name}`
                : discount > 0
                    ? `Mời qua cổng! Đã trừ ${chargedAmount.toLocaleString('vi-VN')} ₫ (Ưu đãi -${discount}% ${pkg.name})`
                    : `Mời qua cổng! Đã trừ ${chargedAmount.toLocaleString('vi-VN')} ₫ trên thẻ`;
            const updatedCard = await card_service_1.cardService.executeAtomicCardDbMutation((curr) => ({
                balance: curr.balance - chargedAmount,
                points: curr.points + pointsEarned,
                gamesPlayed: (curr.gamesPlayed || 0) + 1,
            }), {
                simulateDbFailure: !isUser && Boolean(simulateDbFailure),
                txType: 'GAME_TAP',
                txReason: okReason,
                gameId: game.id,
                gameName: game.name,
                zone: game.zone,
                originalPrice: game.price,
                amountDelta: -chargedAmount,
                pointsDelta: pointsEarned,
            });
            const latestTx = await prisma_1.prisma.cardTransaction.findFirst({
                where: { cardId: profile.cardId, type: 'GAME_TAP' },
                orderBy: { createdAt: 'desc' },
            });
            res.json({
                ok: true,
                allowed: true,
                log: latestTx
                    ? mapDbTapTx(latestTx)
                    : {
                        id: `TAP-${Date.now()}`,
                        timestamp: new Date().toISOString(),
                        cardId: profile.cardId,
                        memberName: profile.fullName,
                        tier: profile.tier,
                        gameId: game.id,
                        gameName: game.name,
                        zone: game.zone,
                        originalPrice: game.price,
                        chargedAmount,
                        pointsEarned,
                        balanceAfter: updatedCard.profile.balance,
                        allowed: true,
                        reason: okReason,
                        source: 'REAL_CARD',
                    },
                cardData: updatedCard,
            });
            return;
        }
        // Chế độ quẹt nhanh bằng hồ sơ khách hàng trong CSDL (ADMIN)
        const sampleMember = (sampleCardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId: sampleCardId } })
            : null) || (await prisma_1.prisma.cardMember.findFirst());
        if (sampleMember?.publicKeyMod || sampleMember?.slotId) {
            res.status(403).json({ ok: false, message: 'Hãy cắm thẻ để xác thực RSA trước khi quẹt.' });
            return;
        }
        if (!sampleMember) {
            res.status(404).json({ ok: false, message: 'Chưa có hồ sơ khách hàng trong CSDL.' });
            return;
        }
        const tier = sampleMember.tier;
        const pkg = packages.find((p) => p.tier === tier) || packages[0];
        const zoneAllowed = pkg.allowedZones.includes(game.zone) && tier >= game.minTier;
        if (!zoneAllowed) {
            const deniedTx = await prisma_1.prisma.cardTransaction.create({
                data: {
                    cardId: sampleMember.cardId,
                    memberName: sampleMember.fullName,
                    tier,
                    type: 'GAME_DENIED',
                    gameId: game.id,
                    gameName: game.name,
                    zone: game.zone,
                    originalPrice: game.price,
                    amountDelta: 0,
                    balanceBefore: sampleMember.balance,
                    balanceAfter: sampleMember.balance,
                    pointsDelta: 0,
                    pointsAfter: sampleMember.points,
                    cardTxCounter: sampleMember.txCounter,
                    syncStatus: 'DENIED',
                    source: 'SAMPLE_CARD',
                    reason: `Từ chối phân quyền — Gói ${pkg.name} không có quyền vào ${game.zoneName} (Cần từ ${cardCodec_1.TIER_LABELS[game.minTier]}).`,
                },
            });
            res.json({ ok: true, allowed: false, log: mapDbTapTx(deniedTx) });
            return;
        }
        const discount = pkg.discountPercent || 0;
        const chargedAmount = Math.round((game.price * (100 - discount)) / 100);
        if (sampleMember.balance < chargedAmount) {
            const lowTx = await prisma_1.prisma.cardTransaction.create({
                data: {
                    cardId: sampleMember.cardId,
                    memberName: sampleMember.fullName,
                    tier,
                    type: 'GAME_DENIED',
                    gameId: game.id,
                    gameName: game.name,
                    zone: game.zone,
                    originalPrice: game.price,
                    amountDelta: 0,
                    balanceBefore: sampleMember.balance,
                    balanceAfter: sampleMember.balance,
                    pointsDelta: 0,
                    pointsAfter: sampleMember.points,
                    cardTxCounter: sampleMember.txCounter,
                    syncStatus: 'DENIED',
                    source: 'SAMPLE_CARD',
                    reason: 'Số dư hồ sơ khách không đủ để thanh toán lượt chơi.',
                },
            });
            res.json({ ok: true, allowed: false, log: mapDbTapTx(lowTx) });
            return;
        }
        const pointsEarned = Math.round(game.rewardPoints * (pkg.pointsMultiplier || 1));
        const committedTx = await prisma_1.prisma.$transaction(async (tx) => {
            const updatedM = await tx.cardMember.update({
                where: { cardId: sampleMember.cardId },
                data: {
                    balance: { decrement: chargedAmount },
                    points: { increment: pointsEarned },
                    gamesPlayed: { increment: 1 },
                    txCounter: { increment: 1 },
                },
            });
            return tx.cardTransaction.create({
                data: {
                    cardId: sampleMember.cardId,
                    memberName: sampleMember.fullName,
                    tier,
                    type: 'GAME_TAP',
                    gameId: game.id,
                    gameName: game.name,
                    zone: game.zone,
                    originalPrice: game.price,
                    amountDelta: -chargedAmount,
                    balanceBefore: sampleMember.balance,
                    balanceAfter: updatedM.balance,
                    pointsDelta: pointsEarned,
                    pointsAfter: updatedM.points,
                    cardTxCounter: updatedM.txCounter,
                    syncStatus: 'COMMITTED',
                    source: 'SAMPLE_CARD',
                    reason: `Hợp lệ (${pkg.name}) — Đã trừ ${chargedAmount.toLocaleString('vi-VN')} ₫`,
                },
            });
        });
        res.json({ ok: true, allowed: true, log: mapDbTapTx(committedTx) });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
