import { randomUUID } from "crypto";

export type VoiceModelId = "qwen" | "zonos3-mini";

export const VOICE_ALLOWED_HOSTS = [".gradio.live", ".hf.space"] as const;
export const VOICE_MAX_REF_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
export const VOICE_MAX_OUTPUT_AUDIO_BYTES = 40 * 1024 * 1024; // 40 MB
export const VOICE_HEALTH_TIMEOUT_MS = 10_000;
export const VOICE_UPLOAD_TIMEOUT_MS = 30_000;
export const VOICE_SYNTH_TIMEOUT_MS = 240_000;

export const VOICE_ENDPOINT_MAP = {
  prepareReference: "/prepare_reference",
  transcribe: "/transcribe",
  synthesise: "/synthesise",
  designVoice: "/design_voice",
  mixVoice: "/mix_voice",
  makeScene: "/make_scene",
  narrStep: "/narr_step",
} as const;

export interface VoiceCapabilities {
  prepareReference: boolean;
  transcribe: boolean;
  synthesise: boolean;
  designVoice: boolean;
  mixVoice: boolean;
  makeScene: boolean;
  narrStep: boolean;
  endpoints: string[];
  models: Array<{ id: VoiceModelId; label: string; description: string }>;
}

export class VoiceEngineError extends Error {
  code:
    | "NOT_CONFIGURED"
    | "INVALID_ORIGIN"
    | "OFFLINE"
    | "EXPIRED"
    | "TIMEOUT"
    | "REDIRECT_BLOCKED"
    | "UPSTREAM_ERROR"
    | "OUTPUT_TOO_LARGE"
    | "INVALID_OUTPUT";
  statusCode: number;

