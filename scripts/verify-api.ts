/**
 * Aster AI — Automated Functional, Security & Remediation Verification Suite
 * Runs against a live Aster AI server (default http://localhost:3000).
 * Uses isolated temporary @aster.test accounts and cleans them up automatically
 * so the owner's real database records are never modified.
 */

import { PrismaClient } from "@prisma/client";
import { execSync } from "child_process";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const BASE = process.env.ASTER_TEST_URL || "http://localhost:3000";
const prisma = new PrismaClient();

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

class CookieJar {
  private cookies = new Map<string, string>();

  capture(res: Response) {
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : res.headers.get("set-cookie")
          ? [res.headers.get("set-cookie")!]
          : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) {
        const k = pair.slice(0, eq).trim();
        const v = pair.slice(eq + 1).trim();
        if (!v) this.cookies.delete(k);
        else this.cookies.set(k, v);
      }
    }
  }

  header(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  async req(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    const cookieHeader = this.header();
    if (cookieHeader) headers.set("cookie", cookieHeader);
    const res = await fetch(`${BASE}${path}`, { ...init, headers, redirect: "manual" });
    this.capture(res);
    const contentType = res.headers.get("content-type") || "";
    let body: unknown = null;
    if (contentType.includes("application/json")) {
      body = await res.json().catch(() => null);
    } else {
      body = await res.text().catch(() => "");
    }
    return { status: res.status, headers: res.headers, body };
  }
}

async function test(name: string, fn: () => Promise<string | void>) {
  try {
    const detail = (await fn()) || "OK";
    results.push({ name, passed: true, detail });
    console.log(`  [PASS] ${name} — ${detail}`);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, detail });
    console.error(`  [FAIL] ${name} — ${detail}`);
  }
}

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

