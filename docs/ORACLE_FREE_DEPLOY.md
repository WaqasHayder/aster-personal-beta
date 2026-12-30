# Aster AI — Free Oracle Cloud Always Free ARM64 Deployment Runbook

- **Target Hostname**: `aster.alnooralabyathdeliveryservices.com`
- **Untouched Hostnames**: `ai.alnooralabyathdeliveryservices.com` and apex `alnooralabyathdeliveryservices.com` (**DO NOT MODIFY**)
- **Cost**: **\$0 / month** (Oracle Cloud Always Free `VM.Standard.A1.Flex` ARM64)
- **Auth**: Default email/password authentication (OAuth optional later)
- **Database & Storage**: Persistent PostgreSQL 16 + Persistent `/data/uploads` Docker volume (no ephemeral SQLite)

---

## 0. Manual Prerequisite / Blocker (Action Required From Owner)

No local Oracle Cloud (`oci`) CLI profile or provisioned VM was found on this machine. Because Oracle Cloud Always Free signup requires personal identity verification and payment-card verification (zero charge on Always Free resources), **you must complete account signup and VM creation manually in the Oracle Cloud Console** before deployment can run:

1. Sign up for **Oracle Cloud Free Tier** (`https://www.oracle.com/cloud/free/`) — stay strictly on the **Always Free** tier (do **not** upgrade to Pay-As-You-Go unless you choose to).
2. Create one Compute Instance with **Always Free–eligible** settings only:
   - **Image**: Ubuntu 22.04 or 24.04 Minimal (`aarch64` / ARM64)
   - **Shape**: `VM.Standard.A1.Flex` (Ampere ARM64) — e.g. **2 OCPU, 12 GB RAM** (Always Free allows up to 4 OCPU / 24 GB RAM total)
   - **Boot Volume**: **50–100 GB** (Always Free includes 200 GB total block storage)
   - **Networking**: Assign a **Public IPv4 address**
   - **SSH Key**: Save your generated private key securely on your PC