  constructor(
    message: string,
    code: VoiceEngineError["code"],
    statusCode = 502
  ) {
    super(redactVoiceSecrets(message));
    this.name = "VoiceEngineError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function redactVoiceSecrets(input: string): string {
  if (!input) return input;
  return input
    .replace(/https?:\/\/[a-z0-9.-]+\.(?:gradio\.live|hf\.space)(?:\/[^\s"')>]*)?/gi, "[voice-engine]")
    .replace(/\b[a-z0-9-]+\.(?:gradio\.live|hf\.space)\b/gi, "[voice-engine]");
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "0.0.0.0" ||
    h === "::1" ||
    h === "[::1]" ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function validateVoiceOrigin(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new VoiceEngineError(
      "Voice Engine URL is required.",
      "INVALID_ORIGIN",
      400
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new VoiceEngineError(
      "Voice Engine URL must be a valid HTTPS origin (e.g. https://<tunnel>.gradio.live).",
      "INVALID_ORIGIN",
      400
    );
  }

  if (parsed.protocol !== "https:") {
    throw new VoiceEngineError(
      "Only HTTPS origins are allowed for Voice Engine.",
      "INVALID_ORIGIN",
      400
    );
  }

  if (parsed.username || parsed.password) {
    throw new VoiceEngineError(
      "Voice Engine URL must not contain embedded credentials.",
      "INVALID_ORIGIN",
      400
    );
  }

  if ((parsed.pathname && parsed.pathname !== "/") || parsed.search || parsed.hash) {
    throw new VoiceEngineError(
      "Voice Engine URL must be an origin only (no path, query string, or fragment).",
      "INVALID_ORIGIN",
      400
    );
  }

  if (parsed.port && parsed.port !== "443") {
    throw new VoiceEngineError(
      "Non-standard ports are not allowed for Voice Engine.",
      "INVALID_ORIGIN",
      400
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrLoopbackHost(host)) {
    throw new VoiceEngineError(
      "Private, loopback, or local hosts are blocked.",
      "INVALID_ORIGIN",
      400
    );
  }

  const isTrustedSuffix = VOICE_ALLOWED_HOSTS.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length
  );
  if (!isTrustedSuffix) {
    throw new VoiceEngineError(
      "Only trusted HTTPS *.gradio.live or *.hf.space origins are permitted.",
      "INVALID_ORIGIN",
      400
    );
  }

  return `https://${host}`;
}

export function maskVoiceOrigin(origin: string | null): string | null {
  if (!origin) return null;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname;
    const parts = host.split(".");
    if (parts.length >= 3) {
      const sub = parts[0];
      const rest = parts.slice(1).join(".");
      const prefix = sub.length > 4 ? sub.slice(0, 4) : sub.slice(0, 2);
      return `https://${prefix}…${rest}`;
    }
    return `https://…${host.slice(-6)}`;
  } catch {
    return "https://[configured]";
  }
}

function createTimeoutController(ms: number, parent?: AbortSignal): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("timeout")), ms);
  const onParentAbort = () => controller.abort(parent?.reason);
  if (parent) {
    if (parent.aborted) {
      controller.abort(parent.reason);
    } else {
      parent.addEventListener("abort", onParentAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (parent) parent.removeEventListener("abort", onParentAbort);
    },
  };
}

function assertNoRedirect(res: Response): void {
  if (res.status >= 300 && res.status < 400) {
    throw new VoiceEngineError(
      "Voice Engine returned a redirect, which is blocked for security.",
      "REDIRECT_BLOCKED",
      502
    );
  }
}

export async function discoverVoiceCapabilities(
  rawOrigin: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ capabilities: VoiceCapabilities; latencyMs: number }> {
  const origin = validateVoiceOrigin(rawOrigin);
  const start = Date.now();
  const { signal, cleanup } = createTimeoutController(VOICE_HEALTH_TIMEOUT_MS);

  try {
    const res = await fetchImpl(`${origin}/gradio_api/info`, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: { Accept: "application/json" },
    });
    assertNoRedirect(res);

    if (res.status === 404 || res.status === 410) {
      throw new VoiceEngineError(
        "Voice Engine link appears expired or unavailable (HTTP " + res.status + ").",
        "EXPIRED",
        503
      );
    }
    if (!res.ok) {
      throw new VoiceEngineError(
        `Voice Engine health check failed (HTTP ${res.status}).`,
        "OFFLINE",
        503
      );
    }

    const data = (await res.json()) as {
      named_endpoints?: Record<string, unknown>;
    };
    const names = Object.keys(data?.named_endpoints || {});
    const has = (ep: string) => names.includes(ep);

    const capabilities: VoiceCapabilities = {
      prepareReference: has(VOICE_ENDPOINT_MAP.prepareReference),
      transcribe: has(VOICE_ENDPOINT_MAP.transcribe),
      synthesise: has(VOICE_ENDPOINT_MAP.synthesise),
      designVoice: has(VOICE_ENDPOINT_MAP.designVoice),
      mixVoice: has(VOICE_ENDPOINT_MAP.mixVoice),
      makeScene: has(VOICE_ENDPOINT_MAP.makeScene),
      narrStep: has(VOICE_ENDPOINT_MAP.narrStep),
      endpoints: Object.values(VOICE_ENDPOINT_MAP).filter((ep) => has(ep)),
      models: [
        {
          id: "qwen",
          label: "Qwen3-TTS 1.7B",
          description: "High-clarity voice cloning, design & expressive speech.",
        },
        {
          id: "zonos3-mini",
          label: "Zonos3-mini",
          description: "Fast expressive synthesis with speaker embedding support.",
        },
      ],
    };

    return { capabilities, latencyMs: Date.now() - start };
  } catch (err) {
    if (err instanceof VoiceEngineError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (err instanceof Error && err.name === "AbortError") {
      throw new VoiceEngineError(
        "Voice Engine connection timed out.",
        "TIMEOUT",
        504
      );
    }
    throw new VoiceEngineError(
      `Voice Engine is unreachable: ${redactVoiceSecrets(msg)}`,
      "OFFLINE",
      503
    );
  } finally {
    cleanup();
  }
}

export interface GradioFileRef {
  path: string;
  url?: string;
  orig_name?: string;
  mime_type?: string;
  size?: number;
  meta?: { _type: "gradio.FileData" };
}

function parseSSEDataPayload(raw: string): { event: string; data: unknown } {
  const lines = raw.split(/\r?\n/);
  let currentEvent = "message";
  let lastData: unknown = null;

  for (const line of lines) {
    if (line.startsWith("event:")) {
      currentEvent = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      const jsonText = line.slice(5).trim();
      if (!jsonText) continue;
      try {
        lastData = JSON.parse(jsonText);
      } catch {
        lastData = jsonText;
      }
      if (currentEvent === "complete" || currentEvent === "error") {
        return { event: currentEvent, data: lastData };
      }
    }
  }
  return { event: currentEvent, data: lastData };
}

function stripMarkdownNoise(text: unknown): string {
  if (typeof text !== "string") return "";
  return redactVoiceSecrets(text.trim());
}

function extractStatusFromOutputs(outputs: unknown[]): string {
  // Real Gradio 5 responses may place status Markdown at index 1 or 2 with nulls between
  for (let i = outputs.length - 1; i >= 1; i -= 1) {
    const item = outputs[i];
    if (typeof item === "string" && item.trim()) {
      return stripMarkdownNoise(item);
    }
  }
  return "";
}

export class VoiceGradioSession {
  readonly origin: string;
  readonly sessionHash: string;
  private readonly fetchImpl: typeof fetch;

  constructor(rawOrigin: string, sessionHash?: string, fetchImpl: typeof fetch = fetch) {
    this.origin = validateVoiceOrigin(rawOrigin);
    this.sessionHash = sessionHash || randomUUID().replace(/-/g, "");
    this.fetchImpl = fetchImpl;
  }

  async uploadAudio(
    buffer: Buffer,
    fileName: string,
    mimeType: string,
    signal?: AbortSignal
  ): Promise<GradioFileRef> {
    if (buffer.length === 0) {
      throw new VoiceEngineError("Uploaded audio file is empty.", "INVALID_OUTPUT", 400);
    }
    if (buffer.length > VOICE_MAX_REF_UPLOAD_BYTES) {
      throw new VoiceEngineError(
        "Reference audio exceeds the 15 MB upload limit.",
        "OUTPUT_TOO_LARGE",
        413
      );
    }

    const uploadId = randomUUID().replace(/-/g, "").slice(0, 12);
    const formData = new FormData();
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_") || "reference.wav";
    const blob = new Blob([new Uint8Array(buffer)], {
      type: mimeType || "audio/wav",
    });
    formData.append("files", blob, safeName);

    const t = createTimeoutController(VOICE_UPLOAD_TIMEOUT_MS, signal);
    try {
      const res = await this.fetchImpl(
        `${this.origin}/gradio_api/upload?upload_id=${encodeURIComponent(uploadId)}`,
        {
          method: "POST",
          body: formData,
          redirect: "manual",
          signal: t.signal,
        }
      );
      assertNoRedirect(res);
      if (res.status === 404 || res.status === 410) {
        throw new VoiceEngineError(
          "Voice Engine upload endpoint expired or unavailable.",
          "EXPIRED",
          503
        );
      }
      if (!res.ok) {
        throw new VoiceEngineError(
          `Failed to upload reference audio to Voice Engine (HTTP ${res.status}).`,
          "UPSTREAM_ERROR",
          502
        );
      }
      const paths = (await res.json()) as string[];
      const remotePath = Array.isArray(paths) ? paths[0] : null;
      if (!remotePath || typeof remotePath !== "string") {
        throw new VoiceEngineError(
          "Voice Engine did not return an uploaded file reference.",
          "INVALID_OUTPUT",
          502
        );
      }
      return {
        path: remotePath,
        orig_name: safeName,
        mime_type: mimeType || "audio/wav",
        size: buffer.length,
        meta: { _type: "gradio.FileData" },
      };
    } catch (err) {
      if (err instanceof VoiceEngineError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new VoiceEngineError("Audio upload timed out.", "TIMEOUT", 504);
      }
      throw new VoiceEngineError(
        `Audio upload failed: ${err instanceof Error ? redactVoiceSecrets(err.message) : "network error"}`,
        "OFFLINE",
        503
      );
    } finally {
      t.cleanup();
    }
  }

  async callEndpoint(
    endpointName: string,
    data: unknown[],
    options?: {
      timeoutMs?: number;
      signal?: AbortSignal;
      includeSessionHash?: boolean;
    }
  ): Promise<unknown[]> {
    const cleanName = endpointName.replace(/^\/+/, "");
    const timeoutMs = options?.timeoutMs ?? VOICE_SYNTH_TIMEOUT_MS;
    const includeSessionHash = Boolean(options?.includeSessionHash);
    const t = createTimeoutController(timeoutMs, options?.signal);

    const requestBody: Record<string, unknown> = includeSessionHash
      ? { data, session_hash: this.sessionHash }
      : { data };

    try {
      const startRes = await this.fetchImpl(
        `${this.origin}/gradio_api/call/${encodeURIComponent(cleanName)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
          redirect: "manual",
          signal: t.signal,
        }
      );
      assertNoRedirect(startRes);

      if (startRes.status === 404 || startRes.status === 410) {
        throw new VoiceEngineError(
          "Voice Engine endpoint expired or not available.",
          "EXPIRED",
          503
        );
      }
      if (!startRes.ok) {
        throw new VoiceEngineError(
          `Voice Engine rejected request for /${cleanName} (HTTP ${startRes.status}).`,
          "UPSTREAM_ERROR",
          502
        );
      }

      const startJson = (await startRes.json()) as { event_id?: string };
      const eventId = startJson?.event_id;
      if (!eventId || typeof eventId !== "string") {
        throw new VoiceEngineError(
          `Voice Engine did not return an event ID for /${cleanName}.`,
          "INVALID_OUTPUT",
          502
        );
      }

      const streamRes = await this.fetchImpl(
        `${this.origin}/gradio_api/call/${encodeURIComponent(cleanName)}/${encodeURIComponent(eventId)}`,
        {
          method: "GET",
          headers: { Accept: "text/event-stream" },
          redirect: "manual",
          signal: t.signal,
        }
      );
      assertNoRedirect(streamRes);

      if (!streamRes.ok) {
        throw new VoiceEngineError(
          `Voice Engine stream failed for /${cleanName} (HTTP ${streamRes.status}).`,
          "UPSTREAM_ERROR",
          502
        );
      }

      const text = await streamRes.text();
      const parsed = parseSSEDataPayload(text);
      if (parsed.event === "error") {
        const errMsg =
          typeof parsed.data === "string"
            ? parsed.data
            : JSON.stringify(parsed.data || "Generation failed.");
        throw new VoiceEngineError(
          `Voice Engine error: ${redactVoiceSecrets(errMsg)}`,
          "UPSTREAM_ERROR",
          502
        );
      }
      if (!Array.isArray(parsed.data)) {
        throw new VoiceEngineError(
          `Voice Engine returned unexpected output for /${cleanName}.`,
          "INVALID_OUTPUT",
          502
        );
      }
      return parsed.data;
    } catch (err) {
      if (err instanceof VoiceEngineError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new VoiceEngineError(
          `Voice Engine timed out waiting for /${cleanName}.`,
          "TIMEOUT",
          504
        );
      }
      throw new VoiceEngineError(
        `Voice Engine call failed: ${err instanceof Error ? redactVoiceSecrets(err.message) : "network error"}`,
        "OFFLINE",
        503
      );
    } finally {
      t.cleanup();
    }
  }

  async downloadOutputAudio(
    fileOutput: unknown,
    signal?: AbortSignal
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    let remotePath: string | null = null;
    let origName = "aster-voice.wav";
    let mimeHint = "audio/wav";

    if (typeof fileOutput === "string") {
      remotePath = fileOutput;
    } else if (fileOutput && typeof fileOutput === "object") {
      const ref = fileOutput as GradioFileRef;
      if (typeof ref.path === "string" && ref.path) {
        remotePath = ref.path;
      } else if (typeof ref.url === "string" && ref.url) {
        const urlObj = new URL(ref.url, this.origin);
        if (urlObj.origin !== this.origin) {
          throw new VoiceEngineError(
            "Output audio URL pointed to an untrusted origin.",
            "REDIRECT_BLOCKED",
            502
          );
        }
        remotePath = urlObj.pathname.replace(/^\/gradio_api\/file=/, "");
      }
      if (typeof ref.orig_name === "string" && ref.orig_name) {
        origName = ref.orig_name.replace(/[^a-zA-Z0-9._-]/g, "_");
      }
      if (typeof ref.mime_type === "string" && ref.mime_type.startsWith("audio/")) {
        mimeHint = ref.mime_type;
      }
    }

    if (!remotePath) {
      throw new VoiceEngineError(
        "Voice Engine did not return an audio file.",
        "INVALID_OUTPUT",
        502
      );
    }

    const downloadUrl = `${this.origin}/gradio_api/file=${encodeURIComponent(remotePath).replace(/%2F/g, "/")}`;
    const t = createTimeoutController(VOICE_UPLOAD_TIMEOUT_MS, signal);
    try {
      const res = await this.fetchImpl(downloadUrl, {
        method: "GET",
        redirect: "manual",
        signal: t.signal,
      });
      assertNoRedirect(res);
      if (!res.ok) {
        throw new VoiceEngineError(
          `Failed to retrieve generated audio (HTTP ${res.status}).`,
          "UPSTREAM_ERROR",
          502
        );
      }

      const contentLength = Number(res.headers.get("content-length") || 0);
      if (contentLength > VOICE_MAX_OUTPUT_AUDIO_BYTES) {
        throw new VoiceEngineError(
          "Generated audio exceeded the maximum allowed size.",
          "OUTPUT_TOO_LARGE",
          502
        );
      }

      const arrayBuffer = await res.arrayBuffer();
      if (arrayBuffer.byteLength > VOICE_MAX_OUTPUT_AUDIO_BYTES) {
        throw new VoiceEngineError(
          "Generated audio exceeded the maximum allowed size.",
          "OUTPUT_TOO_LARGE",
          502
        );
      }
      if (arrayBuffer.byteLength === 0) {
        throw new VoiceEngineError(
          "Generated audio file was empty.",
          "INVALID_OUTPUT",
          502
        );
      }

      const contentType = res.headers.get("content-type") || "";
      const mimeType = contentType.startsWith("audio/") ? contentType.split(";")[0] : mimeHint;
      return {
        buffer: Buffer.from(arrayBuffer),
        mimeType,
        fileName: origName.endsWith(".wav") || origName.endsWith(".mp3") ? origName : `${origName}.wav`,
      };
    } catch (err) {
      if (err instanceof VoiceEngineError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new VoiceEngineError("Audio download timed out.", "TIMEOUT", 504);
      }
      throw new VoiceEngineError(
        `Audio download failed: ${err instanceof Error ? redactVoiceSecrets(err.message) : "network error"}`,
        "OFFLINE",
        503
      );
    } finally {
      t.cleanup();
    }
  }

  async prepareAndTranscribe(
    buffer: Buffer,
    fileName: string,
    mimeType: string,
    signal?: AbortSignal
  ): Promise<{ transcript: string; status: string }> {
    const fileRef = await this.uploadAudio(buffer, fileName, mimeType, signal);
    const prepOut = await this.callEndpoint(
      VOICE_ENDPOINT_MAP.prepareReference,
      [fileRef],
      { timeoutMs: 60_000, signal, includeSessionHash: true }
    );
    const prepStatus = stripMarkdownNoise(prepOut[0]);

    const transOut = await this.callEndpoint(
      VOICE_ENDPOINT_MAP.transcribe,
      [],
      { timeoutMs: 90_000, signal, includeSessionHash: true }
    );
    const transcript = typeof transOut[0] === "string" ? transOut[0].trim() : "";
    return { transcript, status: prepStatus };
  }

  async cloneSpeech(
    params: {
      audioBuffer: Buffer;
      fileName: string;
      mimeType: string;
      model: VoiceModelId;
      text: string;
      refText?: string;
      seed?: number;
      xvecOnly?: boolean;
      temperature?: number;
    },
    signal?: AbortSignal
  ): Promise<{
    audio: { buffer: Buffer; mimeType: string; fileName: string };
    status: string;
    refText: string;
  }> {
    const fileRef = await this.uploadAudio(
      params.audioBuffer,
      params.fileName,
      params.mimeType,
      signal
    );

    await this.callEndpoint(
      VOICE_ENDPOINT_MAP.prepareReference,
      [fileRef],
      { timeoutMs: 60_000, signal, includeSessionHash: true }
    );

    let refText = (params.refText || "").trim();
    if (!refText && !params.xvecOnly) {
      const transOut = await this.callEndpoint(
        VOICE_ENDPOINT_MAP.transcribe,
        [],
        { timeoutMs: 90_000, signal, includeSessionHash: true }
      );
      refText = typeof transOut[0] === "string" ? transOut[0].trim() : "";
    }

    const synthOut = await this.callEndpoint(
      VOICE_ENDPOINT_MAP.synthesise,
      [
        params.model,
        params.text,
        refText,
        Number.isFinite(params.seed) ? Math.trunc(params.seed!) : -1,
        Boolean(params.xvecOnly),
        Number.isFinite(params.temperature) ? Math.min(1.2, Math.max(0.1, params.temperature!)) : 0.9,
      ],
      { timeoutMs: VOICE_SYNTH_TIMEOUT_MS, signal, includeSessionHash: true }
    );

    const audio = await this.downloadOutputAudio(synthOut[0], signal);
    const status = extractStatusFromOutputs(synthOut);
    return { audio, status, refText };
  }

  async designVoice(
    params: {
      description: string;
      sampleText: string;
      seed?: number;
      temperature?: number;
    },
    signal?: AbortSignal
  ): Promise<{
    audio: { buffer: Buffer; mimeType: string; fileName: string };
    status: string;
  }> {
    const temp = Number.isFinite(params.temperature)
      ? Math.min(1.2, Math.max(0.1, params.temperature!))
      : 0.9;

    // Gradio 5 /gradio_api/call/design_voice rejects arbitrary session_hash with HTTP 404
    const out = await this.callEndpoint(
      VOICE_ENDPOINT_MAP.designVoice,
      [
        params.description,
        params.sampleText,
        Number.isFinite(params.seed) ? Math.trunc(params.seed!) : -1,
        temp,
      ],
      { timeoutMs: VOICE_SYNTH_TIMEOUT_MS, signal, includeSessionHash: false }
    );

    const audio = await this.downloadOutputAudio(out[0], signal);
    const status = extractStatusFromOutputs(out);
    return { audio, status };
  }
}
