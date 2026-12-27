# syntax=docker/dockerfile:1
# Multi-stage build — SvelteKit z adapter-node dla ClickHouse (bez SQLite)

FROM node:26.15.1-alpine AS base

# ===== deps =====
FROM base AS deps
WORKDIR /app
COPY package.json ./
RUN npm install --include=dev --ignore-scripts

# ===== builder =====
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Przepisz pliki API tak, by w obrazie produkcyjnym nie importowały natywnego modułu sqlite3
RUN find src/routes/api -name '+server.js' -exec sed -i "s|import sqlite3 from 'sqlite3';||g" {} +

# Zainstaluj adapter-node i podmień adapter-auto w vite.config.js
RUN npm install --save-dev @sveltejs/adapter-node@^5.2.0 --legacy-peer-deps && \
    sed -i "s|import adapter from '@sveltejs/adapter-auto'|import adapter from '@sveltejs/adapter-node'|g" vite.config.js

ENV NODE_ENV=production
RUN npm run build

# ===== runner =====
FROM node:26.15.1-alpine AS runner
WORKDIR /app

# Skopiuj zbudowaną aplikację i node_modules
COPY --from=builder /app/build ./build
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules

# Konfiguracja
ENV WINDOW_TRACKER_BACKEND=clickhouse
# CLICKHOUSE_URL / CLICKHOUSE_USER / CLICKHOUSE_PASSWORD podaje compose instancji apps
# (infra/instances/apps) — w obrazie nie ma adresu ani konta.
ENV CLICKHOUSE_DB=brain_events
ENV PORT=3003
ENV HOST=0.0.0.0

EXPOSE 3003

# Healthcheck: strona startowa (base /tracker), dane dociąga przeglądarka.
# busybox wget z obrazu alpine; PORT bierzemy z env, bo compose go nadpisuje.
# Ukośnik na końcu: bez niego SvelteKit odpowiada 308 → /tracker/. busybox wget
# idzie za przekierowaniem i tu trafia na 200, ale healthcheck ma mierzyć tę trasę.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q --spider "http://127.0.0.1:${PORT}/tracker/" || exit 1
CMD ["node", "build"]

# Wersja kodu w zgłoszeniach Bugsinka (SHA commita z CI); lokalny build = unknown.
ARG GIT_SHA=unknown
ENV SENTRY_RELEASE=${GIT_SHA}
