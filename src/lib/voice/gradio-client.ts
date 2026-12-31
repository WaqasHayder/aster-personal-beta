import { randomUUID } from "crypto";

export type VoiceModelId = "qwen" | "zonos3-mini";

export const VOICE_ALLOWED_HOSTS = [".gradio.live", ".hf.space"] as const;
export const VOICE_MAX_REF_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
export const VOICE_MAX_OUTPUT_AUDIO_BYTES = 60 * 1024 * 1024; // 60 MB (scenes / chapters / ZIP)
export const VOICE_HEALTH_TIMEOUT_MS = 10_000;
export const VOICE_UPLOAD_TIMEOUT_MS = 30_000;
export const VOICE_SYNTH_TIMEOUT_MS = 260_000;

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
    throw new VoiceEngineError("Voice Engine URL is required.", "INVALID_ORIGIN", 400);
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

function stripMarkdownNoise(text: unknown): string {
  if (typeof text !== "string") return "";
  return redactVoiceSecrets(text.trim());
}

function extractStatusFromOutputs(outputs: unknown[]): string {
  for (let i = outputs.length - 1; i >= 0; i -= 1) {
    const item = outputs[i];
    if (typeof item === "string" && item.trim()) {
      return stripMarkdownNoise(item);
    }
  }
  return "";
}

function clampTemp(temperature?: number): number {
  if (!Number.isFinite(temperature)) return 0.9;
  return Math.min(1.2, Math.max(0.1, temperature!));
}

