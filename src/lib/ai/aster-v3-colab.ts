import type {
  ChatStreamChunk,
  ChatStreamParams,
  DiscoveredModel,
  GenerateImageParams,
  GenerateImageResult,
  ProviderConfig,
  StreamLinkItem,
  TestConnectionResult,
} from "./types";

const TRUSTED_GRADIO_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.gradio\.live$/i;
const SAFE_SECRET_SEGMENT_RE = /^[A-Za-z0-9._~-]{4,256}$/;
const GRADIO_URL_SECRET_RE = /(https?:\/\/[a-z0-9-]+\.gradio\.live\/)([^/\s"'`?#]+)/gi;

export const ASTER_V3_IMAGE_MODEL_KEY = "aster-v3-image";
const TEST_TIMEOUT_MS = 15_000;
const STREAM_TIMEOUT_MS = 120_000;
const IMAGE_TIMEOUT_MS = 120_000;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/**
 * Validates that the tunnel origin is strictly an HTTPS gradio.live subdomain
 * with no credentials, custom ports, path segments, query, or fragment.
 */
export function validateAsterV3Origin(rawBaseUrl: string): ValidationResult<string> {
  const trimmed = (rawBaseUrl || "").trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Tunnel origin is required (e.g., https://<tunnel>.gradio.live).",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "Invalid URL format. Enter an HTTPS gradio.live origin (https://<tunnel>.gradio.live).",
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "Aster V3 (Colab) requires an HTTPS gradio.live origin.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: "Tunnel origin must not contain embedded credentials.",
    };
  }

  if (parsed.port && parsed.port !== "443") {
    return {
      ok: false,
      error: "Tunnel origin must use standard HTTPS port 443.",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!TRUSTED_GRADIO_HOST_RE.test(host)) {
    return {
      ok: false,
      error:
        "Untrusted tunnel host. Only HTTPS *.gradio.live origins are allowed for Aster V3 (Colab).",
    };
  }

  if (
    (parsed.pathname && parsed.pathname !== "/") ||
    parsed.search ||
    parsed.hash
  ) {
    return {
      ok: false,
      error:
        "Enter only the HTTPS tunnel origin (https://<tunnel>.gradio.live). Store the secret path token in the Secret Path Token field.",
    };
  }

  return { ok: true, value: `https://${host}` };
}

/**
 * Validates and normalizes the secret path token stored encrypted in apiKeyEncrypted.
 */
export function validateAsterV3SecretPath(
  rawSecret: string | null | undefined
): ValidationResult<string> {
  const trimmed = (rawSecret || "").trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) {
    return {
      ok: false,
      error: "Secret path token is required for Aster V3 (Colab).",
    };
  }

  if (
    trimmed.includes("..") ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    !SAFE_SECRET_SEGMENT_RE.test(trimmed)
  ) {
    return {
      ok: false,
      error:
        "Invalid secret path token. Provide a single safe path segment without slashes, spaces, or traversal characters.",
    };
  }

  return { ok: true, value: trimmed };
}

/**
 * Server-only URL builder. Never log or return the built URL.
 */
export function buildAsterV3Url(
  baseUrl: string,
  secretToken: string | null | undefined,
  endpoint: "" | "ask" | "image"
): string {
  const originRes = validateAsterV3Origin(baseUrl);
  if (!originRes.ok) {
    throw new Error(originRes.error);
  }
  const secretRes = validateAsterV3SecretPath(secretToken);
  if (!secretRes.ok) {
    throw new Error(secretRes.error);
  }
  return `${originRes.value}/${encodeURIComponent(secretRes.value)}/${endpoint}`;
}

/**
 * Scrubs secret path tokens and gradio.live secret path segments from any error or log string.
 */
export function redactAsterV3Secrets(
  input: string,
  secretToken?: string | null
): string {
  let out = String(input || "");
  if (secretToken) {
    const normalized = secretToken.trim().replace(/^\/+|\/+$/g, "");
    if (normalized) {
      out = out.split(normalized).join("[REDACTED]");
      const encoded = encodeURIComponent(normalized);
      if (encoded !== normalized) {
        out = out.split(encoded).join("[REDACTED]");
      }
    }
  }
  out = out.replace(GRADIO_URL_SECRET_RE, "$1[REDACTED]");
  return out;
}

function createCombinedSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void; isTimedOut: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("Request timed out"));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}