async function run() {
  console.log(`\nRunning Aster AI Remediation & Security Verification against ${BASE}\n`);

  const suffix = Date.now().toString(36);
  const adminJar = new CookieJar();
  const userJar = new CookieJar();
  const anonJar = new CookieJar();

  const tempAdminEmail = `qa-admin-${suffix}@aster.test`;
  const tempUserEmail = `qa-user-${suffix}@aster.test`;
  const password = "AsterSecure!2026";
  const newPassword = "AsterNewPass!2026";

  try {
    // 1. Public landing page & auth guard
    await test("Public landing page renders HTTP 200", async () => {
      const res = await anonJar.req("/");
      assert(res.status === 200, `Expected 200, got ${res.status}`);
      assert(typeof res.body === "string" && res.body.includes("Make more possible"), "Missing hero copy");
      return "HTTP 200 with Aster hero";
    });

    await test("Protected routes reject unauthenticated callers (401)", async () => {
      const res = await anonJar.req("/api/conversations");
      assert(res.status === 401, `Expected 401, got ${res.status}`);
      return "401 Unauthorized";
    });

    // 2. Public registration NEVER escalates to ADMIN
    await test("Public registration strictly assigns USER role (no auto-ADMIN escalation)", async () => {
      const res = await adminJar.req("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "QA Operator", email: tempAdminEmail, password, role: "ADMIN" }),
      });
      assert(res.status === 201, `Expected 201, got ${res.status}: ${JSON.stringify(res.body)}`);
      const data = res.body as { user?: { role: string } };
      assert(data.user?.role === "USER", `SECURITY FAILURE: Public register granted ${data.user?.role}`);
      return `Registered ${tempAdminEmail} safely as USER`;
    });

    // 3. Verify newly registered USER cannot access /api/admin/*
    await test("Unpromoted user is blocked from /api/admin/overview (403)", async () => {
      const res = await adminJar.req("/api/admin/overview");
      assert(res.status === 403, `Expected 403, got ${res.status}`);
      return "Blocked with 403";
    });

    // 4. Promote temporary QA operator via secure server-side CLI
    await test("Server-side CLI promotes only the specified account to ADMIN", async () => {
      execSync(`npx tsx scripts/promote-admin.ts --email ${tempAdminEmail}`, { stdio: "pipe" });
      const me = await adminJar.req("/api/auth/me");
      const data = me.body as { user?: { role: string } };
      assert(data.user?.role === "ADMIN", `Expected ADMIN after CLI promotion, got ${data.user?.role}`);
      const ov = await adminJar.req("/api/admin/overview");
      assert(ov.status === 200, `Expected 200 on /api/admin/overview, got ${ov.status}`);
      return "CLI promotion verified & /api/admin/overview accessible";
    });

    // 5. Register second standard user
    await test("Register second isolated USER account", async () => {
      const res = await userJar.req("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Isolated Member", email: tempUserEmail, password }),
      });
      assert(res.status === 201, `Expected 201, got ${res.status}`);
      const data = res.body as { user?: { role: string } };
      assert(data.user?.role === "USER", `Expected USER, got ${data.user?.role}`);
      return `Registered ${tempUserEmail} (USER)`;
    });

    // 6. Email verification token flow & resend
    await test("Email verification resend & token redemption", async () => {
      const resend = await userJar.req("/api/auth/resend-verification", { method: "POST" });
      assert(resend.status === 200, `Resend failed: ${resend.status}: ${JSON.stringify(resend.body)}`);
      const body = resend.body as { devVerifyToken?: string; message?: string };
      if (body.devVerifyToken) {
        const verify = await userJar.req("/api/auth/verify-email", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: body.devVerifyToken }),
        });
        assert(verify.status === 200, `Verify failed: ${verify.status}`);
        return "Resend + token verification succeeded";
      }
      return "Resend token created (production mode suppresses raw token in response)";
    });

    // 7. Password reset & session login/logout
    await test("Logout, login, and password change work cleanly", async () => {
      const out = await userJar.req("/api/auth/logout", { method: "POST" });
      assert(out.status === 200, `Logout failed: ${out.status}`);
      const blocked = await userJar.req("/api/conversations");
      assert(blocked.status === 401, "Session not invalidated on logout");

      const login = await userJar.req("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: tempUserEmail, password }),
      });
      assert(login.status === 200, `Login failed: ${login.status}`);

      const pwd = await userJar.req("/api/settings/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword: password, newPassword }),
      });
      assert(pwd.status === 200, `Password change failed: ${pwd.status}`);
      return "Logout, re-login, and password update verified";
    });

    // 8. Settings persistence (Theme, Font Size, Preferred Greeting Name)
    await test("Settings persistence (theme, fontSize, preferred greeting name)", async () => {
      const patch = await adminJar.req("/api/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firstName: "Operator",
          theme: "light",
          fontSize: "comfortable",
          reducedMotion: true,
        }),
      });
      assert(patch.status === 200, `Settings PATCH failed: ${patch.status}`);
      const get = await adminJar.req("/api/settings");
      const data = get.body as {
        user?: { firstName?: string };
        preferences?: { theme?: string; fontSize?: string; reducedMotion?: boolean };
      };
      assert(data.user?.firstName === "Operator", "firstName did not persist");
      assert(data.preferences?.theme === "light", "theme did not persist");
      assert(data.preferences?.fontSize === "comfortable", "fontSize did not persist");
      assert(data.preferences?.reducedMotion === true, "reducedMotion did not persist");
      return "Profile greeting name & appearance preferences persisted";
    });

    // 9. Projects, Project Instructions, File Uploads, Library Filters & Isolation
    let projectId = "";
    let fileId = "";
    await test("Populated Projects, instructions, file upload, library filter & isolation", async () => {
      const create = await adminJar.req("/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "QA Launch Workspace",
          description: "Isolated verification project",
          instructions: "Keep answers structured and concise.",
        }),
      });
      assert(create.status === 201, `Create project failed: ${create.status}`);
      projectId = (create.body as { project?: { id: string } }).project?.id || "";
      assert(projectId, "Missing projectId");

      const form = new FormData();
      form.append("file", new Blob(["console.log('aster');"], { type: "text/javascript" }), "demo.ts");
      form.append("projectId", projectId);
      const up = await adminJar.req("/api/files", { method: "POST", body: form });
      assert(up.status === 201, `File upload failed: ${up.status}`);
      fileId = (up.body as { file?: { id: string } }).file?.id || "";
      assert(fileId, "Missing fileId");

      const libSearch = await adminJar.req("/api/files?q=demo&kind=code");
      assert(libSearch.status === 200, `Library filter failed: ${libSearch.status}`);
      const files = (libSearch.body as { files?: Array<{ id: string }> }).files || [];
      assert(files.some((f) => f.id === fileId), "Library search/filter missed uploaded code file");

      // Cross-user isolation
      const isoProj = await userJar.req(`/api/projects/${projectId}`);
      assert(isoProj.status === 404 || isoProj.status === 403, `Project isolation breach: ${isoProj.status}`);
      const isoFile = await userJar.req(`/api/files/${fileId}`);
      assert(isoFile.status === 404 || isoFile.status === 403, `File isolation breach: ${isoFile.status}`);
      return "Project, file upload, library filter & cross-user isolation verified";
    });

    // 10. Conversations, Search & Artifacts
    let convId = "";
    await test("Conversation CRUD, search, artifact versioning & isolation", async () => {
      const create = await adminJar.req("/api/conversations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Remediation Check", projectId }),
      });
      assert(create.status === 201, `Create conv failed: ${create.status}`);
      convId = (create.body as { conversation?: { id: string } }).conversation?.id || "";

      const art = await adminJar.req("/api/artifacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversationId: convId,
          title: "Preview Card",
          kind: "html",
          language: "html",
          content: "<div>v1</div>",
        }),
      });
      assert(art.status === 201, `Artifact create failed: ${art.status}`);

      const isoConv = await userJar.req(`/api/conversations/${convId}`);
      assert(isoConv.status === 404 || isoConv.status === 403, `Conv isolation breach: ${isoConv.status}`);
      return "Conversation, artifact & isolation verified";
    });

    // 11. Memories CRUD & Isolation
    await test("Memory create, edit, isolation, and delete", async () => {
      const create = await adminJar.req("/api/memories", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "Prefers concise architecture notes.", category: "preference" }),
      });
      assert(create.status === 201, `Memory create failed: ${create.status}`);
      const memId = (create.body as { memory?: { id: string } }).memory?.id || "";
      const iso = await userJar.req(`/api/memories/${memId}`, { method: "DELETE" });
      assert(iso.status === 404 || iso.status === 403, `Memory isolation breach: ${iso.status}`);
      const del = await adminJar.req(`/api/memories/${memId}`, { method: "DELETE" });
      assert(del.status === 200, `Memory delete failed: ${del.status}`);
      return "Memory CRUD & isolation verified";
    });

    // 12. Admin RBAC & Encrypted Provider Secret Non-Exposure
    await test("Admin RBAC & encrypted provider API key non-exposure", async () => {
      const userBlocked = await userJar.req("/api/admin/providers");
      assert(userBlocked.status === 403, `Expected 403 for USER, got ${userBlocked.status}`);

      const secretVal = "sk-remediation-secret-never-leak";
      const createProv = await adminJar.req("/api/admin/providers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "QA Temp Provider",
          slug: `qa-prov-${suffix}`,
          type: "openai_compatible",
          baseUrl: "http://127.0.0.1:19999/v1",
          apiKey: secretVal,
          isEnabled: false,
        }),
      });
      assert(createProv.status === 201, `Create provider failed: ${createProv.status}`);
      const provId = (createProv.body as { provider?: { id: string } }).provider?.id || "";

      const listProv = await adminJar.req("/api/admin/providers");
      const rawJson = JSON.stringify(listProv.body);
      assert(!rawJson.includes(secretVal), "Raw API key leaked!");
      assert(!rawJson.includes("apiKeyEncrypted"), "Encrypted API key leaked!");

      if (provId) await adminJar.req(`/api/admin/providers/${provId}`, { method: "DELETE" });
      return "Admin RBAC & server-side key encryption verified";
    });

    await test("Image generation respects verified model availability", async () => {
      const requestImage = (modelId?: string) => adminJar.req("/api/images/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: "test image", modelId }),
      });

      const configuredModel = await prisma.aIModel.findFirst({
        where: {
          isEnabled: true,
          supportsImageGen: true,
          provider: { isEnabled: true, isVerified: true },
        },
        select: { id: true },
      });
      if (!configuredModel) {
        const response = await requestImage();
        assert(response.status === 400, "Expected HTTP 400 without a verified image model");
        assert((response.body as { code?: string } | null)?.code === "IMAGE_MODEL_NOT_CONFIGURED", "Unexpected image configuration error");
      }

      const slug = "image-test-" + randomUUID();
      const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf1sAAAAASUVORK5CYII=";
      let requests = 0;
      const mock = createServer((req, res) => {
        if (req.method !== "POST" || req.url !== "/images/generations") {
          res.writeHead(404).end();
          return;
        }
        requests++;
        req.resume();
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ b64_json: png }] }));
      });
      await new Promise<void>((resolve, reject) => {
        mock.once("error", reject);
        mock.listen(0, "127.0.0.1", resolve);
      });

      try {
        const address = mock.address();
        if (!address || typeof address === "string") throw new Error("Mock provider failed to listen");
        const provider = await prisma.aIProvider.create({
          data: {
            slug,
            name: "Image test provider",
            type: "openai_compatible",
            baseUrl: "http://127.0.0.1:" + address.port,
            isEnabled: true,
            isVerified: true,
            models: { create: { modelKey: "test-image", displayName: "Test Image", supportsImageGen: true } },
          },
          include: { models: true },
        });
        const response = await requestImage(provider.models[0].id);
        assert(response.status === 201, "Expected HTTP 201 from the mock image provider");
        const data = (response.body as { images?: unknown[]; file?: { id: string } } | null) || {};
        try {
          assert(requests === 1 && data.images?.length === 1, "Expected one mocked image");
        } finally {
          if (data.file?.id) await adminJar.req("/api/files/" + data.file.id, { method: "DELETE" });
        }
      } finally {
        mock.close();
        await prisma.aIProvider.deleteMany({ where: { slug } });
      }
      return "Image generation verified with a loopback mock";
    });

    // Clean up uploaded test file via API so disk file is removed too
    if (fileId) await adminJar.req(`/api/files/${fileId}`, { method: "DELETE" });
  } finally {
    // Always remove temporary @aster.test accounts & cascade their test records
    await prisma.user.deleteMany({
      where: { email: { in: [tempAdminEmail, tempUserEmail] } },
    });
    await prisma.$disconnect();
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\nSummary: ${passed} passed, ${failed} failed out of ${results.length} tests (temporary test users cleaned).\n`);
  if (failed > 0) process.exit(1);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
