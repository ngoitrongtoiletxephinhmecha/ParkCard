import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../db/prisma';
import { requireAuth, requireRole } from '../middleware/auth.middleware';
import { CardMode, pcscBridge } from '../smartcard/pcscBridge';
import { cardService } from '../services/card.service';

const router = Router();

// 1. Trạng thái đầu đọc PC/SC JAVACOS & thẻ đang cắm
router.get('/reader-status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const verbose = req.query.verbose === '1';
    const snapshot = await pcscBridge.getReaderStatusSnapshot(!verbose);
    res.json({ ok: true, data: snapshot });
  } catch (err) {
    next(err);
  }
});

// 2. Chuyển đổi chế độ kết nối thẻ pcsc <-> mock (Tự động khớp lại khóa RSA của thẻ đang cắm với CSDL)
router.post('/mode', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const mode = req.body?.mode as CardMode;
    if (mode !== 'pcsc' && mode !== 'mock') {
      res.status(400).json({ ok: false, message: 'Chế độ thẻ chỉ nhận "pcsc" hoặc "mock".' });
      return;
    }
    pcscBridge.setMode(mode);
    if (mode === 'pcsc') {
      const activeSlotId = pcscBridge.getDeckOverview().activeSlotId;
      if (activeSlotId) {
        try {
          await pcscBridge.insertSlot(activeSlotId);
        } catch {
          // Ignore if JCIDE simulator is not connected
        }
      }
    }
    const snapshot = await pcscBridge.getReaderStatusSnapshot(false);

    if (snapshot.cardPresent && snapshot.cardStatus?.rsaReady && snapshot.publicPeek?.cardId) {
      try {
        await cardService.registerCurrentCardPublicKey(snapshot.publicPeek.cardId);
      } catch {
        // Ignore if card blank
      }
    }

    res.json({
      ok: true,
      message:
        mode === 'pcsc'
          ? 'Đã chuyển sang chế độ PC/SC thật (Kết nối JCIDE JAVACOS Virtual Reader).'
          : 'Đã chuyển sang chế độ Mock Simulator (Đồng bộ CSDL SQLite).',
      data: snapshot,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/connect', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await cardService.selectAppletExplicit();
    res.json({
      ok: true,
      message: 'Kết nối và SELECT Applet 112233445501 thành công!',
      data,
    });
  } catch (err) {
    next(err);
  }
});

// ======================== KHAY NHIỀU THẺ ẢO BỀN VỮNG VỚI SQLITE ========================
router.get('/deck', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    data: pcscBridge.getDeckOverview(),
  });
});

