# ==============================================================================
# Aster AI — Production Multi-Stage Dockerfile (Node.js 22 + Prisma + Next.js)
# Supports Managed PostgreSQL (default: DB_PROVIDER=postgresql) or Persistent-Volume SQLite
# ==============================================================================

FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# --- 1. Dependencies ---
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# --- 2. Build ---
FROM base AS builder
ARG DB_PROVIDER=postgresql
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_STANDALONE=true
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Select PostgreSQL schema by default for production builds (never ephemeral SQLite on serverless)
RUN if [ "$DB_PROVIDER" = "postgresql" ]; then \
      cp prisma/schema.postgresql.prisma prisma/schema.prisma; \
    fi \
 && npx prisma generate \
 && npm run build

# --- 3. Production Runner ---
FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV STORAGE_ROOT="/data/uploads"

RUN addgroup --system --gid 1001 aster \
 && adduser --system --uid 1001 aster \
 && mkdir -p /data/uploads \
 && chown -R aster:aster /data

COPY --from=builder --chown=aster:aster /app/.next/standalone ./
COPY --from=builder --chown=aster:aster /app/.next/static ./.next/static
COPY --from=builder --chown=aster:aster /app/public ./public
COPY --from=builder --chown=aster:aster /app/prisma ./prisma
COPY --from=builder --chown=aster:aster /app/scripts ./scripts
COPY --from=deps --chown=aster:aster /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=deps --chown=aster:aster /app/node_modules/.prisma ./node_modules/.prisma

USER aster
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
