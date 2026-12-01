import crypto from 'node:crypto';
import { NextFunction, Request, Response, Router } from 'express';
import { prisma } from '../db/prisma';
import { hashAdminPassword } from '../db/seed';
import { requireAuth, signSessionToken } from '../middleware/auth.middleware';
import { cardService, SmartCardError } from '../services/card.service';
import { pcscBridge } from '../smartcard/pcscBridge';

const router = Router();

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * 1. Đăng nhập cổng Quản trị viên (ADMIN) xác thực từ bảng AdminAccount trong SQLite
 */
router.post('/admin-login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    const adminRecord = await prisma.adminAccount.findUnique({
      where: { username },
    });

    const inputHash = hashAdminPassword(password);
    const validDb =
      adminRecord && safeStringEqual(inputHash, adminRecord.passwordHash);

    if (!validDb) {
      res.status(401).json({
        ok: false,
        message: 'Sai tên đăng nhập hoặc mật khẩu Quản trị viên!',
      });
      return;
    }

    const { token, session } = signSessionToken({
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
  } catch (err) {
    next(err);
  }
});

/**
 * 2. Đăng nhập Kiosk Du Khách (USER) bằng Thẻ + Mã PIN + Xác thực RSA-1024 với khóa lưu trong SQLite
 */
router.post('/user-card-login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pin = String(req.body?.pin || '').trim();
    const snap = await pcscBridge.getReaderStatusSnapshot(true);

    if (!snap.cardPresent) {
      throw new SmartCardError(
        snap.lastError || 'Chưa phát hiện thẻ trên đầu đọc. Vui lòng đặt thẻ lên đầu đọc trước!',
        400
      );
    }

    if (!snap.cardStatus?.pinInitialized || !snap.cardStatus?.dataInitialized) {
      throw new SmartCardError(
        'Thẻ này là thẻ trắng chưa phát hành dữ liệu. Vui lòng liên hệ Quầy Admin để phát hành thẻ!',
        400
      );
    }

    const verifyResult = await cardService.verifyPin(pin);
    const profile = verifyResult.cardData?.profile;
    const cardId = profile?.cardId || snap.publicPeek?.cardId || 'UNKNOWN-CARD';
    const fullName = profile?.fullName || 'Du Khách ParkSmart';

    let rsaAuthReport = null;
    if (verifyResult.cardStatus?.rsaReady) {
      rsaAuthReport = await cardService.verifyCardAuthenticityRsa();
      if (!rsaAuthReport.authentic) {
        throw new SmartCardError(
          `Từ chối đăng nhập Kiosk: ${rsaAuthReport.verdictMessage}`,
          403
        );
      }
    }

    const { token, session } = signSessionToken({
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
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req: Request, res: Response) => {
  res.json({
    ok: true,
    session: req.auth,
  });
});

router.post('/logout', async (_req: Request, res: Response) => {
  try {
    await cardService.logoutPinSession();
  } catch {
    // Ignore if card already removed
  }
  res.json({
    ok: true,
    message: 'Đã đăng xuất và khóa phiên bảo mật PIN trên thẻ.',
  });
});

export default router;
