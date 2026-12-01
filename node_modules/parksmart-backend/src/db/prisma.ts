import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const defaultDbFile = path.resolve(__dirname, '../../prisma/parksmart.db').replace(/\\/g, '/');
const resolvedDbUrl =
  process.env.PRISMA_TEST_DB_URL || `file:${defaultDbFile}`;

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = resolvedDbUrl;
}

export const prisma = new PrismaClient({
  datasources: {
    db: {
      url: resolvedDbUrl,
    },
  },
});
