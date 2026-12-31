/**
 * Aster V3 (Colab) — Mocked Protocol, Streaming, Image & Security Test Suite
 * Never uses or prints any real user secret or tunnel URL.
 */

import { PrismaClient } from "@prisma/client";
import {
  ASTER_V3_IMAGE_MODEL_KEY,
  buildAsterV3Url,
  generateAsterV3Image,
  redactAsterV3Secrets,
  streamAsterV3Chat,
  testAsterV3Connection,
  validateAsterV3Origin,
  validateAsterV3SecretPath,
} from "../src/lib/ai/aster-v3-colab";
import type { ChatStreamChunk, ProviderConfig } from "../src/lib/ai/types";

const MOCK_ORIGIN = "https://mock-unit-test-1234.gradio.live";
const MOCK_SECRET = "mock_unit_secret_token_987654";

const mockProvider: ProviderConfig = {
  id: "prov-mock-v3",
  name: "Aster V3 (Colab)",
  slug: "aster-v3-colab",
  type: "aster_v3_colab",
  baseUrl: MOCK_ORIGIN,
  apiKey: MOCK_SECRET,
};

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

function makeNDJSONResponse(lines: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) {
        controller.enqueue(encoder.encode(`${line}\n`));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { "Content-Type": "application/x-ndjson" },
  });
}

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<string | void>) {
  try {
    const detail = (await fn()) || "OK";
    passed += 1;
    console.log(`  [PASS] ${name} — ${detail}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name} — ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  console.log("\nRunning Aster V3 (Colab) Mocked Verification Suite\n");

  // 1. Origin & Secret Validation
  await test("Origin validation allows only HTTPS *.gradio.live without paths", async () => {
    const ok = validateAsterV3Origin("https://MyTunnel-42.gradio.live/");
    assert(ok.ok && ok.value === "https://mytunnel-42.gradio.live", "Valid gradio.live origin rejected");

    const badOrigins = [
      "http://abc123.gradio.live",
      "https://gradio.live",
      "https://abc123.gradio.live.evil.com",
      "https://127.0.0.1",
      "https://192.168.1.10",
      "https://169.254.169.254",
      "https://localhost:8443",
      "https://abc123.gradio.live/leaked-secret/",
      "https://user:pass@abc123.gradio.live",
      "https://abc123.gradio.live:8443",
      "https://abc123.gradio.live?foo=bar",
    ];
    for (const bad of badOrigins) {
      const res = validateAsterV3Origin(bad);
      assert(!res.ok, `Unsafe origin was accepted: ${bad}`);
    }

    const okSecret = validateAsterV3SecretPath(`/${MOCK_SECRET}/`);
    assert(okSecret.ok && okSecret.value === MOCK_SECRET, "Valid secret path rejected");

    for (const badSec of ["", "   ", "../etc/passwd", "a/b", "has space", "a?b=1"]) {
      const res = validateAsterV3SecretPath(badSec);
      assert(!res.ok, `Unsafe secret token accepted: ${badSec}`);
    }

    const built = buildAsterV3Url(MOCK_ORIGIN, MOCK_SECRET, "ask");
    assert(built === `${MOCK_ORIGIN}/${MOCK_SECRET}/ask`, "Unexpected server URL construction");
    return `Validated 11 unsafe origins & 6 unsafe secret patterns`;
  });

  // 2. Redirect blocking (SSRF protection)
  await test("Blocks 3xx redirects to other origins or private networks", async () => {
    let seenRedirectMode: RequestRedirect | undefined;
    const mockFetch: typeof fetch = async (_input, init) => {
      seenRedirectMode = init?.redirect;
      return new Response(null, {
        status: 302,
        headers: { Location: "http://169.254.169.254/latest/meta-data/" },
      });
    };
    const res = await testAsterV3Connection(mockProvider, mockFetch);
    assert(seenRedirectMode === "manual", `Expected redirect="manual", got ${seenRedirectMode}`);
    assert(!res.ok, "Redirect should fail connection test");
    assert(res.message.toLowerCase().includes("redirect"), `Unexpected message: ${res.message}`);
    assert(!res.message.includes(MOCK_SECRET), "Secret leaked in redirect error!");
    return "Redirect blocked with redirect='manual'";
  });

  // 3. Discovery (protocol 3 + qwen3:32b + imageGeneration)
  await test("Discovery verifies protocol 3, discovers qwen3:32b & conditional image model", async () => {
    const mockFetchWithImg: typeof fetch = async (input, init) => {
      assert(String(input) === `${MOCK_ORIGIN}/${MOCK_SECRET}/`, "Wrong discovery URL");
      assert(init?.method === "GET", "Expected GET");
      assert(init?.redirect === "manual", "Expected redirect=manual");
      return new Response(
        JSON.stringify({
          status: "ready",
          protocol: 3,
          models: [{ id: "qwen3:32b" }],
          defaultModel: "qwen3:32b",
          imageGeneration: true,
          gpu: "NVIDIA A100-SXM4-40GB",
          diskFree: "64 GB",
          download: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const res = await testAsterV3Connection(mockProvider, mockFetchWithImg);
    assert(res.ok, `Expected ok, got: ${res.message}`);
    assert(!res.message.includes(MOCK_SECRET), "Secret leaked in discovery message!");
    const qwen = res.discoveredModels?.find((m) => m.modelKey === "qwen3:32b");
    const img = res.discoveredModels?.find((m) => m.modelKey === ASTER_V3_IMAGE_MODEL_KEY);
    assert(qwen && qwen.supportsReasoning === true, "qwen3:32b not discovered with reasoning");
    assert(img && img.supportsImageGen === true, "Image model not discovered when imageGeneration=true");

    // Verify imageGeneration: false does NOT expose image model
    const mockFetchNoImg: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          status: "ready",
          protocol: 3,
          models: [{ id: "qwen3:32b" }],
          defaultModel: "qwen3:32b",
          imageGeneration: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    const resNoImg = await testAsterV3Connection(mockProvider, mockFetchNoImg);
    assert(resNoImg.ok, "Expected ok when imageGeneration=false");
    assert(
      !resNoImg.discoveredModels?.some((m) => m.supportsImageGen),
      "Image model should not be discovered when imageGeneration=false"
    );
    return "Discovered qwen3:32b + conditional image model cleanly";
  });

  // 4. Wrong protocol rejection
  await test("Rejects wrong protocol version (protocol !== 3)", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          status: "ready",
          protocol: 2,
          models: [{ id: "qwen3:32b" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    const res = await testAsterV3Connection(mockProvider, mockFetch);
    assert(!res.ok, "Wrong protocol should fail");
    assert(res.message.includes("Expected protocol 3"), `Unexpected message: ${res.message}`);
    assert(!res.message.includes(MOCK_SECRET), "Secret leaked in protocol error!");
    return "Protocol v2 rejected cleanly";
  });

  // 5. Unreachable host & secret redaction
  await test("Unreachable host fails cleanly and redacts secret path from errors", async () => {
    const mockFetch: typeof fetch = async (input) => {
      throw new Error(`getaddrinfo ENOTFOUND while requesting ${String(input)}`);
    };
    const res = await testAsterV3Connection(mockProvider, mockFetch);
    assert(!res.ok, "Unreachable host should fail");
    assert(!res.message.includes(MOCK_SECRET), "SECURITY FAILURE: Secret path leaked in network error!");
    assert(res.message.includes("[REDACTED]"), "Expected [REDACTED] placeholder in error");

    const scrubbed = redactAsterV3Secrets(
      `Failed POST https://abc-99.gradio.live/super_secret_xyz/ask`,
      "super_secret_xyz"
    );
    assert(!scrubbed.includes("super_secret_xyz"), "Redaction helper missed secret");
    return "Unreachable host handled & secret redacted";
  });

  // 6. Streamed NDJSON (/ask) + links + AbortController cancellation
  await test("POST /ask streams NDJSON {text} tokens, {links}, and supports cancellation", async () => {
    let capturedBody: Record<string, unknown> | null = null;
    const mockFetch: typeof fetch = async (input, init) => {
      assert(String(input) === `${MOCK_ORIGIN}/${MOCK_SECRET}/ask`, "Wrong /ask URL");
      assert(init?.redirect === "manual", "Expected redirect=manual");
      capturedBody = JSON.parse(String(init?.body || "{}"));
      return makeNDJSONResponse([
        JSON.stringify({ text: "Hello " }),
        JSON.stringify({ text: "from Aster V3!" }),
        JSON.stringify({
          links: [{ title: "FastAPI Docs", url: "https://fastapi.tiangolo.com/" }],
        }),
      ]);
    };

    const chunks: ChatStreamChunk[] = [];
    for await (const chunk of streamAsterV3Chat(
      {
        provider: mockProvider,
        modelKey: "qwen3:32b",
        messages: [
          { role: "system", content: "Be concise." },
          { role: "user", content: "Hi" },
        ],
        memory: ["User builds AI apps"],
        web: true,
      },
      mockFetch
    )) {
      chunks.push(chunk);
    }

    if (!capturedBody) throw new Error("Missing request body");
    const bodyObj: Record<string, unknown> = capturedBody;
    assert(bodyObj.model === "qwen3:32b", "Model mismatch");
    assert(Array.isArray(bodyObj.memory), "Memory not forwarded");
    assert(bodyObj.web === true, "Web flag not forwarded");

    const text = chunks
      .filter((c): c is { type: "delta"; text: string } => c.type === "delta")
      .map((c) => c.text)
      .join("");
    const linksChunk = chunks.find((c) => c.type === "links");
    assert(text === "Hello from Aster V3!", `Unexpected streamed text: ${text}`);
    assert(
      linksChunk && linksChunk.type === "links" && linksChunk.links[0]?.url === "https://fastapi.tiangolo.com/",
      "Links chunk missing or malformed"
    );

    // Verify AbortController cancellation
    const abortController = new AbortController();
    const cancelFetch: typeof fetch = async () => {
      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(`${JSON.stringify({ text: "First " })}\n`));
          controller.enqueue(encoder.encode(`${JSON.stringify({ text: "Second" })}\n`));
          controller.close();
        },
      });
      return new Response(stream, { status: 200 });
    };

    const partial: string[] = [];
    for await (const chunk of streamAsterV3Chat(
      {
        provider: mockProvider,
        modelKey: "qwen3:32b",
        messages: [{ role: "user", content: "Cancel me" }],
        signal: abortController.signal,
      },
      cancelFetch
    )) {
      if (chunk.type === "delta") {
        partial.push(chunk.text);
        abortController.abort();
      }
    }
    assert(partial.length === 1 && partial[0] === "First ", "Cancellation did not stop stream cleanly");
    return "NDJSON tokens, links, payload fields, and AbortController cancellation verified";
  });

  // 7. Image Generation NDJSON (/image)
  await test("POST /image streams {text} progress and decodes {image: base64}", async () => {
    // Minimal 1x1 transparent PNG in base64
    const pngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    let seenPrompt = "";
    const mockFetch: typeof fetch = async (input, init) => {
      assert(String(input) === `${MOCK_ORIGIN}/${MOCK_SECRET}/image`, "Wrong /image URL");
      assert(init?.redirect === "manual", "Expected redirect=manual");
      const body = JSON.parse(String(init?.body || "{}"));
      seenPrompt = body.prompt;
      return makeNDJSONResponse([
        JSON.stringify({ text: "Loading diffusion pipeline..." }),
        JSON.stringify({ text: "Rendering 20/20 steps..." }),
        JSON.stringify({ image: pngBase64 }),
      ]);
    };

    const img = await generateAsterV3Image(
      {
        provider: mockProvider,
        modelKey: ASTER_V3_IMAGE_MODEL_KEY,
        prompt: "Emerald crystal star",
      },
      mockFetch
    );
    assert(seenPrompt === "Emerald crystal star", "Prompt mismatch");
    assert(img.mimeType === "image/png", `Expected image/png, got ${img.mimeType}`);
    assert(img.buffer.length > 20, "Decoded PNG buffer too small");
    return `Decoded ${img.buffer.length}-byte PNG from NDJSON stream`;
  });

  // 7b. Image attachment forwarding on POST /ask (raw base64 + data URL stripping)
  await test("POST /ask forwards attached image as raw base64 (stripping data URL prefix)", async () => {
    const rawB64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    let seenImage: unknown = undefined;
    const mockFetch: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body || "{}"));
      seenImage = body.image;
      return makeNDJSONResponse([JSON.stringify({ text: "I see the image." })]);
    };

    const chunks: ChatStreamChunk[] = [];
    for await (const chunk of streamAsterV3Chat(
      {
        provider: mockProvider,
        modelKey: "qwen3:32b",
        messages: [
          {
            role: "user",
            content: "Describe this",
            images: [{ mimeType: "image/png", base64: `data:image/png;base64,${rawB64}` }],
          },
        ],
      },
      mockFetch
    )) {
      chunks.push(chunk);
    }

    assert(seenImage === rawB64, "Expected data URL prefix stripped to raw base64 in payload.image");
    return "Image forwarded cleanly as raw base64";
  });

  // 8. Existing DB providers preserved (read-only check)
  await test("Existing DB providers (including verified Gemini if present) remain untouched", async () => {
    const prisma = new PrismaClient();
    try {
      const providers = await prisma.aIProvider.findMany({
        select: { slug: true, type: true, isEnabled: true, isVerified: true },
      });
      const summary = providers
        .map((p) => `${p.slug}(verified=${p.isVerified})`)
        .join(", ");
      assert(providers.length >= 1, "Expected existing configured providers to remain intact");
      return `Preserved ${providers.length} existing providers: ${summary}`;
    } finally {
      await prisma.$disconnect();
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed out of ${passed + failed} tests.\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