3. In **Networking → Virtual Cloud Networks → Your VCN → Public Subnet → Default Security List → Ingress Rules**, add:
   - Source `0.0.0.0/0`, TCP Destination Port **`80`** (HTTP / Let's Encrypt ACME challenge)
   - Source `0.0.0.0/0`, TCP Destination Port **`443`** (HTTPS)
   *(Keep port `22` open for SSH; do **not** expose port `3000` or `5432` publicly.)*

---

## 1. ARM64 Compatibility Verification

This repository is verified ARM64 (`linux/arm64`) compatible:
- Base image: `node:22-bookworm-slim` (official `linux/arm64` multi-arch)
- Database image: `postgres:16-alpine` (official `linux/arm64` multi-arch)
- Prisma engine: `prisma/schema.postgresql.prisma` includes `binaryTargets = ["native", "linux-arm64-openssl-3.0.x"]`
- Native dependencies: Zero x86-only native modules (password hashing uses Node built-in `crypto.scryptSync`).

---

## 2. Bootstrap the VM & Transfer Code Safely

SSH into your new Oracle ARM VM:
```bash
ssh -i /path/to/oracle-key.pem ubuntu@<VM_PUBLIC_IP>
```

1. Push this repo to a **private** Git repository (verify `.env`, `prisma/dev.db`, and `storage/uploads` are NOT committed), then clone onto the VM:
   ```bash
   sudo mkdir -p /opt/aster-ai && sudo chown -R "$USER:$USER" /opt/aster-ai
   git clone <your-private-repo-url> /opt/aster-ai
   cd /opt/aster-ai
   chmod +x deploy/oracle-arm/*.sh
   ./deploy/oracle-arm/bootstrap-vm.sh
   newgrp docker
   ```

2. **Create `.env.prod` directly on the VM** (never copy local `.env`, never commit secrets):
   ```bash
   cd /opt/aster-ai
   umask 077
   cat > .env.prod <<EOF
   POSTGRES_PASSWORD=$(openssl rand -hex 24)
   SESSION_SECRET=$(openssl rand -hex 32)
   ENCRYPTION_SECRET=$(openssl rand -hex 32)
   NEXT_PUBLIC_APP_URL=https://aster.alnooralabyathdeliveryservices.com
   MAX_UPLOAD_SIZE_MB=20
   EOF
   chmod 600 .env.prod
   ```
   > **Back up `ENCRYPTION_SECRET`** in your password manager! It encrypts all stored AI provider API keys and Aster V3 (Colab) secret path tokens.

---

## 3. Build, Initialize PostgreSQL & Verify Health BEFORE DNS Cutover

1. Build and start PostgreSQL + Aster AI (bound only to `127.0.0.1:3000`):
   ```bash
   cd /opt/aster-ai
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
   ```

2. Push the PostgreSQL schema and seed default app settings:
   ```bash
   docker compose -f docker-compose.prod.yml exec app \
     npx prisma db push --schema=prisma/schema.postgresql.prisma
   docker compose -f docker-compose.prod.yml exec app \
     npx tsx prisma/seed.ts
   ```

3. **Mandatory Pre-Cutover Health Check** (must return HTTP `200` and `"status":"ok"`):
   ```bash
   curl -fsS http://127.0.0.1:3000/api/health
   # Expected: {"status":"ok","checks":{"database":"ok","storage":"ok"},...}
   ```
   **Do NOT add the DNS record until this check passes.**

---

## 4. Configure Caddy (Automatic HTTPS) & Add the Single New DNS Record

1. Install the Caddyfile on the VM:
   ```bash
   sudo cp /opt/aster-ai/deploy/oracle-arm/Caddyfile /etc/caddy/Caddyfile
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```

2. In your DNS provider for `alnooralabyathdeliveryservices.com`, add **ONLY ONE new record**:

   | Type | Name / Host | Value / Target | TTL | Proxy (if Cloudflare) |
   |---|---|---|---|---|
   | `A` | `aster` | `<VM_PUBLIC_IP>` | `300` (5 min) | DNS Only (grey cloud) during initial Let's Encrypt issuance; can enable Full (Strict) after TLS verifies |

   **DO NOT touch** the existing `ai` record (`ai.alnooralabyathdeliveryservices.com`) or the apex `@` record (`alnooralabyathdeliveryservices.com`).

3. Verify live HTTPS & health check:
   ```bash
   curl -fsS https://aster.alnooralabyathdeliveryservices.com/api/health
   ```

---

## 5. Owner Admin Promotion & AI Provider Configuration

1. Visit `https://aster.alnooralabyathdeliveryservices.com/auth/sign-up` and register your owner account (public registration always creates a standard `USER`).
2. On the VM, promote **only** your owner account to `ADMIN`:
   ```bash
   cd /opt/aster-ai
   docker compose -f docker-compose.prod.yml exec app \
     npm run admin:promote -- --email your-owner@email.com --verify-email
   ```
3. Sign in and open `https://aster.alnooralabyathdeliveryservices.com/admin?tab=providers`:
   - Configure **Google Gemini** (or any permanent cloud provider) and click **Test Connection** → import models.
   - Optionally configure **Aster V3 (Colab)** with your active rotated tunnel origin and secret path token (easily rotated anytime in `/admin` without redeploying).

---

## 6. Automated Backups, Restore & Zero-Impact Rollback

### Enable Daily 03:00 UTC Backups
```bash
(crontab -l 2>/dev/null; echo "0 3 * * * /opt/aster-ai/deploy/oracle-arm/backup.sh >> /var/log/aster-backup.log 2>&1") | crontab -
```

### Restore From Backup
```bash
/opt/aster-ai/deploy/oracle-arm/restore.sh \
  /var/backups/aster-ai/aster-db-YYYY-MM-DD_HHMMSS.sql.gz \
  /var/backups/aster-ai/aster-uploads-YYYY-MM-DD_HHMMSS.tar.gz
```

### Instant Rollback (Zero Impact on Existing Site)
- Because `aster.alnooralabyathdeliveryservices.com` is an isolated new subdomain, rolling back never affects `ai.alnooralabyathdeliveryservices.com` or the apex domain:
  - **App rollback**: `git checkout <previous-commit> && docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build`
  - **Full cutover abort**: Delete the `aster` `A` DNS record or run `docker compose -f docker-compose.prod.yml down`.