router.post('/deck/create-blank', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const autoInsert = req.body?.autoInsert !== false;
    const slot = await pcscBridge.createBlankSlot(autoInsert);
    const readerStatus = await pcscBridge.getReaderStatusSnapshot(true);
    res.status(201).json({
      ok: true,
      message: autoInsert
        ? `Đã lấy ${slot.label} mới tinh và đút vào đầu đọc sẵn sàng phát hành!`
        : `Đã thêm ${slot.label} vào Khay Thẻ Ảo.`,
      data: {
        slot,
        deck: pcscBridge.getDeckOverview(),
        readerStatus,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/deck/insert/:slotId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { slot, syncedToJcide } = await pcscBridge.insertSlot(req.params.slotId);

    // Tự động đồng bộ Public Key của con chip hiện hành (JCIDE hoặc Mock) vào CSDL cho thẻ vừa đút vào!
    if (!slot.isBlank && slot.cardId) {
      try {
        await cardService.registerCurrentCardPublicKey(slot.cardId);
      } catch {
        // Ignore if card has no RSA key yet
      }
    }

    const readerStatus = await pcscBridge.getReaderStatusSnapshot(true);
    const lockSuffix = slot.pinLocked ? ' (Thẻ đang bị khoá PIN · 0/3 lượt)' : '';
    res.json({
      ok: true,
      message: syncedToJcide
        ? `Đã đưa "${slot.fullName}" vào đầu đọc và đồng bộ với chip JCIDE${lockSuffix}.`
        : `Đã đưa "${slot.fullName}" (${slot.slotId}) vào đầu đọc${lockSuffix}.`,
      data: {
        slot,
        deck: pcscBridge.getDeckOverview(),
        readerStatus,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/deck/eject', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    pcscBridge.ejectActiveSlot();
    const readerStatus = await pcscBridge.getReaderStatusSnapshot(true);
    res.json({
      ok: true,
      message: 'Đã rút thẻ ra khỏi đầu đọc (Khe đọc trống).',
      data: {
        deck: pcscBridge.getDeckOverview(),
        readerStatus,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete(
  '/deck/:slotId',
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const slotId = req.params.slotId;
      pcscBridge.deleteSlot(slotId);
      await prisma.cardMember.updateMany({
        where: { slotId },
        data: { slotId: null },
      });
      const readerStatus = await pcscBridge.getReaderStatusSnapshot(true);
      res.json({
        ok: true,
        message: `Đã gỡ phôi thẻ ${slotId} khỏi khay (Hồ sơ CSDL vẫn được lưu trữ).`,
        data: {
          deck: pcscBridge.getDeckOverview(),
          readerStatus,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// 3. PHÁT HÀNH THẺ MỚI (Đồng bộ nguyên tử Thẻ + SQLite)
router.post(
  '/issue',
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await cardService.issueCard(req.body);
      res.json({
        ok: true,
        message: `Phát hành thẻ ${result.profile.cardId} thành công lên EEPROM & CSDL SQLite!`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
);

// 4. Danh sách toàn bộ Thẻ Thành Viên đã lưu trong SQLite (ADMIN)
router.get(
  '/members',
  requireRole('ADMIN'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const members = await prisma.cardMember.findMany({
        orderBy: { updatedAt: 'desc' },
      });
      res.json({ ok: true, data: members });
    } catch (err) {
      next(err);
    }
  }
);

// 5. Kiểm tra đối chiếu đồng bộ Thẻ <-> SQLite
router.get('/sync-status', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pin = typeof req.query.pin === 'string' ? req.query.pin : undefined;
    const status = await cardService.getSyncStatusWithDb(pin);
    res.json({ ok: true, data: status });
  } catch (err) {
    next(err);
  }
});

// 6. QUẢN LÝ PIN
router.post(
  '/pin/verify',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await cardService.verifyPin(req.body?.pin);
      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/pin/change',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await cardService.changePin(req.body?.oldPin, req.body?.newPin);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/pin/unblock',
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await cardService.unblockPinByAdmin(req.body?.adminKey, req.body?.newPin);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/pin/logout',
  requireAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await cardService.logoutPinSession();
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// 7. ĐỌC / GHI KHỐI 128-BYTE ĐỒNG BỘ NGUYÊN TỬ VỚI SQLITE
router.get('/data', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pin = typeof req.query.pin === 'string' ? req.query.pin : undefined;
    const data = await cardService.readCardData(pin);
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.put('/data', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { pin, ...rawUpdates } = req.body || {};

    const safeUpdates =
      req.auth?.role === 'ADMIN'
        ? rawUpdates
        : {
            phone: rawUpdates.phone,
            birthDate: rawUpdates.birthDate,
            identityNumber: rawUpdates.identityNumber,
            gender: rawUpdates.gender,
            themeId: rawUpdates.themeId,
            design: rawUpdates.design,
          };

    Object.keys(safeUpdates).forEach((k) => {
      if ((safeUpdates as Record<string, unknown>)[k] === undefined) {
        delete (safeUpdates as Record<string, unknown>)[k];
      }
    });

    const data = await cardService.updateCardProfile(safeUpdates, pin);
    res.json({
      ok: true,
      message: 'Đã ghi cập nhật nguyên tử lên cả EEPROM Thẻ và CSDL SQLite!',
      data,
    });
  } catch (err) {
    next(err);
  }
});

// 8. NẠP TIỀN VÍ THẺ NGUYÊN TỬ (hỗ trợ simulateDbFailure cho ADMIN để demo Rollback bù trừ!)
router.post('/topup', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const simulateDbFailure =
      req.auth?.role === 'ADMIN' && Boolean(req.body?.simulateDbFailure);
    const result = await cardService.topUpBalance(
      req.body?.amount,
      req.body?.pin,
      simulateDbFailure
    );
    res.json({
      ok: true,
      message: `Nạp nguyên tử thành công +${result.topUpAmount.toLocaleString('vi-VN')} ₫ (Thưởng +${result.bonusPoints} điểm • Tx#${result.profile.txCounter})!`,
      data: result,
    });
  } catch (err) {
    next(err);
  }
});

// 9. Lưu cấu hình thiết kế mặt thẻ vào SQLite
router.put('/design/:cardId', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { cardId } = req.params;
    if (req.auth?.role === 'USER' && req.auth.cardId && req.auth.cardId !== cardId) {
      res.status(403).json({
        ok: false,
        message: 'Bạn chỉ được phép lưu thiết kế cho thẻ của chính mình.',
      });
      return;
    }

    const saved = await cardService.saveCardDesignToDb(cardId, req.body || {});
    res.json({
      ok: true,
      message: 'Đã lưu thiết kế mặt thẻ vào CSDL SQLite!',
      data: saved,
    });
  } catch (err) {
    next(err);
  }
});

// 10. XÓA TRẮNG THẺ VỀ XUẤT XƯỞNG
router.post(
  '/factory-reset',
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await cardService.factoryReset(req.body?.adminKey);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// ======================== CRYPTO INSPECTOR (AES-128 & RSA-1024) ========================
router.get(
  '/crypto/eeprom',
  requireRole('ADMIN'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const cipherDump = await cardService.inspectEepromCipher();
      res.json({ ok: true, data: cipherDump });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/crypto/public-key',
  requireAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const pk = await cardService.getCardRsaPublicKey();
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
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/crypto/challenge',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const report = await cardService.verifyCardAuthenticityRsa({
        simulateTamper: Boolean(req.body?.simulateTamper),
      });
      res.json({
        ok: true,
        data: report,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/crypto/register-key',
  requireRole('ADMIN'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const info = await cardService.registerCurrentCardPublicKey();
      res.json({
        ok: true,
        message: `Đã đăng ký khóa công khai RSA-1024 cho thẻ ${info.cardId} vào CSDL SQLite!`,
        data: info,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/crypto/regen-rsa',
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const info = await cardService.regenerateCardRsaKeyPair(req.body?.adminKey);
      res.json({
        ok: true,
        message: `Đã sinh mới cặp khóa RSA-1024 trên chip thẻ (${info.fingerprintSha256})!`,
        data: info,
      });
    } catch (err) {
      next(err);
    }
  }
);

// 11. RAW APDU & APDU LOGS
router.post(
  '/apdu/raw',
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawHex = String(req.body?.hex || '');
      const result = await pcscBridge.executeRawHex(rawHex, req.body?.label || 'CUSTOM_APDU');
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
    } catch (err) {
      next(err);
    }
  }
);

router.get('/apdu/logs', requireRole('ADMIN'), (req: Request, res: Response) => {
  const limit = Number(req.query.limit || 100);
  res.json({ ok: true, data: pcscBridge.getLogs(limit) });
});

router.delete('/apdu/logs', requireRole('ADMIN'), (_req: Request, res: Response) => {
  pcscBridge.clearLogs();
  res.json({ ok: true, message: 'Đã xóa lịch sử nhật ký APDU.' });
});

export default router;
