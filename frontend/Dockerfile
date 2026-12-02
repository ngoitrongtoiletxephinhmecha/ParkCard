# syntax=docker/dockerfile:1
# Build context = thư mục gốc monorepo
#   docker build -f frontend/Dockerfile .

# ---------- Stage 1: build Vite ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci --workspace frontend --include-workspace-root=false --no-audit --no-fund

COPY frontend frontend
# Gọi API qua cùng origin (/api) — nginx sẽ reverse proxy sang backend
ENV VITE_API_URL=/api
RUN npm run build --workspace frontend

# ---------- Stage 2: nginx phục vụ static ----------
FROM nginx:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