async function safeFetchAsterV3(
  url: string,
  init: Omit<RequestInit, "redirect" | "signal">,
  secretToken: string | null,
  timeoutMs: number,
  externalSignal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const { signal, cleanup, isTimedOut } = createCombinedSignal(
    timeoutMs,
    externalSignal
  );

  try {
    const res = await fetchImpl(url, {
      ...init,
      redirect: "manual",
      signal,
    });

    if (res.status >= 300 && res.status < 400) {
      throw new Error(
        "Aster V3 (Colab) gateway returned a redirect, which is blocked for security."
      );
    }

    return res;
  } catch (err: unknown) {
    if (externalSignal?.aborted) {
      const abortErr = new Error("Request cancelled");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    if (isTimedOut()) {
      throw new Error(
        `Aster V3 (Colab) gateway timed out after ${Math.round(timeoutMs / 1000)}s.`
      );
    }
    const raw = err instanceof Error ? err.message : "Network error contacting Aster V3 (Colab).";
    throw new Error(redactAsterV3Secrets(raw, secretToken));
  } finally {
    cleanup();
  }
}

async function readSafeError(
  res: Response,
  secretToken: string | null
): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return `HTTP ${res.status} ${res.statusText}`;
    try {
      const json = JSON.parse(text);
      const msg = json?.error?.message || json?.error || json?.detail || json?.message;
      if (typeof msg === "string" && msg.trim()) {
        return redactAsterV3Secrets(`HTTP ${res.status}: ${msg.trim()}`, secretToken);
      }
    } catch {
      // plain text
    }
    return redactAsterV3Secrets(`HTTP ${res.status}: ${text.slice(0, 300)}`, secretToken);
  } catch {
    return `HTTP ${res.status} ${res.statusText}`;
  }
}

async function* readNDJSONLines(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) yield trimmed;
      }
    }
    if (buffer.trim()) {
      yield buffer.trim();
    }
  } finally {
    reader.releaseLock();
  }
}

function normalizeLinks(rawLinks: unknown): StreamLinkItem[] {
  if (!Array.isArray(rawLinks)) return [];
  const items: StreamLinkItem[] = [];
  for (const entry of rawLinks) {
    if (typeof entry === "string" && /^https?:\/\//i.test(entry.trim())) {
      items.push({ title: entry.trim(), url: entry.trim() });
    } else if (entry && typeof entry === "object") {
      const obj = entry as Record<string, unknown>;
      const url = typeof obj.url === "string" ? obj.url.trim() : typeof obj.href === "string" ? obj.href.trim() : "";
      if (!url || !/^https?:\/\//i.test(url)) continue;
      const title =
        typeof obj.title === "string" && obj.title.trim()
          ? obj.title.trim()
          : url;
      const snippet =
        typeof obj.snippet === "string" && obj.snippet.trim()
          ? obj.snippet.trim()
          : undefined;
      items.push({ title, url, snippet });
    }
  }
  return items;
}

/**
 * Verifies Aster V3 (Colab) gateway health, protocol === 3, and discovers installed models.
 */
export async function testAsterV3Connection(
  provider: ProviderConfig,
  fetchImpl: typeof fetch = fetch
): Promise<TestConnectionResult> {
  const start = Date.now();
  let url: string;
  try {
    url = buildAsterV3Url(provider.baseUrl, provider.apiKey, "");
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Invalid Aster V3 (Colab) configuration.",
      latencyMs: Date.now() - start,
    };
  }

  try {
    const res = await safeFetchAsterV3(
      url,
      {
        method: "GET",
        headers: { Accept: "application/json" },
      },
      provider.apiKey,
      TEST_TIMEOUT_MS,
      undefined,
      fetchImpl
    );

    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return {
        ok: false,
        message: `Aster V3 (Colab) connection failed: ${await readSafeError(res, provider.apiKey)}`,
        latencyMs,
      };
    }

    let data: Record<string, unknown>;
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      return {
        ok: false,
        message: "Aster V3 (Colab) gateway returned invalid JSON on status endpoint.",
        latencyMs,
      };
    }

    if (data.protocol !== 3) {
      return {
        ok: false,
        message: `Unsupported Aster gateway protocol (${String(data.protocol ?? "missing")}). Expected protocol 3.`,
        latencyMs,
      };
    }

    if (data.status !== "ready") {
      return {
        ok: false,
        message: `Aster V3 (Colab) gateway is not ready (status: ${String(data.status ?? "unknown")}).`,
        latencyMs,
      };
    }

    const rawModels = Array.isArray(data.models) ? data.models : [];
    const discoveredModels: DiscoveredModel[] = [];

    for (const item of rawModels) {
      if (typeof item === "string" && item.trim()) {
        const id = item.trim();
        discoveredModels.push({
          modelKey: id,
          displayName: id,
          supportsReasoning: /qwen3|r1|qwq|thinking|reason/i.test(id),
          supportsVision: /vl|vision|llava/i.test(id),
          supportsImageGen: false,
        });
      } else if (item && typeof item === "object") {
        const m = item as Record<string, unknown>;
        const id = typeof m.id === "string" ? m.id.trim() : "";
        if (!id) continue;
        discoveredModels.push({
          modelKey: id,
          displayName:
            typeof m.name === "string" && m.name.trim() ? m.name.trim() : id,
          supportsReasoning:
            typeof m.reasoning === "boolean"
              ? m.reasoning
              : /qwen3|r1|qwq|thinking|reason/i.test(id),
          supportsVision:
            typeof m.vision === "boolean"
              ? m.vision
              : /vl|vision|llava/i.test(id),
          supportsImageGen: false,
        });
      }
    }

    const imageGenerationEnabled = data.imageGeneration === true;
    if (imageGenerationEnabled) {
      discoveredModels.push({
        modelKey: ASTER_V3_IMAGE_MODEL_KEY,
        displayName: "Aster V3 Image",
        supportsVision: false,
        supportsReasoning: false,
        supportsImageGen: true,
      });
    }

    const metaParts: string[] = [];
    if (typeof data.gpu === "string" && data.gpu.trim()) {
      metaParts.push(`GPU: ${data.gpu.trim()}`);
    }
    if (data.diskFree !== undefined && data.diskFree !== null && String(data.diskFree).trim()) {
      metaParts.push(`Disk free: ${String(data.diskFree).trim()}`);
    }
    if (imageGenerationEnabled) {
      metaParts.push("Image generation enabled");
    }

    const metaSummary = metaParts.length > 0 ? ` (${metaParts.join(" · ")})` : "";
    return {
      ok: true,
      message: `Connected to Aster V3 (Colab) protocol v3 · ${discoveredModels.length} model${
        discoveredModels.length === 1 ? "" : "s"
      } discovered${metaSummary}.`,
      latencyMs,
      discoveredModels,
      metadata: {
        protocol: 3,
        status: "ready",
        defaultModel: typeof data.defaultModel === "string" ? data.defaultModel : null,
        imageGeneration: imageGenerationEnabled,
        gpu: typeof data.gpu === "string" ? data.gpu : null,
        diskFree: data.diskFree ?? null,
        download: data.download ?? null,
      },
    };
  } catch (err: unknown) {
    const latencyMs = Date.now() - start;
    const msg =
      err instanceof Error
        ? redactAsterV3Secrets(err.message, provider.apiKey)
        : "Unable to reach Aster V3 (Colab) gateway.";
    return {
      ok: false,
      message: `Connection error: ${msg}`,
      latencyMs,
    };
  }
}

