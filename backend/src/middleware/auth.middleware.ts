import { pcscBridge } from '../smartcard/pcscBridge';
import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';

export type UserRole = 'ADMIN' | 'USER';

export interface AuthSessionPayload {
  role: UserRole;
  subject: string;
  displayName: string;
  cardId?: string;
  mustChangePin?: boolean;
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthSessionPayload;
    }
  }
}

const AUTH_SECRET =
  process.env.AUTH_SECRET && !process.env.AUTH_SECRET.startsWith('parksmart-local-')
    ? process.env.AUTH_SECRET
    : crypto.randomBytes(32);
const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 giờ

export function signSessionToken(payload: Omit<AuthSessionPayload, 'exp'>): {
  token: string;
  session: AuthSessionPayload;
} {
  const fullPayload: AuthSessionPayload = {
    ...payload,
    exp: Math.floor((Date.now() + SESSION_TTL_MS) / 1000),
  };
  const bodyB64 = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(header + '.' + bodyB64)
    .digest('base64url');
  return {
    token: `${header}.${bodyB64}.${sig}`,
    session: fullPayload,
  };
}

export function verifySessionToken(token: string): AuthSessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [prefix, bodyB64, sig, ...extra] = token.split('.');
  if (prefix !== header || extra.length) return null;
  if (!bodyB64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(header + '.' + bodyB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as AuthSessionPayload;
    if (!parsed.exp || parsed.exp * 1000 <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

/**
 * Yêu cầu người dùng đã đăng nhập (bằng thẻ USER hoặc tài khoản ADMIN)
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const session = token ? verifySessionToken(token) : null;
  if (!session) {
    res.status(401).json({
      ok: false,
      message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
    });
    return;
  }
  req.auth = session;
  if (
    session.role === 'USER' &&
    !['/api/auth/me', '/api/auth/logout', '/api/card/reader-status'].includes(
      req.originalUrl.split('?')[0],
    )
  ) {
    try {
      const change = req.originalUrl.split('?')[0] === '/api/card/pin/change';
      const snap = await pcscBridge.getReaderStatusSnapshot();
      if (!change && (session.mustChangePin || snap.cardStatus?.mustChangePin)) {
        res
          .status(403)
          .json({
            ok: false,
            code: 'MUST_CHANGE_PIN',
            message: 'Bạn cần đổi mã PIN trước khi tiếp tục.',
          });
        return;
      }
      const verifying = req.originalUrl.split('?')[0] === '/api/card/pin/verify';
      if (
        !session.cardId ||
        session.cardId !== snap.publicPeek?.cardId ||
        (!change && !verifying && !snap.cardStatus?.pinValidated)
      ) {
        res
          .status(403)
          .json({ ok: false, message: 'Thẻ đã thay đổi hoặc đã khóa. Vui lòng đăng nhập lại.' });
        return;
      }
    } catch (e) {
      next(e);
      return;
    }
  }
  next();
}

/**
 * Ràng buộc đúng vai trò được phép gọi API (ví dụ chỉ ADMIN mới được phát hành/mở khóa PUK/xóa thẻ)
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({
        ok: false,
        message: 'Vui lòng đăng nhập để thực hiện thao tác này.',
      });
      return;
    }
    if (!allowedRoles.includes(session.role)) {
      res.status(403).json({
        ok: false,
        message: `Từ chối truy cập (403 Forbidden): Chức năng này chỉ dành cho quyền ${allowedRoles.join(
          ' / ',
        )}.`,
      });
      return;
    }
    void requireAuth(req, res, next);
  };
}
