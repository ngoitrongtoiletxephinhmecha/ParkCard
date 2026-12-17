import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../db/prisma';
import {
  requireAuth,
  requireRole,
  signSessionToken,
  verifySessionToken,
} from '../middleware/auth.middleware';
import { CardMode, pcscBridge } from '../smartcard/pcscBridge';
import { cardService, SmartCardError } from '../services/card.service';

const router = Router();

function deckFor(req: Request) {
  const deck = pcscBridge.getDeckOverview();
  const session = verifySessionToken(req.headers.authorization?.replace(/^Bearer /, '') || '');
  if (session?.role !== 'ADMIN') {
    deck.slots = deck.slots.map((s) => ({ ...s, fullName: '', balance: 0, points: 0 }));
  }
  return deck;
}

let lastSeen = '';

// 1. Trạng thái đầu đọc PC/SC JAVACOS & thẻ đang cắm
router.get('/reader-status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const verbose = req.query.verbose === '1';
    let snapshot = await pcscBridge.getReaderStatusSnapshot(!verbose);
    const id = snapshot.publicPeek?.cardId;
    const seen = id ? [snapshot.mode, snapshot.atr, id].join('/') : '';
    if (id && seen !== lastSeen) {
      try {
        await cardService.assertCardAuthenticRsa('CONNECT', { cardId: id });
        snapshot = await pcscBridge.getReaderStatusSnapshot();
      } catch (error) {
        snapshot = await pcscBridge.getReaderStatusSnapshot();
        snapshot.lastError = (error as Error).message;
      }
    }
    lastSeen = seen;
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
    const snapshot = await pcscBridge.getReaderStatusSnapshot(false);

    if (snapshot.cardStatus?.dataInitialized) await cardService.assertCardAuthenticRsa('CONNECT');
    res.json({
      ok: true,
      message:
        mode === 'pcsc'
          ? 'Đã chuyển sang chế độ PC/SC thật (Kết nối JCIDE JAVACOS Virtual Reader).'
          : 'Đã chuyển sang chế độ Mock Simulator (Đồng bộ CSDL SQLite).',
      data: await pcscBridge.getReaderStatusSnapshot(),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/connect', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const snapshot = await cardService.selectAppletExplicit();
    if (snapshot.cardStatus?.dataInitialized) await cardService.assertCardAuthenticRsa('CONNECT');
    const data = await pcscBridge.getReaderStatusSnapshot();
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
router.get('/deck', (req: Request, res: Response) => {
  res.json({
    ok: true,
    data: deckFor(req),
  });
});

router.post(
  '/deck/create-blank',
  requireRole('ADMIN'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (pcscBridge.getMode() !== 'mock')
        throw new SmartCardError('Chỉ có thể thêm phôi vào khay ảo trong chế độ mock.', 409);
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
          deck: deckFor(req),
          readerStatus,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

router.post('/deck/insert/:slotId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (pcscBridge.getMode() !== 'mock')
      throw new SmartCardError('Khay ảo chỉ dùng trong chế độ mock.', 409);
    const { slot } = await pcscBridge.insertSlot(req.params.slotId);

    if (!slot.isBlank) await cardService.assertCardAuthenticRsa('CONNECT', { cardId: slot.cardId });
    const readerStatus = await pcscBridge.getReaderStatusSnapshot(true);
    res.json({
      ok: true,
      message: 'Đã chọn ' + slot.label + (slot.pinLocked ? ' (Thẻ đang bị khoá PIN · 0/3 lượt)' : ''),
      data: {
        slot: deckFor(req).slots.find((s) => s.slotId === slot.slotId),
        deck: deckFor(req),
        readerStatus,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/deck/eject', async (req: Request, res: Response, next: NextFunction) => {
  try {
    pcscBridge.ejectActiveSlot();
    const readerStatus = await pcscBridge.getReaderStatusSnapshot(true);
    res.json({
      ok: true,
      message: 'Đã rút thẻ ra khỏi đầu đọc (Khe đọc trống).',
      data: {
        deck: deckFor(req),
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
          deck: deckFor(req),
          readerStatus,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

// 3. PHÁT HÀNH THẺ MỚI (Đồng bộ nguyên tử Thẻ + SQLite)
router.post('/issue', requireRole('ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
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
});

// 4. Danh sách toàn bộ Thẻ Thành Viên đã lưu trong SQLite (ADMIN)
router.get(
  '/members',
  requireRole('ADMIN'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const members = await prisma.cardMember.findMany({
        omit: { pinHistoryJson: true },
        orderBy: { updatedAt: 'desc' },
      });
      res.json({ ok: true, data: members });
    } catch (err) {
      next(err);
    }
  },
);

// 5. Kiểm tra đối chiếu đồng bộ Thẻ <-> SQLite
router.get('/sync-status', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await cardService.getSyncStatusWithDb();
    res.json({ ok: true, data: status });
  } catch (err) {
    next(err);
  }
});

// 6. QUẢN LÝ PIN
router.post('/pin/verify', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await cardService.verifyPin(req.body?.pin);
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

router.post('/pin/change', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await cardService.changePin(req.body?.oldPin, req.body?.newPin);
    const renewed =
      req.auth?.role === 'USER'
        ? signSessionToken({
            ...req.auth,
            mustChangePin: false,
            displayName: (await cardService.readCardData()).profile.fullName,
          })
        : {};
    res.json({ ...result, ...renewed });
  } catch (err) {
    next(err);
  }
});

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
  },
);

router.post('/pin/logout', requireAuth, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await cardService.logoutPinSession();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// 7. ĐỌC / GHI KHỐI 128-BYTE ĐỒNG BỘ NGUYÊN TỬ VỚI SQLITE
router.get('/data', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await cardService.readCardData();
    res.json({ ok: true, data });
  } catch (err) {
    next(err);
  }
});

router.put('/data', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { pin, ...rawUpdates } = req.body || {};

    const personal = req.auth?.role === 'USER';
    const allowed = ['phone', 'birthDate', 'identityNumber', 'gender', 'themeId', 'design'];
    if (!personal) allowed.push('fullName', 'tier', 'expiryDate', 'status');
    if (Object.keys(rawUpdates).some((k) => !allowed.includes(k))) {
      throw new SmartCardError('Không được sửa trường bảo vệ.', 403, { swHex: '6982' });
    }
    const data = await cardService.updateCardProfile(rawUpdates, pin, personal);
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
router.post('/topup', requireRole('ADMIN'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const simulateDbFailure = req.auth?.role === 'ADMIN' && Boolean(req.body?.simulateDbFailure);
    const result = await cardService.topUpBalance(req.body?.amount, req.body?.pin, simulateDbFailure);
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
  },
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
  },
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
  },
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
  },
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
  },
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
  },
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
  },
);

router.get('/apdu/logs', requireRole('ADMIN'), (req: Request, res: Response) => {
  const limit = Number(req.query.limit || 100);
  res.json({ ok: true, data: pcscBridge.getLogs(limit) });
});

router.delete('/apdu/logs', requireRole('ADMIN'), (_req: Request, res: Response) => {
  pcscBridge.clearLogs();
  res.json({ ok: true, message: 'Đã xóa lịch sử nhật ký APDU.' });
});

router.get('/next-id', requireRole('ADMIN'), async (_req, res, next) => {
  try {
    res.json({ ok: true, data: await cardService.generateNextCardIdFromDb() });
  } catch (e) {
    next(e);
  }
});
router.get('/avatar', requireAuth, async (req, res, next) => {
  try {
    res.json({ ok: true, data: await cardService.readAvatar(req.auth?.role === 'ADMIN') });
  } catch (e) {
    next(e);
  }
});
router.put('/avatar', requireRole('ADMIN'), async (req, res, next) => {
  try {
    res.json({ ok: true, data: await cardService.updateAvatar(req.body.avatar) });
  } catch (e) {
    next(e);
  }
});
router.get('/crypto/avatar-eeprom', requireRole('ADMIN'), async (_req, res, next) => {
  try {
    res.json({ ok: true, data: await cardService.inspectAvatar() });
  } catch (e) {
    next(e);
  }
});
router.get('/my-transactions', requireAuth, async (_req, res, next) => {
  try {
    const cardId = await cardService.activeId();
    const data = await prisma.cardTransaction.findMany({
      where: { cardId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ ok: true, data });
  } catch (e) {
    next(e);
  }
});

export default router;