function normSeed(seed?: number): number {
  return Number.isFinite(seed) ? Math.trunc(seed!) : -1;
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
        `Voice Engine link appears expired or unavailable (HTTP ${res.status}).`,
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
      throw new VoiceEngineError("Voice Engine connection timed out.", "TIMEOUT", 504);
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

interface GradioDependency {
  id: number;
  api_name?: string | false;
  inputs?: number[];
  outputs?: number[];
}

interface GradioConfigMap {
  byApi: Map<string, GradioDependency>;
  byOutputState: Map<number, GradioDependency[]>;
}

function parseErrorPayload(raw: unknown): string {
  if (typeof raw === "string") return redactVoiceSecrets(raw);
  if (raw && typeof raw === "object") {
    const rec = raw as Record<string, unknown>;
    if (typeof rec.error === "string" && rec.error.trim()) {
      return redactVoiceSecrets(rec.error.trim());
    }
    if (typeof rec.message === "string" && rec.message.trim()) {
      return redactVoiceSecrets(rec.message.trim());
    }
    try {
      return redactVoiceSecrets(JSON.stringify(raw));
    } catch {
      return "Voice Engine returned an error.";
    }
  }
  return "Voice Engine returned an error.";
}

export class VoiceGradioSession {
  readonly origin: string;
  readonly sessionHash: string;
  private readonly fetchImpl: typeof fetch;
  private configMap: GradioConfigMap | null = null;

  constructor(rawOrigin: string, sessionHash?: string, fetchImpl: typeof fetch = fetch) {
    this.origin = validateVoiceOrigin(rawOrigin);
    this.sessionHash = sessionHash || `aster_${randomUUID().replace(/-/g, "")}`;
    this.fetchImpl = fetchImpl;
  }

  private async loadConfigMap(signal?: AbortSignal): Promise<GradioConfigMap> {
    if (this.configMap) return this.configMap;
    const t = createTimeoutController(VOICE_HEALTH_TIMEOUT_MS, signal);
    try {
      const res = await this.fetchImpl(`${this.origin}/config`, {
        method: "GET",
        redirect: "manual",
        signal: t.signal,
        headers: { Accept: "application/json" },
      });
      assertNoRedirect(res);
      if (res.status === 404 || res.status === 410) {
        throw new VoiceEngineError(
          "Voice Engine link expired or unavailable.",
          "EXPIRED",
          503
        );
      }
      if (!res.ok) {
        throw new VoiceEngineError(
          `Failed to read Voice Engine configuration (HTTP ${res.status}).`,
          "OFFLINE",
          503
        );
      }

      const cfg = (await res.json()) as { dependencies?: GradioDependency[] };
      const deps = Array.isArray(cfg.dependencies) ? cfg.dependencies : [];
      const byApi = new Map<string, GradioDependency>();
      const byOutputState = new Map<number, GradioDependency[]>();

      for (const d of deps) {
        if (typeof d.api_name === "string" && d.api_name && !byApi.has(d.api_name)) {
          byApi.set(d.api_name, d);
        }
        if (Array.isArray(d.outputs)) {
          for (const outId of d.outputs) {
            const list = byOutputState.get(outId) || [];
            list.push(d);
            byOutputState.set(outId, list);
          }
        }
      }

      this.configMap = { byApi, byOutputState };
      return this.configMap;
    } catch (err) {
      if (err instanceof VoiceEngineError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new VoiceEngineError("Voice Engine config timed out.", "TIMEOUT", 504);
      }
      throw new VoiceEngineError(
        `Voice Engine is unreachable: ${err instanceof Error ? redactVoiceSecrets(err.message) : "network error"}`,
        "OFFLINE",
        503
      );
    } finally {
      t.cleanup();
    }
  }

  private async getFn(apiName: string, signal?: AbortSignal): Promise<GradioDependency> {
    const map = await this.loadConfigMap(signal);
    const clean = apiName.replace(/^\/+/, "");
    const dep = map.byApi.get(clean);
    if (!dep) {
      throw new VoiceEngineError(
        `Voice Engine does not expose /${clean}.`,
        "INVALID_OUTPUT",
        502
      );
    }
    return dep;
  }

  private async findUploadProducer(stateId: number, signal?: AbortSignal): Promise<GradioDependency> {
    const map = await this.loadConfigMap(signal);
    const candidates = map.byOutputState.get(stateId) || [];
    // Prefer prepare_reference* producers, else first 1-input producer (e.g. Mix upload slot)
    const prep = candidates.find(
      (c) => typeof c.api_name === "string" && c.api_name.startsWith("prepare_reference")
    );
    if (prep) return prep;
    const singleInput = candidates.find((c) => Array.isArray(c.inputs) && c.inputs.length === 1);
    if (singleInput) return singleInput;
    throw new VoiceEngineError(
      "Could not resolve Voice Engine audio slot handler.",
      "INVALID_OUTPUT",
      502
    );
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

  /**
   * Executes a Gradio 5 function via official /gradio_api/queue/join + /gradio_api/queue/data
   * so gr.State persists safely inside this job's unique session_hash only.
   */
  async queueCall(
    fnIndex: number,
    data: unknown[],
    options?: { timeoutMs?: number; signal?: AbortSignal; label?: string }
  ): Promise<unknown[]> {
    const timeoutMs = options?.timeoutMs ?? VOICE_SYNTH_TIMEOUT_MS;
    const label = options?.label || `fn_${fnIndex}`;
    const t = createTimeoutController(timeoutMs, options?.signal);

    try {
      const joinRes = await this.fetchImpl(`${this.origin}/gradio_api/queue/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data,
          fn_index: fnIndex,
          session_hash: this.sessionHash,
        }),
        redirect: "manual",
        signal: t.signal,
      });
      assertNoRedirect(joinRes);

      if (joinRes.status === 404 || joinRes.status === 410) {
        throw new VoiceEngineError(
          "Voice Engine queue endpoint expired or unavailable.",
          "EXPIRED",
          503
        );
      }
      if (!joinRes.ok) {
        throw new VoiceEngineError(
          `Voice Engine rejected ${label} (HTTP ${joinRes.status}).`,
          "UPSTREAM_ERROR",
          502
        );
      }

      const dataRes = await this.fetchImpl(
        `${this.origin}/gradio_api/queue/data?session_hash=${encodeURIComponent(this.sessionHash)}`,
        {
          method: "GET",
          headers: { Accept: "text/event-stream" },
          redirect: "manual",
          signal: t.signal,
        }
      );
      assertNoRedirect(dataRes);
      if (!dataRes.ok || !dataRes.body) {
        throw new VoiceEngineError(
          `Voice Engine stream failed for ${label} (HTTP ${dataRes.status}).`,
          "UPSTREAM_ERROR",
          502
        );
      }

      const reader = dataRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split(/\r?\n\r?\n/);
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          const dataLine = chunk
            .split(/\r?\n/)
            .find((line) => line.startsWith("data:"));
          if (!dataLine) continue;

          let msg: { msg?: string; success?: boolean; output?: { data?: unknown[]; error?: unknown } };
          try {
            msg = JSON.parse(dataLine.slice(5).trim());
          } catch {
            continue;
          }

          if (msg.msg === "process_completed") {
            await reader.cancel().catch(() => undefined);
            if (!msg.success) {
              throw new VoiceEngineError(
                parseErrorPayload(msg.output),
                "UPSTREAM_ERROR",
                422
              );
            }
            if (!Array.isArray(msg.output?.data)) {
              throw new VoiceEngineError(
                `Voice Engine returned unexpected output for ${label}.`,
                "INVALID_OUTPUT",
                502
              );
            }
            return msg.output.data;
          }

          if (msg.msg === "queue_full") {
            await reader.cancel().catch(() => undefined);
            throw new VoiceEngineError(
              "Voice Engine queue is full. Please try again in a moment.",
              "UPSTREAM_ERROR",
              503
            );
          }

          if (msg.msg === "unexpected_error") {
            await reader.cancel().catch(() => undefined);
            throw new VoiceEngineError(
              parseErrorPayload(msg.output || msg),
              "UPSTREAM_ERROR",
              502
            );
          }
        }
      }

      throw new VoiceEngineError(
        `Voice Engine stream closed before ${label} completed.`,
        "UPSTREAM_ERROR",
        502
      );
    } catch (err) {
      if (err instanceof VoiceEngineError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new VoiceEngineError(
          `Voice Engine timed out waiting for ${label}.`,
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

  async downloadOutputFile(
    fileOutput: unknown,
    fallbackName = "aster-voice.wav",
    fallbackMime = "audio/wav",
    signal?: AbortSignal
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    let remotePath: string | null = null;
    let origName = fallbackName;
    let mimeHint = fallbackMime;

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
            "Output file URL pointed to an untrusted origin.",
            "REDIRECT_BLOCKED",
            502
          );
        }
        remotePath = urlObj.pathname.replace(/^\/gradio_api\/file=/, "");
      }
      if (typeof ref.orig_name === "string" && ref.orig_name) {
        origName = ref.orig_name.replace(/[^a-zA-Z0-9._-]/g, "_");
      }
      if (typeof ref.mime_type === "string" && ref.mime_type && ref.mime_type !== "application/octet-stream") {
        mimeHint = ref.mime_type;
      }
    }

    if (!remotePath) {
      throw new VoiceEngineError(
        "Voice Engine did not return an output file.",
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
          `Failed to retrieve generated output (HTTP ${res.status}).`,
          "UPSTREAM_ERROR",
          502
        );
      }

      const contentLength = Number(res.headers.get("content-length") || 0);
      if (contentLength > VOICE_MAX_OUTPUT_AUDIO_BYTES) {
        throw new VoiceEngineError(
          "Generated output exceeded the maximum allowed size.",
          "OUTPUT_TOO_LARGE",
          502
        );
      }

      const arrayBuffer = await res.arrayBuffer();
      if (arrayBuffer.byteLength > VOICE_MAX_OUTPUT_AUDIO_BYTES) {
        throw new VoiceEngineError(
          "Generated output exceeded the maximum allowed size.",
          "OUTPUT_TOO_LARGE",
          502
        );
      }
      if (arrayBuffer.byteLength === 0) {
        throw new VoiceEngineError("Generated output file was empty.", "INVALID_OUTPUT", 502);
      }

      const ct = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const mimeType =
        ct && ct !== "application/octet-stream"
          ? ct
          : origName.endsWith(".zip")
            ? "application/zip"
            : origName.endsWith(".mp3")
              ? "audio/mpeg"
              : mimeHint;
      return {
        buffer: Buffer.from(arrayBuffer),
        mimeType,
        fileName: origName,
      };
    } catch (err) {
      if (err instanceof VoiceEngineError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new VoiceEngineError("Output download timed out.", "TIMEOUT", 504);
      }
      throw new VoiceEngineError(
        `Output download failed: ${err instanceof Error ? redactVoiceSecrets(err.message) : "network error"}`,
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
    const prepFn = await this.getFn("prepare_reference", signal);
    const prepOut = await this.queueCall(prepFn.id, [fileRef], {
      timeoutMs: 60_000,
      signal,
      label: "/prepare_reference",
    });
    const prepStatus = extractStatusFromOutputs(prepOut);

    const transFn = await this.getFn("transcribe", signal);
    const transOut = await this.queueCall(transFn.id, [null], {
      timeoutMs: 90_000,
      signal,
      label: "/transcribe",
    });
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
    const prepFn = await this.getFn("prepare_reference", signal);
    await this.queueCall(prepFn.id, [fileRef], {
      timeoutMs: 60_000,
      signal,
      label: "/prepare_reference",
    });

    let refText = (params.refText || "").trim();
    if (!refText && !params.xvecOnly) {
      const transFn = await this.getFn("transcribe", signal);
      const transOut = await this.queueCall(transFn.id, [null], {
        timeoutMs: 90_000,
        signal,
        label: "/transcribe",
      });
      refText = typeof transOut[0] === "string" ? transOut[0].trim() : "";
    }

    const synthFn = await this.getFn("synthesise", signal);
    // IN: [model, text, state, ref_text, seed, xvec_only, temperature]
    const synthOut = await this.queueCall(
      synthFn.id,
      [
        params.model,
        params.text,
        null,
        refText,
        normSeed(params.seed),
        Boolean(params.xvecOnly),
        clampTemp(params.temperature),
      ],
      { timeoutMs: VOICE_SYNTH_TIMEOUT_MS, signal, label: "/synthesise" }
    );

    const audio = await this.downloadOutputFile(synthOut[0], "aster-clone.wav", "audio/wav", signal);
    return { audio, status: extractStatusFromOutputs(synthOut), refText };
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
    const designFn = await this.getFn("design_voice", signal);
    const out = await this.queueCall(
      designFn.id,
      [
        params.description,
        params.sampleText,
        normSeed(params.seed),
        clampTemp(params.temperature),
      ],
      { timeoutMs: VOICE_SYNTH_TIMEOUT_MS, signal, label: "/design_voice" }
    );

    const audio = await this.downloadOutputFile(out[0], "aster-design.wav", "audio/wav", signal);
    return { audio, status: extractStatusFromOutputs(out) };
  }

  async mixVoices(
    params: {
      voiceA: { buffer: Buffer; fileName: string; mimeType: string };
      voiceB: { buffer: Buffer; fileName: string; mimeType: string };
      model: VoiceModelId;
      blend: number;
      sampleText: string;
      seed?: number;
      temperature?: number;
    },
    signal?: AbortSignal
  ): Promise<{
    audio: { buffer: Buffer; mimeType: string; fileName: string };
    status: string;
  }> {
    const mixFn = await this.getFn("mix_voice", signal);
    const inputs = mixFn.inputs || [];
    if (inputs.length < 3) {
      throw new VoiceEngineError("Voice Mix endpoint schema mismatch.", "INVALID_OUTPUT", 502);
    }

    const [refA, refB] = await Promise.all([
      this.uploadAudio(params.voiceA.buffer, params.voiceA.fileName, params.voiceA.mimeType, signal),
      this.uploadAudio(params.voiceB.buffer, params.voiceB.fileName, params.voiceB.mimeType, signal),
    ]);

    const slotA = await this.findUploadProducer(inputs[1], signal);
    const slotB = await this.findUploadProducer(inputs[2], signal);

    await this.queueCall(slotA.id, [refA], { timeoutMs: 60_000, signal, label: "mix_slot_a" });
    await this.queueCall(slotB.id, [refB], { timeoutMs: 60_000, signal, label: "mix_slot_b" });

    // IN: [model, stateA, stateB, blend, sample_text, seed, temperature]
    const out = await this.queueCall(
      mixFn.id,
      [
        params.model,
        null,
        null,
        Math.min(100, Math.max(0, Math.round(params.blend))),
        params.sampleText,
        normSeed(params.seed),
        clampTemp(params.temperature),
      ],
      { timeoutMs: VOICE_SYNTH_TIMEOUT_MS, signal, label: "/mix_voice" }
    );

    const audio = await this.downloadOutputFile(out[0], "aster-mix.wav", "audio/wav", signal);
    return { audio, status: extractStatusFromOutputs(out) };
  }

  async makeDialogueScene(
    params: {
      model: VoiceModelId;
      script: string;
      gap: number;
      seed?: number;
      fmt: "Full WAV" | "ZIP: WAV + line clips + subtitles";
      temperature?: number;
      xvecOnly?: boolean;
      speakers: Array<{
        name: string;
        transcript: string;
        audio?: { buffer: Buffer; fileName: string; mimeType: string };
      }>;
    },
    signal?: AbortSignal
  ): Promise<{
    output: { buffer: Buffer; mimeType: string; fileName: string };
    status: string;
  }> {
    const sceneFn = await this.getFn("make_scene", signal);
    const inputs = sceneFn.inputs || [];
    // IN: [model, script, gap, seed, fmt, temperature, xvec_only, state0, name0..3, stateA0..3, transcript0..3]
    const stateIds = [inputs[12], inputs[13], inputs[14], inputs[15]];

    const paddedNames = ["Voice 1", "Voice 2", "Voice 3", "Voice 4"];
    const paddedTranscripts = ["", "", "", ""];

    for (let i = 0; i < Math.min(4, params.speakers.length); i += 1) {
      const sp = params.speakers[i];
      if (sp.name.trim()) paddedNames[i] = sp.name.trim();
      paddedTranscripts[i] = (sp.transcript || "").trim();
      if (sp.audio && stateIds[i] !== undefined) {
        const ref = await this.uploadAudio(
          sp.audio.buffer,
          sp.audio.fileName,
          sp.audio.mimeType,
          signal
        );
        const producer = await this.findUploadProducer(stateIds[i], signal);
        await this.queueCall(producer.id, [ref], {
          timeoutMs: 60_000,
          signal,
          label: `dialogue_slot_${i + 1}`,
        });
      }
    }

    const out = await this.queueCall(
      sceneFn.id,
      [
        params.model,
        params.script,
        Math.min(3, Math.max(0, params.gap)),
        normSeed(params.seed),
        params.fmt,
        clampTemp(params.temperature),
        Boolean(params.xvecOnly),
        null, // internal state
        paddedNames[0],
        paddedNames[1],
        paddedNames[2],
        paddedNames[3],
        null,
        null,
        null,
        null,
        paddedTranscripts[0],
        paddedTranscripts[1],
        paddedTranscripts[2],
        paddedTranscripts[3],
      ],
      { timeoutMs: VOICE_SYNTH_TIMEOUT_MS, signal, label: "/make_scene" }
    );

    // OUT: [markdown, audio, download_file, state]
    const status = stripMarkdownNoise(out[0]);
    const wantZip = params.fmt.startsWith("ZIP");
    const targetFile = wantZip ? out[2] || out[1] : out[1] || out[2];
    const output = await this.downloadOutputFile(
      targetFile,
      wantZip ? "aster-dialogue.zip" : "aster-dialogue.wav",
      wantZip ? "application/zip" : "audio/wav",
      signal
    );
    return { output, status };
  }

  async narrateChapter(
    params: {
      audio: { buffer: Buffer; fileName: string; mimeType: string };
      title: string;
      body: string;
      refText: string;
      model: VoiceModelId;
      temperature?: number;
      xvecOnly?: boolean;
      seed?: number;
      paraGap?: number;
      checkWhisper?: boolean;
    },
    signal?: AbortSignal
  ): Promise<{
    audio: { buffer: Buffer; mimeType: string; fileName: string };
    status: string;
  }> {
    const startFn = await this.getFn("start_chapter", signal);
    const stepFn = await this.getFn("narr_step", signal);
    const refStateId = (startFn.inputs || [])[3];
    if (refStateId === undefined) {
      throw new VoiceEngineError("Narrate endpoint schema mismatch.", "INVALID_OUTPUT", 502);
    }

    const ref = await this.uploadAudio(
      params.audio.buffer,
      params.audio.fileName,
      params.audio.mimeType,
      signal
    );
    const prep = await this.findUploadProducer(refStateId, signal);
    await this.queueCall(prep.id, [ref], {
      timeoutMs: 60_000,
      signal,
      label: "narrate_prepare",
    });

    // IN: [book, title, body, ref_state, ref_text, model, temperature, xvec_only, seed, para_gap, check, pronunciations, save, state]
    let out = await this.queueCall(
      startFn.id,
      [
        null,
        params.title || "Chapter 1",
        params.body,
        null,
        params.refText || "",
        params.model,
        clampTemp(params.temperature),
        Boolean(params.xvecOnly),
        normSeed(params.seed),
        Math.min(3, Math.max(0.1, params.paraGap ?? 0.6)),
        Boolean(params.checkWhisper),
        "",
        false, // never persist user chapters into shared Colab book storage
        null,
      ],
      { timeoutMs: 120_000, signal, label: "/start_chapter" }
    );

    // Step through remaining chunks safely (capped at 12 iterations)
    for (let step = 0; step < 12; step += 1) {
      if (out[1]) break;
      out = await this.queueCall(stepFn.id, [null, null, null], {
        timeoutMs: 90_000,
        signal,
        label: `/narr_step (${step + 1})`,
      });
    }

    const status = stripMarkdownNoise(out[0]);
    const audio = await this.downloadOutputFile(out[1], "aster-chapter.wav", "audio/wav", signal);
    return { audio, status };
  }
}
