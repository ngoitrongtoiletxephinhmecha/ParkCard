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
router.get('/overview', async (req, res, next) => {
    try {
        const isUser = req.auth?.role === 'USER';
        const myCardId = req.auth?.cardId;
        const [gateLogs, bookings, gifts, redemptionTxs, games, members] = await Promise.all([
            prisma_1.prisma.gateLog.findMany({
                where: isUser ? { cardId: myCardId } : undefined,
                orderBy: { timestamp: 'desc' },
                take: 40,
            }),
            prisma_1.prisma.rideBooking.findMany({
                where: isUser ? { cardId: myCardId } : undefined,
                orderBy: { createdAt: 'desc' },
                take: 40,
            }),
            prisma_1.prisma.giftCatalog.findMany({
                where: { active: true },
                orderBy: { pointsCost: 'asc' },
            }),
            prisma_1.prisma.cardTransaction.findMany({
                where: {
                    type: 'REDEEM_GIFT',
                    ...(isUser ? { cardId: myCardId } : {}),
                },
                orderBy: { createdAt: 'desc' },
                take: 30,
            }),
            prisma_1.prisma.gameAttraction.findMany({ orderBy: { id: 'asc' } }),
            isUser
                ? Promise.resolve([])
                : prisma_1.prisma.cardMember.findMany({ where: { publicKeyMod: null, slotId: null, cardId: { not: '' }, status: { gt: 0 } }, orderBy: { updatedAt: 'desc' }, take: 20 }),
        ]);
        res.json({
            ok: true,
            data: {
                gateLogs: gateLogs.map((g) => ({
                    id: g.id,
                    timestamp: g.timestamp.toISOString(),
                    cardId: g.cardId,
                    memberName: g.memberName,
                    tierName: g.tierName,
                    gateId: g.gateId,
                    gateName: g.gateName,
                    direction: g.direction,
                    status: g.status,
                    note: g.note,
                })),
                bookings: bookings.map((b) => ({
                    id: b.id,
                    cardId: b.cardId,
                    memberName: b.memberName,
                    gameId: b.gameId,
                    gameName: b.gameName,
                    zoneName: b.zoneName,
                    slotTime: b.slotTime,
                    fastPass: b.fastPass,
                    qrCode: b.qrCode,
                    status: b.status,
                    createdAt: b.createdAt.toISOString(),
                })),
                gifts,
                redemptionLogs: redemptionTxs.map((r) => ({
                    id: r.id,
                    timestamp: r.createdAt.toISOString(),
                    cardId: r.cardId,
                    memberName: r.memberName,
                    giftId: r.giftId || '',
                    giftName: r.giftName || r.reason,
                    pointsSpent: Math.abs(r.pointsDelta),
                    pointsAfter: r.pointsAfter,
                })),
                games: games.map((gm) => ({
                    ...gm,
                    zone: gm.zone,
                    zoneName: mockStore_service_1.ZONE_LABELS[gm.zone] || gm.zone,
                    minTier: gm.minTier,
                })),
                sampleVisitors: members.map((m) => ({
                    cardId: m.cardId,
                    fullName: m.fullName,
                    tier: m.tier,
                    balance: m.balance,
                    points: m.points,
                    status: m.status,
                })),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
// Check-in / Check-out cổng công viên (Đồng bộ nguyên tử trạng thái thẻ + bảng GateLog trong SQLite)
router.post('/checkin', async (req, res, next) => {
    try {
        const isUser = req.auth?.role === 'USER';
        const { gateId = 'G-MAIN-01', gateName = 'Cổng Chính Quảng Trường Ánh Sáng', direction = 'CHECK_IN', sampleCardId, pin, } = req.body || {};
        const dirClean = direction === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN';
        const noteText = dirClean === 'CHECK_IN'
            ? 'Mở barrier tự động — Chúc quý khách vui chơi trọn vẹn!'
            : 'Tạm biệt quý khách — Hẹn gặp lại tại ParkSmart!';
        const useConnectedCard = isUser ? true : Boolean(req.body?.useConnectedCard ?? false);
        if (useConnectedCard) {
            let createdGateId = '';
            const updatedCard = await card_service_1.cardService.executeAtomicCardDbMutation(() => ({
                status: dirClean === 'CHECK_IN' ? 3 : 1,
            }), {
                pinIfNeeded: pin,
                txType: dirClean,
                txReason: `${dirClean} tại ${gateName}`,
                extraDbOps: async (tx, nextProfile) => {
                    const gLog = await tx.gateLog.create({
                        data: {
                            cardId: nextProfile.cardId,
                            memberName: nextProfile.fullName,
                            tierName: cardCodec_1.TIER_LABELS[nextProfile.tier],
                            gateId,
                            gateName,
                            direction: dirClean,
                            status: 'SUCCESS',
                            note: noteText,
                        },
                    });
                    createdGateId = gLog.id;
                },
            });
            res.json({
                ok: true,
                log: {
                    id: createdGateId || `GATE-${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    cardId: updatedCard.profile.cardId,
                    memberName: updatedCard.profile.fullName,
                    tierName: cardCodec_1.TIER_LABELS[updatedCard.profile.tier],
                    gateId,
                    gateName,
                    direction: dirClean,
                    status: 'SUCCESS',
                    note: noteText,
                },
                cardData: updatedCard,
            });
            return;
        }
        const member = (sampleCardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId: sampleCardId } })
            : null) || (await prisma_1.prisma.cardMember.findFirst());
        const cardId = member?.cardId || 'PK-20261216-0001';
        const memberName = member?.fullName || 'Nguyễn Minh Anh';
        const tierName = cardCodec_1.TIER_LABELS[(member?.tier || 3)];
        const gLog = await prisma_1.prisma.$transaction(async (tx) => {
            if (member) {
                await tx.cardMember.update({
                    where: { cardId: member.cardId },
                    data: { status: dirClean === 'CHECK_IN' ? 3 : 1 },
                });
            }
            return tx.gateLog.create({
                data: {
                    cardId,
                    memberName,
                    tierName,
                    gateId,
                    gateName,
                    direction: dirClean,
                    status: 'SUCCESS',
                    note: noteText,
                },
            });
        });
        res.json({
            ok: true,
            log: {
                ...gLog,
                timestamp: gLog.timestamp.toISOString(),
            },
            cardData: null,
        });
    }
    catch (err) {
        next(err);
    }
});
// Đặt lịch khung giờ chơi (Lưu trực tiếp vào bảng RideBooking SQLite)
router.post('/bookings', async (req, res, next) => {
    try {
        const isUser = req.auth?.role === 'USER';
        const { gameId, slotTime, fastPass = false } = req.body || {};
        const cardId = isUser
            ? req.auth?.cardId || 'PK-20261216-0001'
            : req.body?.cardId || 'PK-20261216-0001';
        const memberName = isUser
            ? req.auth?.displayName || 'Du Khách'
            : req.body?.memberName || 'Nguyễn Minh Anh';
        const game = await prisma_1.prisma.gameAttraction.findUnique({ where: { id: gameId } });
        if (!game) {
            res.status(404).json({ ok: false, message: 'Không tìm thấy trò chơi để đặt lịch.' });
            return;
        }
        const zoneName = mockStore_service_1.ZONE_LABELS[game.zone] || game.zone;
        const booking = await prisma_1.prisma.rideBooking.create({
            data: {
                cardId,
                memberName,
                gameId: game.id,
                gameName: game.name,
                zoneName,
                slotTime: slotTime || '16:00 - 16:30',
                fastPass: Boolean(fastPass),
                qrCode: `${fastPass ? 'FASTPASS' : 'QUEUE'}-${cardId.replace(/[^A-Z0-9]/gi, '')}-${game.code}`,
                status: 'CONFIRMED',
            },
        });
        res.json({
            ok: true,
            message: `Đặt lịch trò "${game.name}" khung giờ ${booking.slotTime} thành công!`,
            data: {
                ...booking,
                createdAt: booking.createdAt.toISOString(),
            },
        });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/bookings/:id/cancel', async (req, res, next) => {
    try {
        const item = await prisma_1.prisma.rideBooking.findUnique({ where: { id: req.params.id } });
        if (!item) {
            res.status(404).json({ ok: false, message: 'Không tìm thấy mã đặt chỗ.' });
            return;
        }
        if (req.auth?.role === 'USER' && item.cardId !== req.auth.cardId) {
            res.status(403).json({
                ok: false,
                message: 'Bạn không thể hủy lịch đặt chỗ của du khách khác.',
            });
            return;
        }
        const updated = await prisma_1.prisma.rideBooking.update({
            where: { id: item.id },
            data: { status: 'CANCELLED' },
        });
        res.json({
            ok: true,
            message: 'Đã hủy lịch đặt chỗ trên CSDL.',
            data: { ...updated, createdAt: updated.createdAt.toISOString() },
        });
    }
    catch (err) {
        next(err);
    }
});
// Đổi quà tích điểm (Đồng bộ nguyên tử: Trừ điểm trên Thẻ + Trừ tồn kho GiftCatalog + Ghi Sổ cái CSDL!)
router.post('/redeem', async (req, res, next) => {
    try {
        const isUser = req.auth?.role === 'USER';
        const { giftId, sampleCardId, pin } = req.body || {};
        const useConnectedCard = isUser ? true : Boolean(req.body?.useConnectedCard ?? false);
        const gift = await prisma_1.prisma.giftCatalog.findUnique({ where: { id: giftId } });
        if (!gift) {
            res.status(404).json({ ok: false, message: 'Không tìm thấy phần quà.' });
            return;
        }
        if (gift.stock <= 0) {
            res.status(400).json({ ok: false, message: 'Phần quà này đã tạm hết hàng trong kho.' });
            return;
        }
        if (useConnectedCard) {
            const card = await card_service_1.cardService.readCardData(pin);
            if (card.profile.points < gift.pointsCost) {
                await card_service_1.cardService.assertCardAuthenticRsa('REDEEM_GIFT', {
                    cardId: card.profile.cardId, txCounter: card.profile.txCounter, giftId, points: gift.pointsCost,
                });
                res.status(400).json({
                    ok: false,
                    message: `Điểm tích lũy trên thẻ không đủ (Cần ${gift.pointsCost} điểm, hiện có ${card.profile.points} điểm).`,
                });
                return;
            }
            const updatedCard = await card_service_1.cardService.executeAtomicCardDbMutation((curr) => ({
                points: curr.points - gift.pointsCost,
            }), {
                txType: 'REDEEM_GIFT',
                txReason: `Đổi quà "${gift.name}" (-${gift.pointsCost} pts)`,
                giftId: gift.id,
                giftName: gift.name,
                pointsDelta: -gift.pointsCost,
                extraDbOps: async (tx) => {
                    await tx.giftCatalog.update({
                        where: { id: gift.id },
                        data: { stock: { decrement: 1 } },
                    });
                },
            });
            res.json({
                ok: true,
                message: `Đổi nguyên tử thành công "${gift.name}"! Đã trừ điểm trên Thẻ & giảm tồn kho SQLite.`,
                log: {
                    id: `RDM-${Date.now()}`,
                    timestamp: new Date().toISOString(),
                    cardId: updatedCard.profile.cardId,
                    memberName: updatedCard.profile.fullName,
                    giftId: gift.id,
                    giftName: gift.name,
                    pointsSpent: gift.pointsCost,
                    pointsAfter: updatedCard.profile.points,
                },
                cardData: updatedCard,
            });
            return;
        }
        const member = (sampleCardId
            ? await prisma_1.prisma.cardMember.findUnique({ where: { cardId: sampleCardId } })
            : null) || (await prisma_1.prisma.cardMember.findFirst());
        if (member?.publicKeyMod || member?.slotId) {
            res.status(403).json({ ok: false, message: 'Hãy cắm thẻ để xác thực RSA trước khi đổi quà.' });
            return;
        }
        if (!member || member.points < gift.pointsCost) {
            res.status(400).json({
                ok: false,
                message: `Hồ sơ khách chưa đủ điểm (${member?.points ?? 0}/${gift.pointsCost} pts).`,
            });
            return;
        }
        const rdmTx = await prisma_1.prisma.$transaction(async (tx) => {
            const updatedM = await tx.cardMember.update({
                where: { cardId: member.cardId },
                data: {
                    points: { decrement: gift.pointsCost },
                    txCounter: { increment: 1 },
                },
            });
            await tx.giftCatalog.update({
                where: { id: gift.id },
                data: { stock: { decrement: 1 } },
            });
            return tx.cardTransaction.create({
                data: {
                    cardId: member.cardId,
                    memberName: member.fullName,
                    tier: member.tier,
                    type: 'REDEEM_GIFT',
                    giftId: gift.id,
                    giftName: gift.name,
                    pointsDelta: -gift.pointsCost,
                    pointsAfter: updatedM.points,
                    balanceBefore: member.balance,
                    balanceAfter: member.balance,
                    cardTxCounter: updatedM.txCounter,
                    syncStatus: 'COMMITTED',
                    source: 'SAMPLE_CARD',
                    reason: `Đổi quà "${gift.name}"`,
                },
            });
        });
        res.json({
            ok: true,
            message: `Đổi quà "${gift.name}" cho thẻ ${member.cardId} thành công!`,
            log: {
                id: rdmTx.id,
                timestamp: rdmTx.createdAt.toISOString(),
                cardId: rdmTx.cardId,
                memberName: rdmTx.memberName,
                giftId: gift.id,
                giftName: gift.name,
                pointsSpent: gift.pointsCost,
                pointsAfter: rdmTx.pointsAfter,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
