# Aster AI — Make more possible.

Aster AI is an independent, multi-model artificial intelligence platform built with **Next.js 15 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Prisma ORM**.

It provides independent user accounts, a unified dark-emerald AI workspace, multi-provider streaming (OpenAI-compatible, Anthropic, Google Gemini, DeepSeek, Ollama), intelligent scroll anchoring, a sandboxed interactive Canvas with live website previews, personal AI memory, projects, a user-isolated file & artifact library, and a role-protected Administrator Management dashboard.

---

## Quick Start (Local Development)

### 1. Prerequisites
- **Node.js 20+** (tested on Node 22.18)
- **npm 10+**

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and fill in secure random secrets for `SESSION_SECRET` and `ENCRYPTION_SECRET`:
```bash
cp .env.example .env
```

### 4. Initialize Database & Seed Defaults
```bash
npx prisma generate
npx prisma db push
npm run db:seed
```

### 5. Run the Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

> **Secure Administrator Initialization:** Public registration always creates standard `USER` accounts and never escalates privileges automatically. To promote an authorized owner account to `ADMIN`, run the server-side CLI:
> ```bash
> npm run admin:promote -- --email your-owner@email.com
> ```
> You can optionally pass `--verify-email` to mark the promoted owner's email as verified, or set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env` before running `npm run db:seed`.

---

## Authentication Configuration

Aster AI includes independent email + password authentication (salted `scrypt` password hashing + HTTP-only `SameSite=Lax` database-backed session cookies), email verification tokens, and password reset flows.

### Optional OAuth Providers
OAuth buttons for Google and Microsoft are wired to `/api/auth/oauth/google` and `/api/auth/oauth/microsoft`. When credentials are not configured, Aster honestly informs the user instead of simulating authentication.

To enable OAuth, set the following in `.env`:
- **Google**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- **Microsoft**: `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID`

---

## AI Provider Setup

Aster AI never fabricates model connections or responses. Only models whose provider is **enabled** and **verified** appear in the workspace model selector.

1. Sign in as an **Administrator** and open **Management** (`/admin`) from the sidebar.
2. Open the **Providers** tab.
3. Configure any supported provider:
   - **OpenAI / OpenAI-Compatible / DeepSeek**: Base URL + API key (encrypted at rest using AES-256-GCM; never sent back to clients).
   - **Anthropic (Claude)**: `https://api.anthropic.com/v1` + API key.
   - **Google Gemini**: `https://generativelanguage.googleapis.com/v1beta` + API key.
   - **Ollama (Local or Remote)**: e.g. `http://localhost:11434` (no API key required).
4. Click **Test Connection**. Aster performs a real HTTP verification check and, for Ollama/OpenAI-compatible endpoints, discovers available models for 1-click import.
5. In the **Models** tab, configure capabilities (`Streaming`, `Reasoning`, `Vision`, `Image Generation`, `Tools`) and set a default model.

### Optional Web Research Tool
To enable the **Research** toggle in the message composer, set either `TAVILY_API_KEY` or `BRAVE_SEARCH_API_KEY` in `.env`. Without one of these keys, the Research toggle is transparently disabled with an explanation.

---

## Production Deployment Guide

### Switching to PostgreSQL / Supabase
Local development uses SQLite (`DATABASE_URL="file:./dev.db"`) for zero-setup startup. For production:
1. Update `datasource db` in `prisma/schema.prisma` to `provider = "postgresql"`.
2. Set `DATABASE_URL` to your PostgreSQL or Supabase connection string.
3. Run `npx prisma migrate deploy` and `npm run db:seed`.

### Build & Start
```bash
npm run typecheck
npm run build
npm run start
```

### Security Checklist for Production
- Set strong 32+ byte random values for `SESSION_SECRET` and `ENCRYPTION_SECRET`.
- Serve over HTTPS so session cookies have `Secure` enabled (`NODE_ENV=production`).
- Configure persistent object storage or mounted volume for `storage/uploads`.
- Configure reverse-proxy request body limits matching `MAX_UPLOAD_SIZE_MB`.

---

## Automated Verification

With the server running on `http://localhost:3000`:
```bash
npm run test:api
```
This tests registration, login/logout, session persistence, conversations, search, projects, memories, file uploads, artifacts, cross-user data isolation, admin RBAC, encrypted key non-exposure, and honest unconfigured AI responses.