/**
 * Streams chat completions from POST <origin>/<secret>/ask returning application/x-ndjson.
 */
export async function* streamAsterV3Chat(
  params: ChatStreamParams,
  fetchImpl: typeof fetch = fetch
): AsyncGenerator<ChatStreamChunk> {
  const url = buildAsterV3Url(params.provider.baseUrl, params.provider.apiKey, "ask");

  const payload: Record<string, unknown> = {
    model: params.modelKey,
    messages: params.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  };

  if (params.memory && params.memory.length > 0) {
    payload.memory = params.memory;
  }
  if (typeof params.web === "boolean") {
    payload.web = params.web;
  }
  const firstImagePart = params.messages
    .slice()
    .reverse()
    .find((m) => m.images && m.images.length > 0)?.images?.[0];
  const rawFirstImage = params.image || firstImagePart?.base64;
  const firstImageMime = firstImagePart?.mimeType || "image/png";
  let rawBase64Image: string | null = null;
  let dataUrlImage: string | null = null;
  if (rawFirstImage) {
    const trimmedImg = rawFirstImage.trim();
    const dataUrlMatch = trimmedImg.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (dataUrlMatch) {
      rawBase64Image = dataUrlMatch[2];
      dataUrlImage = trimmedImg;
    } else {
      rawBase64Image = trimmedImg;
      dataUrlImage = `data:${firstImageMime};base64,${trimmedImg}`;
    }
    payload.image = rawBase64Image;
  }

  let res = await safeFetchAsterV3(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson, application/json",
      },
      body: JSON.stringify(payload),
    },
    params.provider.apiKey,
    STREAM_TIMEOUT_MS,
    params.signal,
    fetchImpl
  );

  // If the Colab gateway rejects raw base64 with HTTP 400 Invalid image,
  // retry once with full data URL encoding before surfacing the error.
  if (!res.ok && res.status === 400 && dataUrlImage && rawBase64Image) {
    const firstErr = await readSafeError(res, params.provider.apiKey);
    if (/invalid\s+image/i.test(firstErr)) {
      payload.image = dataUrlImage;
      res = await safeFetchAsterV3(
        url,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/x-ndjson, application/json",
          },
          body: JSON.stringify(payload),
        },
        params.provider.apiKey,
        STREAM_TIMEOUT_MS,
        params.signal,
        fetchImpl
      );
      if (!res.ok || !res.body) {
        throw new Error(
          `Provider error (${params.provider.name}): ${await readSafeError(res, params.provider.apiKey)}`
        );
      }
    } else {
      throw new Error(`Provider error (${params.provider.name}): ${firstErr}`);
    }
  } else if (!res.ok || !res.body) {
    throw new Error(
      `Provider error (${params.provider.name}): ${await readSafeError(res, params.provider.apiKey)}`
    );
  }

  for await (const line of readNDJSONLines(res.body, params.signal)) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    if (typeof parsed.error === "string" && parsed.error.trim()) {
      throw new Error(
        redactAsterV3Secrets(
          `Provider error (${params.provider.name}): ${parsed.error.trim()}`,
          params.provider.apiKey
        )
      );
    }

    if (typeof parsed.reasoning === "string" && parsed.reasoning.length > 0) {
      yield { type: "reasoning", text: parsed.reasoning };
    } else if (typeof parsed.thinking === "string" && parsed.thinking.length > 0) {
      yield { type: "reasoning", text: parsed.thinking };
    }

    if (typeof parsed.text === "string" && parsed.text.length > 0) {
      yield { type: "delta", text: parsed.text };
    }

    if (Array.isArray(parsed.links) && parsed.links.length > 0) {
      const normalized = normalizeLinks(parsed.links);
      if (normalized.length > 0) {
        yield { type: "links", links: normalized };
      }
    }
  }
}

