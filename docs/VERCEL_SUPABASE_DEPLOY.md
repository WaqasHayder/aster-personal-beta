# Aster AI — Card-Free Personal/Hobby Beta Deployment (Vercel Hobby + Supabase Free)

- **Target Hostname**: `aster.alnooralabyathdeliveryservices.com`
- **Untouched Hostnames**: `ai.alnooralabyathdeliveryservices.com` and apex `alnooralabyathdeliveryservices.com` (**DO NOT MODIFY**)
- **Cost**: **\$0 / month** — **no credit card required**
- **Local & Oracle Compatibility**: Local SQLite (`prisma/schema.prisma`) + local disk (`storage/uploads`) and Oracle Docker Compose remain fully intact.

---

## 1. Account, Repository & Manual Sign-In Requirements

No cloud accounts, repositories, or DNS records have been modified. To deploy, you will need to manually sign in to three free, card-free services:

1. **GitHub (Free, no card)**: Create a **Private** repository (never public) and push this repo (`.gitignore` already excludes `.env`, `.env.prod`, `prisma/dev.db`, `storage/uploads/`, `.vercel/`).
2. **Supabase Free (Free, no card)**: Sign in with GitHub or email at `https://supabase.com` and create 1 free project.
3. **Vercel Hobby (Free, no card)**: Sign in with GitHub at `https://vercel.com` and import your private GitHub repository.

### Honest Free-Tier Restrictions & Quota Safeguards
- **Vercel Hobby Policy**: Strictly for **personal / non-commercial hobby beta** projects (no paid commercial production usage without upgrading later).
- **Vercel Streaming Limit**: `src/app/api/chat/stream/route.ts` explicitly sets `export const maxDuration = 300;` (300s max with Fluid Compute) and supports `AbortSignal` cancellation.
- **Vercel 4.5 MB Upload Body Limit**: Handled automatically — files > 3.5 MB use `POST /api/files/presign` → direct `PUT` to a short-lived signed Supabase Storage URL → `POST /api/files/complete` (server verifies object ownership & size metadata before saving DB record).
- **Supabase Free Quotas**: 500 MB PostgreSQL database, 1 GB Private Storage, 5 GB egress/month. **Inactivity pause**: Supabase Free projects pause after **7 days of zero DB activity** (one click to resume in dashboard).
- **Serverless Rate Limiting**: Built-in sliding-window rate limiting runs per warm Fluid Compute instance; if you later see high public traffic, keep registration restricted or add free Upstash Redis.

---

## 2. Step-by-Step Supabase Free Setup

1. Create a new Supabase project (choose the region closest to your users).
2. **Get Connection Strings** (*Project Settings → Database → Connection string*):
   - **Transaction Pooler (port `6543`)** → use as **`DATABASE_URL`** (append `?pgbouncer=true&sslmode=require`).
   - **Session / Direct Connection (port `5432`)** → use as **`DIRECT_URL`** (used by Prisma schema push & migrations).
3. **Create Private Storage Bucket** (*Storage → New bucket*):
   - Bucket name: **`aster-private`**
   - **Public bucket**: **OFF (Private)** — do NOT enable public access.
   - Leave RLS enabled with no public read/write policies (Aster accesses objects exclusively server-side using `SUPABASE_SERVICE_ROLE_KEY` or short-lived signed URLs after verifying `userId` ownership).
4. **Push Schema & Seed** from your local terminal (using your Supabase `DIRECT_URL` only in that shell command — never commit it):
   ```powershell
   $env:DATABASE_URL="<YOUR_SUPABASE_POOLER_URL>"
   $env:DIRECT_URL="<YOUR_SUPABASE_DIRECT_URL>"
   npx prisma db push --schema=prisma/schema.postgresql.prisma
   npx tsx prisma/seed.ts
   Remove-Item Env:DATABASE_URL, Env:DIRECT_URL
   ```

---

## 3. Step-by-Step Vercel Hobby Setup (Temporary URL First)

