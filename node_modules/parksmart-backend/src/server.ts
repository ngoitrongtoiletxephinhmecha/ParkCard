import path from 'node:path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import { prisma } from './db/prisma';
import { ensureDatabaseSeeded } from './db/seed';
import { requireRole } from './middleware/auth.middleware';
import adminRoutes from './routes/admin.routes';
import authRoutes from './routes/auth.routes';
import cardRoutes from './routes/card.routes';
import gameRoutes from './routes/game.routes';
import visitorRoutes from './routes/visitor.routes';
import { cardService, SmartCardError } from './services/card.service';
import { APPLET_AID_HEX, PACKAGE_AID_HEX } from './smartcard/apduBuilder';
import { pcscBridge } from './smartcard/pcscBridge';

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', async (_req: Request, res: Response) => {
  const [reader, memberCount, txCount] = await Promise.all([
    pcscBridge.getReaderStatusSnapshot(true),
    prisma.cardMember.count(),
    prisma.cardTransaction.count(),
  ]);
  res.json({
    ok: true,
    service: 'ParkSmart Local Backend Bridge (SQLite + Prisma Atomic Sync)',
    milestone: 3,
    database: 'SQLite (Prisma ORM)',
    dbStats: { memberCount, txCount },
    packageAid: PACKAGE_AID_HEX,
    appletAid: APPLET_AID_HEX,
    cardMode: pcscBridge.getMode(),
    reader,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/card', cardRoutes);
app.use('/api/games', gameRoutes);
app.use('/api/visitor', visitorRoutes);
app.use('/api/admin', requireRole('ADMIN'), adminRoutes);

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof SmartCardError) {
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
  await ensureDatabaseSeeded();
  await cardService.initializeDeckFromDatabase();

  app.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(
      `[ParkSmart Bridge Mốc 3] http://localhost:${PORT} | DB=SQLite/Prisma | CARD_MODE=${pcscBridge
        .getMode()
        .toUpperCase()} | AID=${APPLET_AID_HEX}`
    );
  });
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[ParkSmart Bootstrap Failed]:', err);
  process.exit(1);
});
