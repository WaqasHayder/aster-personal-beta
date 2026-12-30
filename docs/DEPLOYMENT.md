# Aster AI — Production Deployment, Backup & Rollback Guide

This guide covers deploying **Aster AI** to a custom HTTPS domain with a persistent database, persistent file storage, encrypted credentials, health checks, and safe rollback procedures.

> **Important Architecture Rule:** Do **not** deploy Aster AI with SQLite or local disk uploads on ephemeral serverless platforms (such as standard Vercel Functions). Serverless filesystems reset on cold starts and deployments, which would permanently wipe user accounts, conversations, encrypted provider configs, and uploaded files. Always run Aster AI on a **persistent Node.js container/VM** paired with **Managed PostgreSQL** (or a persistent block volume).

---

## 1. Hosting Options (No-Cost & Low-Cost Viable Plans)

| Option | Monthly Cost | Database & Uploads | Custom Domain HTTPS | Trade-offs |
|---|---|---|---|---|
| **Option A (Recommended Low-Cost Managed): Railway or Render Web Service + Managed Postgres + Persistent Volume** | ~\$5–\$7 / mo | Managed PostgreSQL + mounted `/data/uploads` volume | Automatic Let's Encrypt TLS | Zero server maintenance, git-push deploys, built-in health checks (`/api/health`), instant rollbacks. |
| **Option B (True \$0 / mo Free Tier): Oracle Cloud Always Free ARM VM + Docker Compose + Caddy** | **\$0 / mo** | Self-hosted PostgreSQL 16 + 200 GB persistent block volume (`docker-compose.prod.yml`) | Automatic Let's Encrypt TLS via Caddy | Full control, no cold starts, generous 4 OCPU / 24 GB RAM; requires basic Linux SSH maintenance and card verification on signup. |
| **Option C (Low-Cost VPS): Hetzner Cloud / DigitalOcean Droplet + Docker Compose + Caddy** | ~\$4–\$6 / mo | PostgreSQL 16 + persistent disk (`docker-compose.prod.yml`) | Automatic Let's Encrypt TLS via Caddy | Predictable flat pricing, fast persistent NVMe storage, straightforward `pg_dump` backups. |

*(Why not Render Free / Fly Free alone? Free web tiers sleep after inactivity and do not include free persistent volumes for `/data/uploads`.)*

---

## 2. Production Environment Variables

Configure these in your host's secret manager or `.env.prod` (never commit secrets to Git):

- **`NODE_ENV`**: `production`
- **`DATABASE_URL`**: Managed PostgreSQL connection string (`postgresql://...`)
- **`SESSION_SECRET`**: 64-char random hex (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
- **`ENCRYPTION_SECRET`**: Separate 64-char random hex — **back this up in a password manager!** Losing it makes stored encrypted AI provider keys unreadable.
- **`NEXT_PUBLIC_APP_URL`**: Exact custom domain origin, e.g. `https://aster.yourdomain.com` (no trailing slash). Used to construct secure OAuth callback URLs behind reverse proxies.
- **`STORAGE_ROOT`**: Persistent volume mount path, e.g. `/data/uploads`.
- **`COOKIE_SECURE`**: `true` (default in production).
- **`MAX_UPLOAD_SIZE_MB`**: `20` (match your reverse proxy `client_max_body_size` / request body limit).
- **Optional OAuth**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID`.
  - Register exact callback URLs:
    - `https://<your-domain>/api/auth/oauth/google/callback`
    - `https://<your-domain>/api/auth/oauth/microsoft/callback`
- **Optional Web Research**: `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY`.

---

## 3. Deploying with Docker Compose + Caddy (Options B & C)

1. Push the repository to a **private** Git repository (verify `.env`, `prisma/dev.db`, and `storage/uploads` are ignored by `.gitignore`).
2. On your server, clone the repo and create `.env.prod` from `.env.example` with fresh random secrets.
3. Build and start the stack:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
   ```
4. Apply the PostgreSQL schema and seed default app settings:
   ```bash
   docker compose -f docker-compose.prod.yml exec app npx prisma db push --schema=prisma/schema.postgresql.prisma
   docker compose -f docker-compose.prod.yml exec app npx tsx prisma/seed.ts
   ```
5. Verify health before DNS cutover:
   ```bash
   curl -fsS http://127.0.0.1:3000/api/health
   # Expected: {"status":"ok","checks":{"database":"ok","storage":"ok"},...}
   ```
6. Configure Caddy on the host (`/etc/caddy/Caddyfile`) for automatic HTTPS:
   ```caddy
   aster.yourdomain.com {
     reverse_proxy 127.0.0.1:3000
   }
   ```
7. Register your owner account at `https://aster.yourdomain.com/auth/sign-up`, then promote **only** your owner account to `ADMIN` via the server-side CLI:
   ```bash
   docker compose -f docker-compose.prod.yml exec app npm run admin:promote -- --email your-owner@email.com --verify-email
   ```

---

## 4. Managing AI Providers & Rotating Temporary Colab Tunnels

- Never hardcode provider API keys or Colab tunnel URLs in code or `.env`.
- Sign in as `ADMIN` and open **`https://<your-domain>/admin?tab=providers`**.
- **Permanent cloud providers** (Google Gemini, OpenAI, Anthropic, DeepSeek): Enter API key → **Test Connection** → import models.
- **Temporary Aster V3 (Colab) tunnel**: Whenever your Colab runtime restarts and issues a new `https://<tunnel>.gradio.live` origin and rotated secret path token:
  1. Open **Management → Providers → Edit Aster V3 (Colab)**.
  2. Update **Tunnel Origin** and **Secret Path Token**.
  3. Click **Save changes**, then **Test Connection** to re-verify protocol v3.

---

## 5. Backups, Migrations & Rollback

### Automated Daily Backup (PostgreSQL + Uploads)
```bash
# Database dump
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U aster aster | gzip > /backups/aster-db-$(date +%F).sql.gz

# Persistent uploads archive
docker run --rm -v aster_uploads:/data:ro -v /backups:/backup alpine \
  tar czf /backup/aster-uploads-$(date +%F).tar.gz -C /data .
```

### Safe Release & Migration Workflow
1. Take a pre-deploy database backup (`pg_dump`).
2. Pull new code and build a tagged image (`docker compose -f docker-compose.prod.yml build`).
3. Apply additive schema changes (`prisma db push` or `prisma migrate deploy`).
4. Recreate the `app` container (`docker compose -f docker-compose.prod.yml up -d app`) and verify `GET /api/health` returns `200 OK`.

### Rollback Procedure
1. Check out the previous known-good Git commit or image tag and restart `app`.
2. If a schema change broke compatibility, restore the pre-deploy dump:
   ```bash
   gunzip -c /backups/aster-db-YYYY-MM-DD.sql.gz | \
     docker compose -f docker-compose.prod.yml exec -T postgres psql -U aster aster
   ```
3. Verify `GET /api/health`, sign-in, and existing conversations.

---

## 6. Rate Limiting & Operational Notes
- Built-in sliding-window rate limiting (`src/lib/rate-limit.ts`) protects auth, chat streaming, and image generation per single Node.js instance.
- If you later scale horizontally to multiple replicas, move rate-limit counters to Redis (e.g., Upstash Redis) and uploads to S3 / Cloudflare R2.
- Never run `COOKIE_SECURE=false` on a public domain.