1. Import your **private** GitHub repository in Vercel. (`vercel.json` automatically configures `"buildCommand": "npm run build:vercel"`, which switches to `prisma/schema.postgresql.prisma`, runs `prisma generate`, and runs `next build`.)
2. Set these **Environment Variables** in *Vercel Project → Settings → Environment Variables* (Production):

   | Variable Name | Purpose |
   |---|---|
   | `DATABASE_URL` | Supabase Transaction Pooler URL (`port 6543`, `?pgbouncer=true&sslmode=require`) |
   | `DIRECT_URL` | Supabase Direct/Session URL (`port 5432`, `?sslmode=require`) |
   | `SESSION_SECRET` | Fresh 64-char random hex (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
   | `ENCRYPTION_SECRET` | Separate 64-char random hex (**back up in password manager!**) |
   | `NEXT_PUBLIC_APP_URL` | Initially `https://<your-project>.vercel.app`, then `https://aster.alnooralabyathdeliveryservices.com` on cutover |
   | `STORAGE_BACKEND` | `supabase` |
   | `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase Project Settings → API → `service_role` secret (server-only, never `NEXT_PUBLIC_`) |
   | `SUPABASE_STORAGE_BUCKET` | `aster-private` |
   | `MAX_UPLOAD_SIZE_MB` | `20` |

3. Deploy to the temporary `https://<your-project>.vercel.app` URL first.
4. **Mandatory Pre-Cutover Health Check**:
   ```bash
   curl -fsS https://<your-project>.vercel.app/api/health
   # Must return HTTP 200:
   # {"status":"ok","checks":{"database":"ok","storage":"ok","storageBackend":"supabase"},...}
   ```
   **Do NOT change DNS until this check returns `200 OK` with both `database: "ok"` and `storage: "ok"`.**

---

## 4. Custom Domain Cutover (`aster.alnooralabyathdeliveryservices.com` ONLY)

1. In *Vercel Project → Settings → Domains*, add **`aster.alnooralabyathdeliveryservices.com`**.
2. In your DNS panel for `alnooralabyathdeliveryservices.com`, add **ONLY ONE new record**:

   | Type | Name / Host | Value / Target | TTL |
   |---|---|---|---|
   | `CNAME` | `aster` | `cname.vercel-dns.com` | `300` |

   *(Do **NOT** modify `ai.alnooralabyathdeliveryservices.com` or the apex `@` record.)*
3. Update `NEXT_PUBLIC_APP_URL` in Vercel to `https://aster.alnooralabyathdeliveryservices.com` and redeploy.
4. Verify `https://aster.alnooralabyathdeliveryservices.com/api/health` returns `200 OK`.

---

## 5. Owner Admin Promotion & Provider Setup

1. Register your owner account at `https://aster.alnooralabyathdeliveryservices.com/auth/sign-up`.
2. Promote **only** your owner account to `ADMIN` from your local shell pointing at Supabase `DIRECT_URL`:
   ```powershell
   $env:DATABASE_URL="<YOUR_SUPABASE_DIRECT_URL>"
   npx tsx scripts/promote-admin.ts --email your-owner@email.com --verify-email
   Remove-Item Env:DATABASE_URL
   ```
3. Sign in and open `https://aster.alnooralabyathdeliveryservices.com/admin?tab=providers` to configure **Google Gemini** and any rotated **Aster V3 (Colab)** tunnel securely.

---

## 6. Backups & Instant Rollback
- **Database Backup**: Run `pg_dump "<YOUR_SUPABASE_DIRECT_URL>" | gzip > aster-backup-$(date +%F).sql.gz` periodically (or before schema changes).
- **App Rollback**: In *Vercel → Deployments*, click **Instant Rollback** on any previous healthy deployment (takes ~2 seconds).
- **Full Cutover Abort**: Remove the `aster` CNAME record — `ai.alnooralabyathdeliveryservices.com` and apex are completely unaffected.
