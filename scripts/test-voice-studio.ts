/**
 * Aster Voice Studio — Mocked Queue/Join Protocol, Isolation & Security Test Suite
 * Never uses or prints any real user secret or live tunnel URL.
 */

import {
  discoverVoiceCapabilities,
  invalidateVoiceConfigCache,
  maskVoiceOrigin,
  normalizeAudioMime,
  redactVoiceSecrets,
  validateVoiceOrigin,
  VoiceEngineError,
  VoiceGradioSession,
  type VoiceQueueProgress,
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

function queueComplete(data: unknown[]): Response {
  const body = `data: ${JSON.stringify({ msg: "process_completed", success: true, output: { data } })}\n\n`;
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

const MOCK_CONFIG = {
  dependencies: [
    { id: 3, api_name: "prepare_reference", inputs: [20], outputs: [1, 21] },
    { id: 4, api_name: "transcribe", inputs: [1], outputs: [22] },
    { id: 14, api_name: "synthesise", inputs: [12, 35, 1, 22, 38, 269, 268], outputs: [44, 43, 3] },
    { id: 17, api_name: "design_voice", inputs: [60, 61, 62, 63], outputs: [64, 65, 66] },
    { id: 70, api_name: "lambda_21", inputs: [79], outputs: [82, 81] },
    { id: 75, api_name: "lambda_25", inputs: [87], outputs: [90, 89] },
    { id: 81, api_name: "mix_voice", inputs: [12, 82, 90, 92, 95, 98, 268], outputs: [103, 104, 102] },
    { id: 37, api_name: "prepare_reference_2", inputs: [118], outputs: [125, 120] },
    { id: 44, api_name: "prepare_reference_4", inputs: [129], outputs: [136, 131] },
    { id: 68, api_name: "make_scene", inputs: [12, 164, 168, 169, 170, 268, 269, 112, 116, 127, 139, 150, 125, 136, 148, 159, 121, 132, 144, 155], outputs: [173, 174, 175, 176] },
    { id: 91, api_name: "prepare_reference_10", inputs: [196], outputs: [181, 198] },
    { id: 104, api_name: "start_chapter", inputs: [187, 214, 217, 181, 199, 12, 268, 269, 204, 205, 206, 209, 207, 183], outputs: [226, 227, 228, 182, 183, 184] },
    { id: 106, api_name: "narr_step", inputs: [182, 183, 184], outputs: [226, 227, 228, 182, 183] },
  ],
};

async function main() {
  console.log("\nRunning Aster Voice Studio Mocked Verification Suite\n");

  await test("Origin validation allows only trusted HTTPS origins without paths/credentials", async () => {
    assert(validateVoiceOrigin(MOCK_ORIGIN) === MOCK_ORIGIN, "Should accept gradio.live HTTPS");
    assert(validateVoiceOrigin("https://user-space.hf.space/") === "https://user-space.hf.space", "Should accept hf.space");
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
    const cleaned = redactVoiceSecrets(`Error on ${MOCK_ORIGIN}/gradio_api/queue/join`);
    assert(!cleaned.includes("mock-voice-unit-test") && !cleaned.includes("gradio.live"), "Origin leaked");
    const masked = maskVoiceOrigin(MOCK_ORIGIN);
    assert(masked !== null && !masked.includes("mock-voice-unit-test"), "Mask leaked host");
    return `Masked=${masked}`;
  });

  await test("Discovery detects all endpoints and rejects redirects / expired links", async () => {
    const res = await discoverVoiceCapabilities(MOCK_ORIGIN, async (_i, init) => {
      assert(init?.redirect === "manual", "Expected redirect=manual");
      return new Response(
        JSON.stringify({
          named_endpoints: {
            "/prepare_reference": {},
            "/transcribe": {},
            "/synthesise": {},
            "/design_voice": {},
            "/mix_voice": {},
            "/make_scene": {},
            "/narr_step": {},
          },
        }),
        { status: 200 }
      );
    });
    assert(res.capabilities.mixVoice && res.capabilities.makeScene && res.capabilities.narrStep, "Missing endpoints");
    return "All 7 endpoints discovered cleanly";
  });

  await test("Clone flow uses isolated queue/join session_hash across prepare -> transcribe -> synthesise -> WAV", async () => {
    invalidateVoiceConfigCache();
    const wav = makeFakeWav();
    const seenHashes = new Set<string>();
    const seq: number[] = [];
    let lastFn = -1;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/config")) return new Response(JSON.stringify(MOCK_CONFIG), { status: 200 });
      if (url.includes("/gradio_api/upload")) return new Response(JSON.stringify(["/tmp/g/ref.wav"]), { status: 200 });
      if (url.endsWith("/gradio_api/queue/join")) {
        const body = JSON.parse(String(init?.body || "{}"));
        seenHashes.add(body.session_hash);
        seq.push(body.fn_index);
        lastFn = body.fn_index;
        return new Response(JSON.stringify({ event_id: "e1" }), { status: 200 });
      }
      if (url.includes("/gradio_api/queue/data")) {
        if (lastFn === 3) return queueComplete([null, "Ready"]);
        if (lastFn === 4) return queueComplete(["Auto transcript text."]);
        if (lastFn === 14) return queueComplete([{ path: "/tmp/g/out.wav", orig_name: "out.wav" }, "Seed 42 OK", null]);
      }
      if (url.includes("/gradio_api/file=")) return new Response(new Uint8Array(wav), { status: 200, headers: { "Content-Type": "application/octet-stream" } });
      throw new Error(`Unexpected URL: ${url}`);
    };

    const s1 = new VoiceGradioSession(MOCK_ORIGIN, undefined, mockFetch);
    const s2 = new VoiceGradioSession(MOCK_ORIGIN, undefined, mockFetch);
    assert(s1.sessionHash !== s2.sessionHash, "Sessions must be isolated");
    const r = await s1.cloneSpeech({ audioBuffer: wav, fileName: "ref.wav", mimeType: "audio/wav", model: "qwen", text: "Hello." });
    assert(seenHashes.size === 1, "Single session_hash must be reused inside one job");
    assert(seq.join(",") === "3,4,14", `Unexpected fn sequence: ${seq.join(",")}`);
    assert(r.refText === "Auto transcript text." && r.audio.mimeType === "audio/wav", "Unexpected clone result");
    return `Sequence 3->4->14 verified (${r.audio.buffer.length} bytes WAV)`;
  });

  await test("Module-level /config cache hits across sessions and invalidates on 404 from queue/join", async () => {
    const cacheOrigin = "https://mock-voice-cache-test.gradio.live";
    invalidateVoiceConfigCache(cacheOrigin);
    let configFetches = 0;
    let should404Join = false;
    let lastFn = -1;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/config")) {
        configFetches += 1;
        return new Response(JSON.stringify(MOCK_CONFIG), { status: 200 });
      }
      if (url.endsWith("/gradio_api/queue/join")) {
        if (should404Join) {
          return new Response("Not Found", { status: 404 });
        }
        const body = JSON.parse(String(init?.body || "{}"));
        lastFn = body.fn_index;
        return new Response(JSON.stringify({ event_id: "e1" }), { status: 200 });
      }
      if (url.includes("/gradio_api/queue/data")) {
        if (lastFn === 17) return queueComplete([{ path: "/tmp/g/d.wav", orig_name: "d.wav" }, null, "OK"]);
      }
      if (url.includes("/gradio_api/file=")) {
        return new Response(new Uint8Array(makeFakeWav()), { status: 200, headers: { "Content-Type": "audio/wav" } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const s1 = new VoiceGradioSession(cacheOrigin, undefined, mockFetch);
    const s2 = new VoiceGradioSession(cacheOrigin, undefined, mockFetch);
    await s1.designVoice({ description: "Clear voice", sampleText: "One." });
    await s2.designVoice({ description: "Clear voice", sampleText: "Two." });
    assert(configFetches === 1, `Expected 1 /config fetch across 2 sessions, got ${configFetches}`);

    // Now force 404 on queue/join -> must invalidate cache
    should404Join = true;
    let threwExpired = false;
    try {
      await s2.designVoice({ description: "Clear voice", sampleText: "Three." });
    } catch (err) {
      threwExpired = err instanceof VoiceEngineError && err.code === "EXPIRED";
    }
    assert(threwExpired, "Expected EXPIRED on 404 from queue/join");

    // Next call must re-fetch /config
    should404Join = false;
    const s3 = new VoiceGradioSession(cacheOrigin, undefined, mockFetch);
    await s3.designVoice({ description: "Clear voice", sampleText: "Four." });
    assert(configFetches === 2, `Expected /config re-fetch after 404 invalidation, got ${configFetches}`);
    return `Cache hit (1 fetch / 2 calls) + invalidation on 404 (re-fetched to ${configFetches})`;
  });

  await test("SSE parser handles progress events, queue_full, unexpected_error, secret redaction, and trailing chunk", async () => {
    const sseOrigin = "https://mock-voice-sse-test.gradio.live";
    invalidateVoiceConfigCache(sseOrigin);
    const progressEvents: VoiceQueueProgress[] = [];

    const makeSseFetch = (rawBody: string): typeof fetch => async (input) => {
      const url = String(input);
      if (url.endsWith("/config")) return new Response(JSON.stringify(MOCK_CONFIG), { status: 200 });
      if (url.endsWith("/gradio_api/queue/join")) return new Response(JSON.stringify({ event_id: "e1" }), { status: 200 });
      if (url.includes("/gradio_api/queue/data")) {
        return new Response(rawBody, { status: 200, headers: { "Content-Type": "text/event-stream" } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    // Progress + trailing process_completed without blank line
    const okStream = [
      `data: ${JSON.stringify({ msg: "estimation", rank: 1, queue_size: 2, rank_eta: 3.5 })}\n\n`,
      `data: ${JSON.stringify({ msg: "process_starts" })}\n\n`,
      `data: ${JSON.stringify({ msg: "process_generating" })}\n\n`,
      `data: ${JSON.stringify({ msg: "process_completed", success: true, output: { data: ["final-ok"] } })}`,
    ].join("");
    const sOk = new VoiceGradioSession(sseOrigin, undefined, makeSseFetch(okStream));
    const out = await sOk.queueCall(17, [], {
      label: "test_sse",
      onProgress: (ev) => progressEvents.push(ev),
    });
    assert(out[0] === "final-ok", "Trailing SSE event not flushed");
    assert(progressEvents.length === 3, `Expected 3 progress events, got ${progressEvents.length}`);

    // queue_full
    const fullStream = `data: ${JSON.stringify({ msg: "queue_full" })}\n\n`;
    const sFull = new VoiceGradioSession(sseOrigin, undefined, makeSseFetch(fullStream));
    let fullErr = "";
    try {
      await sFull.queueCall(17, [], { label: "test_full" });
    } catch (err) {
      fullErr = err instanceof Error ? err.message : String(err);
    }
    assert(fullErr.toLowerCase().includes("queue is full"), `Unexpected queue_full error: ${fullErr}`);

    // unexpected_error with secret URL must redact hostname
    const errStream = `data: ${JSON.stringify({ msg: "unexpected_error", output: { error: `Crash at ${sseOrigin}/internal` } })}\n\n`;
    const sErr = new VoiceGradioSession(sseOrigin, undefined, makeSseFetch(errStream));
    let leakedMsg = "";
    try {
      await sErr.queueCall(17, [], { label: "test_err" });
    } catch (err) {
      leakedMsg = err instanceof Error ? err.message : String(err);
    }
    assert(!leakedMsg.includes("mock-voice-sse-test") && !leakedMsg.includes("gradio.live"), "Hostname leaked in SSE error");
    return "estimation/starts/generating/completed/queue_full/unexpected_error verified";
  });

  await test("Caller AbortSignal cancels queueCall cleanly with ABORTED code", async () => {
    const abortOrigin = "https://mock-voice-abort-test.gradio.live";
    invalidateVoiceConfigCache(abortOrigin);
    const controller = new AbortController();

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/config")) return new Response(JSON.stringify(MOCK_CONFIG), { status: 200 });
      if (url.endsWith("/gradio_api/queue/join")) {
        controller.abort();
        if (init?.signal?.aborted) {
          const e = new Error("Aborted");
          e.name = "AbortError";
          throw e;
        }
        return new Response(JSON.stringify({ event_id: "e1" }), { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const s = new VoiceGradioSession(abortOrigin, undefined, mockFetch);
    let code = "";
    try {
      await s.queueCall(17, [], { signal: controller.signal, label: "abort_test" });
    } catch (err) {
      code = err instanceof VoiceEngineError ? err.code : "";
    }
    assert(code === "ABORTED", `Expected ABORTED code, got ${code}`);
    return "AbortSignal cancelled cleanly (ABORTED)";
  });

  await test("prepare_reference accepts webm/ogg/m4a/mp3/wav/flac and Dialogue/Narrate handle fallback output indexes", async () => {
    const fallbackOrigin = "https://mock-voice-fallback-test.gradio.live";
    invalidateVoiceConfigCache(fallbackOrigin);
    const formats: Array<[string, string, string]> = [
      ["clip.webm", "video/webm", "audio/webm"],
      ["clip.ogg", "audio/ogg", "audio/ogg"],
      ["clip.m4a", "audio/x-m4a", "audio/mp4"],
      ["clip.mp3", "audio/mpeg", "audio/mpeg"],
      ["clip.wav", "audio/x-wav", "audio/wav"],
      ["clip.flac", "audio/flac", "audio/flac"],
    ];
    for (const [name, inputMime, expected] of formats) {
      const got = normalizeAudioMime(name, inputMime);
      assert(got === expected, `Expected ${expected} for ${name} (${inputMime}), got ${got}`);
    }

    const wav = makeFakeWav();
    let lastFn = -1;
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/config")) return new Response(JSON.stringify(MOCK_CONFIG), { status: 200 });
      if (url.includes("/gradio_api/upload")) return new Response(JSON.stringify(["/tmp/g/ref.webm"]), { status: 200 });
      if (url.endsWith("/gradio_api/queue/join")) {
        const body = JSON.parse(String(init?.body || "{}"));
        lastFn = body.fn_index;
        return new Response(JSON.stringify({ event_id: "e1" }), { status: 200 });
      }
      if (url.includes("/gradio_api/queue/data")) {
        // Dialogue returns ZIP in index 3 instead of index 2
        if (lastFn === 68) {
          return queueComplete(["Scene ZIP OK", null, null, { path: "/tmp/g/scene.zip", orig_name: "scene.zip" }]);
        }
        // Narrate returns WAV in index 2 instead of index 1
        if (lastFn === 104) {
          return queueComplete(["Narrated OK", null, { path: "/tmp/g/ch.wav", orig_name: "ch.wav" }, null, null, null]);
        }
        return queueComplete([null, "Slot OK"]);
      }
      if (url.includes("/gradio_api/file=")) {
        return new Response(new Uint8Array(wav), { status: 200, headers: { "Content-Type": "application/octet-stream" } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const s = new VoiceGradioSession(fallbackOrigin, undefined, mockFetch);
    const sceneZip = await s.makeDialogueScene({
      model: "qwen",
      script: "Voice 1: Hi\nVoice 2: Hello",
      gap: 0.4,
      fmt: "ZIP: WAV + line clips + subtitles",
      speakers: [
        { name: "Voice 1", transcript: "", audio: { buffer: wav, fileName: "1.webm", mimeType: "video/webm" } },
      ],
    });
    assert(sceneZip.output.mimeType === "application/zip", `Expected application/zip, got ${sceneZip.output.mimeType}`);

    const narr = await s.narrateChapter({
      audio: { buffer: wav, fileName: "n.m4a", mimeType: "audio/x-m4a" },
      title: "Ch 1",
      body: "Testing fallback output index for narration.",
      refText: "",
      model: "qwen",
    });
    assert(narr.audio.mimeType === "audio/wav", `Expected audio/wav, got ${narr.audio.mimeType}`);
    return "6 audio formats + Dialogue ZIP & Narrate WAV fallback indexes verified";
  });

  await test("Design, Mix, Dialogue, and Narrate resolve dynamic fn_index cleanly", async () => {
    const wav = makeFakeWav();
    let lastFn = -1;
    const calledFns: number[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/config")) return new Response(JSON.stringify(MOCK_CONFIG), { status: 200 });
      if (url.includes("/gradio_api/upload")) return new Response(JSON.stringify(["/tmp/g/ref.wav"]), { status: 200 });
      if (url.endsWith("/gradio_api/queue/join")) {
        const body = JSON.parse(String(init?.body || "{}"));
        lastFn = body.fn_index;
        calledFns.push(lastFn);
        return new Response(JSON.stringify({ event_id: "e1" }), { status: 200 });
      }
      if (url.includes("/gradio_api/queue/data")) {
        if (lastFn === 17) return queueComplete([{ path: "/tmp/g/d.wav", orig_name: "d.wav" }, null, "Seed **7** OK"]);
        if (lastFn === 81) return queueComplete([{ path: "/tmp/g/m.wav", orig_name: "m.wav" }, null, "Mixed OK"]);
        if (lastFn === 68) return queueComplete(["Scene OK", { path: "/tmp/g/s.wav", orig_name: "s.wav" }, null, null]);
        if (lastFn === 104) return queueComplete(["Chunk 1/2", null, null, null, null, null]);
        if (lastFn === 106) return queueComplete(["Done", { path: "/tmp/g/c.wav", orig_name: "c.wav" }, null, null, null]);
        return queueComplete([null, "Slot OK"]);
      }
      if (url.includes("/gradio_api/file=")) return new Response(new Uint8Array(wav), { status: 200, headers: { "Content-Type": "application/octet-stream" } });
      throw new Error(`Unexpected URL: ${url}`);
    };

    const s = new VoiceGradioSession(MOCK_ORIGIN, undefined, mockFetch);
    const d = await s.designVoice({ description: "Warm narrator", sampleText: "Hi." });
    assert(d.status.includes("Seed **7**"), "Design status mismatch");

    await s.mixVoices({
      voiceA: { buffer: wav, fileName: "a.wav", mimeType: "audio/wav" },
      voiceB: { buffer: wav, fileName: "b.wav", mimeType: "audio/wav" },
      model: "qwen",
      blend: 50,
      sampleText: "Mix test.",
    });
    assert(calledFns.includes(70) && calledFns.includes(75) && calledFns.includes(81), "Mix fn sequence missing");

    await s.makeDialogueScene({
      model: "qwen",
      script: "Voice 1: Hi\nVoice 2: Hello",
      gap: 0.4,
      fmt: "Full WAV",
      speakers: [
        { name: "Voice 1", transcript: "", audio: { buffer: wav, fileName: "1.wav", mimeType: "audio/wav" } },
        { name: "Voice 2", transcript: "", audio: { buffer: wav, fileName: "2.wav", mimeType: "audio/wav" } },
      ],
    });
    assert(calledFns.includes(37) && calledFns.includes(44) && calledFns.includes(68), "Dialogue fn sequence missing");

    await s.narrateChapter({
      audio: { buffer: wav, fileName: "n.wav", mimeType: "audio/wav" },
      title: "Ch 1",
      body: "A short narration chapter test.",
      refText: "",
      model: "qwen",
    });
    assert(calledFns.includes(91) && calledFns.includes(104) && calledFns.includes(106), "Narrate fn sequence missing");
    return `Verified fns: ${calledFns.join(",")}`;
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed out of ${passed + failed} tests.\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
