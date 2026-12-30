/**
 * Aster Voice Studio — Mocked Protocol, Isolation & Security Test Suite
 * Never uses or prints any real user secret or live tunnel URL.
 */

import {
  discoverVoiceCapabilities,
  maskVoiceOrigin,
  redactVoiceSecrets,
  validateVoiceOrigin,
  VoiceEngineError,
  VoiceGradioSession,
} from "../src/lib/voice/gradio-client";

const MOCK_ORIGIN = "https://mock-voice-unit-test.gradio.live";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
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

function makeFakeWav(): Buffer {
  // Minimal 44-byte RIFF/WAVE header + 4 bytes of silence
  const buf = Buffer.alloc(48);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(40, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24);
  buf.writeUInt32LE(32000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(4, 40);
  return buf;
}

function sseComplete(data: unknown[]): Response {
  const payload = `event: complete\ndata: ${JSON.stringify(data)}\n\n`;
  return new Response(payload, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

async function main() {
  console.log("\nRunning Aster Voice Studio Mocked Verification Suite\n");

  await test("Origin validation allows only trusted HTTPS origins without paths/credentials", async () => {
    assert(validateVoiceOrigin(MOCK_ORIGIN) === MOCK_ORIGIN, "Should accept valid gradio.live HTTPS");
    assert(
      validateVoiceOrigin("https://user-space.hf.space/") === "https://user-space.hf.space",
      "Should accept trailing-slash hf.space origin"
    );

    const bad = [
      "http://mock-voice-unit-test.gradio.live",
      "https://evil.example.com",
      "https://127.0.0.1",
      "https://localhost",
      "https://192.168.1.5",
      "https://10.0.0.1",
      "https://169.254.169.254",
      "https://mock-voice-unit-test.gradio.live/subpath",
      "https://mock-voice-unit-test.gradio.live?foo=bar",
      "https://user:pass@mock-voice-unit-test.gradio.live",
      "https://mock-voice-unit-test.gradio.live:8443",
    ];
    for (const url of bad) {
      let threw = false;
      try {
        validateVoiceOrigin(url);
      } catch (err) {
        threw = err instanceof VoiceEngineError && err.code === "INVALID_ORIGIN";
      }
      assert(threw, `Expected INVALID_ORIGIN for ${url}`);
    }
    return `Validated 2 allowed & ${bad.length} blocked origins`;
  });

  await test("Secret redaction and origin masking hide raw tunnel hosts", async () => {
    const leaked = `Failed connecting to ${MOCK_ORIGIN}/gradio_api/info (host mock-voice-unit-test.gradio.live)`;
    const cleaned = redactVoiceSecrets(leaked);
    assert(!cleaned.includes("mock-voice-unit-test"), `Origin leaked: ${cleaned}`);
    assert(!cleaned.includes("gradio.live"), `Domain leaked: ${cleaned}`);
    const masked = maskVoiceOrigin(MOCK_ORIGIN);
    assert(masked !== null && !masked.includes("mock-voice-unit-test"), `Mask leaked host: ${masked}`);
    return `Masked=${masked}`;
  });

  await test("Discovery detects endpoints and rejects redirects / expired links", async () => {
    const mockFetch: typeof fetch = async (_input, init) => {
      assert(init?.redirect === "manual", "Expected redirect=manual");
      return new Response(
        JSON.stringify({
          named_endpoints: {
            "/prepare_reference": {},
            "/transcribe": {},
            "/synthesise": {},
            "/design_voice": {},
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };
    const res = await discoverVoiceCapabilities(MOCK_ORIGIN, mockFetch);
    assert(res.capabilities.prepareReference && res.capabilities.synthesise && res.capabilities.designVoice, "Missing expected capabilities");
    assert(!res.capabilities.mixVoice, "Unexpected mixVoice capability");

    // Redirect blocked
    let redirectBlocked = false;
    try {
      await discoverVoiceCapabilities(MOCK_ORIGIN, async () => new Response(null, { status: 302, headers: { Location: "https://evil.example.com" } }));
    } catch (err) {
      redirectBlocked = err instanceof VoiceEngineError && err.code === "REDIRECT_BLOCKED";
    }
    assert(redirectBlocked, "302 redirect must be blocked");

    // Expired 404
    let expiredCaught = false;
    try {
      await discoverVoiceCapabilities(MOCK_ORIGIN, async () => new Response("Not Found", { status: 404 }));
    } catch (err) {
      expiredCaught = err instanceof VoiceEngineError && err.code === "EXPIRED";
    }
    assert(expiredCaught, "HTTP 404 should map to EXPIRED");
    return "Capabilities, redirect blocking, and 404 expiry verified";
  });

  await test("Clone flow keeps one isolated session_hash across upload -> prepare -> transcribe -> synthesise -> WAV", async () => {
    const seenHashes = new Set<string>();
    const called: string[] = [];
    const wav = makeFakeWav();

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      assert(init?.redirect === "manual", "Expected redirect=manual");

      if (url.includes("/gradio_api/upload")) {
        called.push("upload");
        return new Response(JSON.stringify(["/tmp/gradio/abc/ref.wav"]), { status: 200 });
      }
      if (url.endsWith("/gradio_api/call/prepare_reference")) {
        const body = JSON.parse(String(init?.body || "{}"));
        seenHashes.add(body.session_hash);
        called.push("prepare_reference");
        return new Response(JSON.stringify({ event_id: "evt-prep" }), { status: 200 });
      }
      if (url.endsWith("/gradio_api/call/prepare_reference/evt-prep")) {
        return sseComplete(["Reference ready"]);
      }
      if (url.endsWith("/gradio_api/call/transcribe")) {
        const body = JSON.parse(String(init?.body || "{}"));
        seenHashes.add(body.session_hash);
        called.push("transcribe");
        return new Response(JSON.stringify({ event_id: "evt-tr" }), { status: 200 });
      }
      if (url.endsWith("/gradio_api/call/transcribe/evt-tr")) {
        return sseComplete(["Hello world reference transcript."]);
      }
      if (url.endsWith("/gradio_api/call/synthesise")) {
        const body = JSON.parse(String(init?.body || "{}"));
        seenHashes.add(body.session_hash);
        assert(body.data[0] === "qwen", "Expected model=qwen");
        assert(body.data[2] === "Hello world reference transcript.", "Expected transcript forwarded");
        called.push("synthesise");
        return new Response(JSON.stringify({ event_id: "evt-syn" }), { status: 200 });
      }
      if (url.endsWith("/gradio_api/call/synthesise/evt-syn")) {
        return sseComplete([{ path: "/tmp/gradio/out/clone.wav", orig_name: "clone.wav" }, "Done"]);
      }
      if (url.includes("/gradio_api/file=/tmp/gradio/out/clone.wav")) {
        called.push("download");
        return new Response(new Uint8Array(wav), { status: 200, headers: { "Content-Type": "audio/wav" } });
      }
      throw new Error(`Unexpected mock URL: ${url}`);
    };

    const s1 = new VoiceGradioSession(MOCK_ORIGIN, undefined, mockFetch);
    const s2 = new VoiceGradioSession(MOCK_ORIGIN, undefined, mockFetch);
    assert(s1.sessionHash !== s2.sessionHash, "Sessions must receive distinct session_hash values");

    const result = await s1.cloneSpeech({
      audioBuffer: wav,
      fileName: "ref.wav",
      mimeType: "audio/wav",
      model: "qwen",
      text: "Testing Aster Voice Studio.",
    });

    assert(seenHashes.size === 1 && seenHashes.has(s1.sessionHash), "All calls in one job must share the same session_hash");
    assert(called.join(",") === "upload,prepare_reference,transcribe,synthesise,download", `Unexpected sequence: ${called.join(",")}`);
    assert(result.audio.buffer.length === wav.length, "WAV length mismatch");
    return `Sequence verified with isolated session_hash (${result.audio.buffer.length} bytes WAV)`;
  });

  await test("Design flow calls /design_voice without session_hash, parses 3-element Gradio 5 return, and rejects cross-origin output URLs", async () => {
    const wav = makeFakeWav();
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/gradio_api/call/design_voice")) {
        const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
        assert(!("session_hash" in body), "/design_voice must omit session_hash to avoid Gradio 5 HTTP 404");
        return new Response(JSON.stringify({ event_id: "evt-d" }), { status: 200 });
      }
      if (url.endsWith("/gradio_api/call/design_voice/evt-d")) {
        return sseComplete([{ path: "/tmp/gradio/out/design.wav", orig_name: "design.wav" }, null, "Seed **42** · 2.6 s in 6.4 s."]);
      }
      if (url.includes("/gradio_api/file=/tmp/gradio/out/design.wav")) {
        return new Response(new Uint8Array(wav), { status: 200, headers: { "Content-Type": "application/octet-stream" } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const session = new VoiceGradioSession(MOCK_ORIGIN, undefined, mockFetch);
    const res = await session.designVoice({
      description: "Warm calm narrator",
      sampleText: "Welcome to Aster.",
    });
    assert(res.audio.buffer.length === wav.length, "Expected WAV output");
    assert(res.audio.mimeType === "audio/wav", `Expected audio/wav fallback for octet-stream, got ${res.audio.mimeType}`);
    assert(res.status.includes("Seed **42**"), `Expected status from 3rd element, got: ${res.status}`);

    let crossOriginBlocked = false;
    try {
      await session.downloadOutputAudio({ url: "https://evil.example.com/steal.wav" });
    } catch (err) {
      crossOriginBlocked = err instanceof VoiceEngineError && err.code === "REDIRECT_BLOCKED";
    }
    assert(crossOriginBlocked, "Cross-origin output audio URL must be blocked");
    return "Design WAV synthesis, omitted session_hash, 3-element status, & cross-origin guard verified";
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed out of ${passed + failed} tests.\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
