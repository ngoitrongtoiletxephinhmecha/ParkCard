# syntax=docker/dockerfile:1
# Build context = thư mục gốc monorepo (npm workspaces dùng chung package-lock.json)
#   docker build -f backend/Dockerfile .

# ---------- Stage 1: build TypeScript + Prisma Client ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
# `smartcard` là optionalDependency (PC/SC native) — lỗi build của nó được npm bỏ qua
RUN npm ci --workspace backend --include-workspace-root=false --no-audit --no-fund

COPY backend backend
RUN mkdir -p backend/node_modules \
  && cd backend && /app/node_modules/.bin/prisma generate \
  && /app/node_modules/.bin/tsc -p tsconfig.json

# ---------- Stage 2: runtime ----------
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates wget \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
  PORT=3001 \
  CARD_MODE=mock \
  DATABASE_URL=file:/data/parksmart.db \
  PRISMA_TEST_DB_URL=file:/data/parksmart.db

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/backend/node_modules ./backend/node_modules
COPY --from=build /app/backend/package.json ./backend/package.json
COPY --from=build /app/backend/prisma/schema.prisma ./backend/prisma/schema.prisma
COPY --from=build /app/backend/dist ./backend/dist
COPY backend/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
  && mkdir -p /data && chown -R node:node /data /app

USER node
WORKDIR /app/backend
VOLUME ["/data"]
EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3001/api/health >/dev/null || exit 1

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/server.js"]
