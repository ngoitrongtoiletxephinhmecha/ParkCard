import dotenv from 'dotenv';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(__dirname,'../../.env.local') });
dotenv.config({ path: path.resolve(__dirname,'../../.env') });
const defaultDbFile = path.resolve(__dirname, '../../prisma/parksmart.db').replace(/\\/g, '/');
const resolvedDbUrl =
  process.env.PRISMA_TEST_DB_URL || process.env.DATABASE_URL || `file:${defaultDbFile}`;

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