function decodeBase64Image(raw: string): { buffer: Buffer; mimeType: string } {
  const trimmed = raw.trim();
  const dataUrlMatch = trimmed.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    return {
      mimeType: dataUrlMatch[1].toLowerCase(),
      buffer: Buffer.from(dataUrlMatch[2], "base64"),
    };
  }
  const buffer = Buffer.from(trimmed, "base64");
  let mimeType = "image/png";
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    mimeType = "image/jpeg";
  } else if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    mimeType = "image/webp";
  }
  return { buffer, mimeType };
}

/**
 * Generates an image via POST <origin>/<secret>/image accepting { prompt }
 * and streaming NDJSON { text } progress or { image: base64 }.
 */
export async function generateAsterV3Image(
  params: GenerateImageParams,
  fetchImpl: typeof fetch = fetch
): Promise<GenerateImageResult> {
  const url = buildAsterV3Url(params.provider.baseUrl, params.provider.apiKey, "image");

  const res = await safeFetchAsterV3(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson, application/json",
      },
      body: JSON.stringify({ prompt: params.prompt }),
    },
    params.provider.apiKey,
    IMAGE_TIMEOUT_MS,
    params.signal,
    fetchImpl
  );

  if (!res.ok || !res.body) {
    throw new Error(
      `Image generation failed (${params.provider.name}): ${await readSafeError(res, params.provider.apiKey)}`
    );
  }

  let imageBase64: string | null = null;
  let lastStatusText: string | undefined;

  for await (const line of readNDJSONLines(res.body, params.signal)) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }

    if (typeof parsed.error === "string" && parsed.error.trim()) {
      throw new Error(
        redactAsterV3Secrets(
          `Image generation failed (${params.provider.name}): ${parsed.error.trim()}`,
          params.provider.apiKey
        )
      );
    }

    if (typeof parsed.text === "string" && parsed.text.trim()) {
      lastStatusText = parsed.text.trim();
    }

    if (typeof parsed.image === "string" && parsed.image.trim()) {
      imageBase64 = parsed.image.trim();
    }
  }

  if (!imageBase64) {
    throw new Error(
      lastStatusText
        ? redactAsterV3Secrets(
            `Aster V3 (Colab) did not return an image (${lastStatusText}).`,
            params.provider.apiKey
          )
        : "Aster V3 (Colab) image stream ended without returning image data."
    );
  }

  const decoded = decodeBase64Image(imageBase64);
  if (decoded.buffer.length === 0) {
    throw new Error("Aster V3 (Colab) returned empty image data.");
  }

  return {
    buffer: decoded.buffer,
    mimeType: decoded.mimeType,
  };
}
