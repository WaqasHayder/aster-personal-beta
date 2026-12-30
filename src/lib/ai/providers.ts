import type {
  ChatInputMessage,
  ChatStreamChunk,
  ChatStreamParams,
  DiscoveredModel,
  GenerateImageParams,
  GenerateImageResult,
  ProviderConfig,
  TestConnectionResult,
  WebResearchResponse,
  WebSearchResult,
} from "./types";
import {
  generateAsterV3Image,
  streamAsterV3Chat,
  testAsterV3Connection,
} from "./aster-v3-colab";

function normalizeBaseUrl(baseUrl: string, fallback: string): string {
  const raw = (baseUrl || fallback).trim();
  return raw.replace(/\/+$/, "");
}

function defaultBaseUrlForType(type: string): string {
  switch (type) {
    case "openai":
    case "image_openai":
      return "https://api.openai.com/v1";
    case "deepseek":
      return "https://api.deepseek.com/v1";
    case "anthropic":
      return "https://api.anthropic.com/v1";
    case "gemini":
      return "https://generativelanguage.googleapis.com/v1beta";
    case "ollama":
      return "http://127.0.0.1:11434";
    default:
      return "https://api.openai.com/v1";
  }
}

async function readErrorBody(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return `HTTP ${res.status} ${res.statusText}`;
    try {
      const json = JSON.parse(text);
      const msg =
        json?.error?.message ||
        json?.error ||
        json?.message ||
        json?.detail;
      if (typeof msg === "string" && msg.trim()) {
        return `${res.status}: ${msg.trim()}`;
      }
    } catch {
      // plain text body
    }
    return `${res.status}: ${text.slice(0, 400)}`;
  } catch {
    return `HTTP ${res.status} ${res.statusText}`;
  }
}

async function* parseSSEStream(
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
        if (!trimmed || trimmed.startsWith(":")) continue;
        if (trimmed.startsWith("data:")) {
          const data = trimmed.slice(5).trim();
          if (data) yield data;
        }
      }
    }
    if (buffer.trim().startsWith("data:")) {
      const data = buffer.trim().slice(5).trim();
      if (data) yield data;
    }
  } finally {
    reader.releaseLock();
  }
}

async function* parseNDJSONStream(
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

function formatOpenAIMessages(messages: ChatInputMessage[]) {
  return messages.map((m) => {
    if (m.images && m.images.length > 0 && m.role === "user") {
      return {
        role: m.role,
        content: [
          { type: "text", text: m.content },
          ...m.images.map((img) => ({
            type: "image_url",
            image_url: {
              url: `data:${img.mimeType};base64,${img.base64}`,
            },
          })),
        ],
      };
    }
    return {
      role: m.role,
      content: m.content,
    };
  });
}

async function* streamOpenAICompatible(
  params: ChatStreamParams
): AsyncGenerator<ChatStreamChunk> {
  const baseUrl = normalizeBaseUrl(
    params.provider.baseUrl,
    defaultBaseUrlForType(params.provider.type)
  );
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.provider.apiKey) {
    headers["Authorization"] = `Bearer ${params.provider.apiKey}`;
  }

  const body: Record<string, unknown> = {
    model: params.modelKey,
    messages: formatOpenAIMessages(params.messages),
    stream: true,
    stream_options: { include_usage: true },
  };
  if (typeof params.temperature === "number") {
    body.temperature = params.temperature;
  }
  if (typeof params.maxTokens === "number") {
    body.max_tokens = params.maxTokens;
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: params.signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Provider error (${params.provider.name}): ${await readErrorBody(res)}`);
  }

  for await (const data of parseSSEStream(res.body, params.signal)) {
    if (data === "[DONE]") break;
    try {
      const parsed = JSON.parse(data);
      const choice = parsed?.choices?.[0];
      const delta = choice?.delta;
      if (delta?.reasoning_content) {
        yield { type: "reasoning", text: String(delta.reasoning_content) };
      }
      if (delta?.content) {
        yield { type: "delta", text: String(delta.content) };
      }
      if (parsed?.usage) {
        yield {
          type: "usage",
          promptTokens: Number(parsed.usage.prompt_tokens ?? 0),
          completionTokens: Number(parsed.usage.completion_tokens ?? 0),
        };
      }
    } catch {
      // ignore malformed SSE chunk
    }
  }
}

async function* streamAnthropic(
  params: ChatStreamParams
): AsyncGenerator<ChatStreamChunk> {
  const baseUrl = normalizeBaseUrl(
    params.provider.baseUrl,
    defaultBaseUrlForType("anthropic")
  );
  if (!params.provider.apiKey) {
    throw new Error(`Provider "${params.provider.name}" is missing an API key.`);
  }

  const systemParts: string[] = [];
  const chatMessages: Array<{ role: "user" | "assistant"; content: unknown }> = [];

  for (const m of params.messages) {
    if (m.role === "system") {
      systemParts.push(m.content);
    } else if (m.role === "user" && m.images && m.images.length > 0) {
      chatMessages.push({
        role: "user",
        content: [
          ...m.images.map((img) => ({
            type: "image",
            source: {
              type: "base64",
              media_type: img.mimeType,
              data: img.base64,
            },
          })),
          { type: "text", text: m.content },
        ],
      });
    } else {
      chatMessages.push({
        role: m.role,
        content: m.content,
      });
    }
  }

  const body: Record<string, unknown> = {
    model: params.modelKey,
    max_tokens: params.maxTokens ?? 4096,
    stream: true,
    messages: chatMessages,
  };
  if (systemParts.length > 0) {
    body.system = systemParts.join("\n\n");
  }
  if (typeof params.temperature === "number") {
    body.temperature = params.temperature;
  }

  const res = await fetch(`${baseUrl}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.provider.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
    signal: params.signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Provider error (${params.provider.name}): ${await readErrorBody(res)}`);
  }

  let promptTokens = 0;
  let completionTokens = 0;

  for await (const data of parseSSEStream(res.body, params.signal)) {
    try {
      const parsed = JSON.parse(data);
      if (parsed.type === "message_start" && parsed.message?.usage) {
        promptTokens = Number(parsed.message.usage.input_tokens ?? 0);
      } else if (parsed.type === "content_block_delta") {
        if (parsed.delta?.type === "thinking_delta" && parsed.delta?.thinking) {
          yield { type: "reasoning", text: String(parsed.delta.thinking) };
        } else if (parsed.delta?.type === "text_delta" && parsed.delta?.text) {
          yield { type: "delta", text: String(parsed.delta.text) };
        }
      } else if (parsed.type === "message_delta" && parsed.usage) {
        completionTokens = Number(parsed.usage.output_tokens ?? completionTokens);
      }
    } catch {
      // ignore malformed chunk
    }
  }

  if (promptTokens > 0 || completionTokens > 0) {
    yield { type: "usage", promptTokens, completionTokens };
  }
}

async function* streamGemini(
  params: ChatStreamParams
): AsyncGenerator<ChatStreamChunk> {
  const baseUrl = normalizeBaseUrl(
    params.provider.baseUrl,
    defaultBaseUrlForType("gemini")
  );
  if (!params.provider.apiKey) {
    throw new Error(`Provider "${params.provider.name}" is missing an API key.`);
  }

  const systemParts: string[] = [];
  const contents: Array<{ role: "user" | "model"; parts: unknown[] }> = [];

  for (const m of params.messages) {
    if (m.role === "system") {
      systemParts.push(m.content);
    } else {
      const parts: unknown[] = [{ text: m.content }];
      if (m.images && m.images.length > 0) {
        for (const img of m.images) {
          parts.push({
            inlineData: {
              mimeType: img.mimeType,
              data: img.base64,
            },
          });
        }
      }
      contents.push({
        role: m.role === "assistant" ? "model" : "user",
        parts,
      });
    }
  }

  const body: Record<string, unknown> = {
    contents,
  };
  if (systemParts.length > 0) {
    body.systemInstruction = {
      parts: [{ text: systemParts.join("\n\n") }],
    };
  }
  if (typeof params.temperature === "number" || typeof params.maxTokens === "number") {
    body.generationConfig = {
      ...(typeof params.temperature === "number" ? { temperature: params.temperature } : {}),
      ...(typeof params.maxTokens === "number" ? { maxOutputTokens: params.maxTokens } : {}),
    };
  }

  const modelPath = params.modelKey.startsWith("models/")
    ? params.modelKey
    : `models/${params.modelKey}`;
  const url = `${baseUrl}/${modelPath}:streamGenerateContent?alt=sse&key=${encodeURIComponent(
    params.provider.apiKey
  )}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: params.signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Provider error (${params.provider.name}): ${await readErrorBody(res)}`);
  }

  let promptTokens = 0;
  let completionTokens = 0;

  for await (const data of parseSSEStream(res.body, params.signal)) {
    try {
      const parsed = JSON.parse(data);
      const parts = parsed?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        for (const part of parts) {
          if (part.thought && typeof part.text === "string") {
            yield { type: "reasoning", text: part.text };
          } else if (typeof part.text === "string") {
            yield { type: "delta", text: part.text };
          }
        }
      }
      if (parsed?.usageMetadata) {
        promptTokens = Number(parsed.usageMetadata.promptTokenCount ?? promptTokens);
        completionTokens = Number(
          parsed.usageMetadata.candidatesTokenCount ?? completionTokens
        );
      }
    } catch {
      // ignore malformed chunk
    }
  }

  if (promptTokens > 0 || completionTokens > 0) {
    yield { type: "usage", promptTokens, completionTokens };
  }
}

async function* streamOllama(
  params: ChatStreamParams
): AsyncGenerator<ChatStreamChunk> {
  const baseUrl = normalizeBaseUrl(
    params.provider.baseUrl,
    defaultBaseUrlForType("ollama")
  );

  const messages = params.messages.map((m) => ({
    role: m.role,
    content: m.content,
    ...(m.images && m.images.length > 0
      ? { images: m.images.map((i) => i.base64) }
      : {}),
  }));

  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: params.modelKey,
      messages,
      stream: true,
      ...(typeof params.temperature === "number"
        ? { options: { temperature: params.temperature } }
        : {}),
    }),
    signal: params.signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Provider error (${params.provider.name}): ${await readErrorBody(res)}`);
  }

  for await (const line of parseNDJSONStream(res.body, params.signal)) {
    try {
      const parsed = JSON.parse(line);
      if (parsed?.message?.thinking) {
        yield { type: "reasoning", text: String(parsed.message.thinking) };
      }
      if (parsed?.message?.content) {
        yield { type: "delta", text: String(parsed.message.content) };
      }
      if (parsed?.done) {
        yield {
          type: "usage",
          promptTokens: Number(parsed.prompt_eval_count ?? 0),
          completionTokens: Number(parsed.eval_count ?? 0),
        };
      }
    } catch {
      // ignore malformed chunk
    }
  }
}

export async function* chatStream(
  params: ChatStreamParams
): AsyncGenerator<ChatStreamChunk> {
  switch (params.provider.type) {
    case "openai":
    case "openai_compatible":
    case "deepseek":
      yield* streamOpenAICompatible(params);
      return;
    case "anthropic":
      yield* streamAnthropic(params);
      return;
    case "gemini":
      yield* streamGemini(params);
      return;
    case "ollama":
      yield* streamOllama(params);
      return;
    case "aster_v3_colab":
      yield* streamAsterV3Chat(params);
      return;
    default:
      throw new Error(`Unsupported chat provider type: ${params.provider.type}`);
  }
}

export async function generateImage(
  params: GenerateImageParams
): Promise<GenerateImageResult> {
  const { provider, modelKey, prompt, size = "1024x1024", quality = "standard", signal } =
    params;

  if (provider.type === "aster_v3_colab") {
    return generateAsterV3Image(params);
  }

  if (
    provider.type !== "openai" &&
    provider.type !== "openai_compatible" &&
    provider.type !== "image_openai"
  ) {
    throw new Error(
      `Provider "${provider.name}" (${provider.type}) does not support OpenAI-compatible image generation.`
    );
  }

  const baseUrl = normalizeBaseUrl(
    provider.baseUrl,
    defaultBaseUrlForType(provider.type)
  );
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (provider.apiKey) {
    headers["Authorization"] = `Bearer ${provider.apiKey}`;
  }

  const isGptImage = modelKey.toLowerCase().startsWith("gpt-image");
  const payload: Record<string, unknown> = {
    model: modelKey,
    prompt,
    size,
    n: 1,
  };
  if (!isGptImage) {
    payload.response_format = "b64_json";
    payload.quality = quality;
  }

  const res = await fetch(`${baseUrl}/images/generations`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    throw new Error(`Image generation failed (${provider.name}): ${await readErrorBody(res)}`);
  }

  const json = await res.json();
  const item = json?.data?.[0];
  if (!item) {
    throw new Error("Image provider returned an empty response.");
  }

  if (item.b64_json) {
    return {
      buffer: Buffer.from(item.b64_json, "base64"),
      mimeType: "image/png",
      revisedPrompt: item.revised_prompt,
    };
  }

  if (item.url) {
    const imgRes = await fetch(item.url, { signal });
    if (!imgRes.ok) {
      throw new Error(`Failed to download generated image: HTTP ${imgRes.status}`);
    }
    const contentType = imgRes.headers.get("content-type") || "image/png";
    const arrayBuffer = await imgRes.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: contentType.split(";")[0] || "image/png",
      revisedPrompt: item.revised_prompt,
    };
  }

  throw new Error("Image provider response contained neither b64_json nor url.");
}

export async function testProviderConnection(
  provider: ProviderConfig
): Promise<TestConnectionResult> {
  if (provider.type === "aster_v3_colab") {
    return testAsterV3Connection(provider);
  }

  const start = Date.now();
  const baseUrl = normalizeBaseUrl(
    provider.baseUrl,
    defaultBaseUrlForType(provider.type)
  );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    if (provider.type === "ollama") {
      const res = await fetch(`${baseUrl}/api/tags`, {
        method: "GET",
        signal: controller.signal,
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return {
          ok: false,
          message: `Ollama connection failed: ${await readErrorBody(res)}`,
          latencyMs,
        };
      }
      const data = await res.json();
      const discoveredModels: DiscoveredModel[] = Array.isArray(data?.models)
        ? data.models.map((m: { name?: string; model?: string }) => {
            const key = String(m.name || m.model || "");
            return {
              modelKey: key,
              displayName: key,
              supportsVision: /llava|vision|qwen2\.5vl|gemma3/i.test(key),
              supportsReasoning: /r1|qwq|thinking|deepseek/i.test(key),
            };
          })
        : [];
      return {
        ok: true,
        message: `Connected to Ollama (${discoveredModels.length} local model${
          discoveredModels.length === 1 ? "" : "s"
        } discovered).`,
        latencyMs,
        discoveredModels,
      };
    }

    if (provider.type === "anthropic") {
      if (!provider.apiKey) {
        return {
          ok: false,
          message: "API key is required for Anthropic.",
          latencyMs: Date.now() - start,
        };
      }
      const res = await fetch(`${baseUrl}/models`, {
        method: "GET",
        headers: {
          "x-api-key": provider.apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: controller.signal,
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return {
          ok: false,
          message: `Anthropic connection failed: ${await readErrorBody(res)}`,
          latencyMs,
        };
      }
      const data = await res.json();
      const discoveredModels: DiscoveredModel[] = Array.isArray(data?.data)
        ? data.data.slice(0, 30).map((m: { id: string; display_name?: string }) => ({
            modelKey: m.id,
            displayName: m.display_name || m.id,
            supportsVision: true,
            supportsReasoning: /3-7|sonnet-4|opus-4/i.test(m.id),
          }))
        : [];
      return {
        ok: true,
        message: `Connected to Anthropic (${discoveredModels.length} models listed).`,
        latencyMs,
        discoveredModels,
      };
    }

    if (provider.type === "gemini") {
      if (!provider.apiKey) {
        return {
          ok: false,
          message: "API key is required for Gemini.",
          latencyMs: Date.now() - start,
        };
      }
      const res = await fetch(
        `${baseUrl}/models?key=${encodeURIComponent(provider.apiKey)}`,
        {
          method: "GET",
          signal: controller.signal,
        }
      );
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return {
          ok: false,
          message: `Gemini connection failed: ${await readErrorBody(res)}`,
          latencyMs,
        };
      }
      const data = await res.json();
      const discoveredModels: DiscoveredModel[] = Array.isArray(data?.models)
        ? data.models
            .filter((m: { name?: string }) => m.name?.includes("gemini"))
            .slice(0, 30)
            .map((m: { name: string; displayName?: string }) => {
              const key = m.name.replace(/^models\//, "");
              return {
                modelKey: key,
                displayName: m.displayName || key,
                supportsVision: true,
                supportsReasoning: /2\.5|thinking/i.test(key),
              };
            })
        : [];
      return {
        ok: true,
        message: `Connected to Google Gemini (${discoveredModels.length} Gemini models found).`,
        latencyMs,
        discoveredModels,
      };
    }

    // OpenAI / DeepSeek / OpenAI-compatible / image_openai
    const headers: Record<string, string> = {};
    if (provider.apiKey) {
      headers["Authorization"] = `Bearer ${provider.apiKey}`;
    }
    const res = await fetch(`${baseUrl}/models`, {
      method: "GET",
      headers,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return {
        ok: false,
        message: `Connection failed: ${await readErrorBody(res)}`,
        latencyMs,
      };
    }
    const data = await res.json();
    const discoveredModels: DiscoveredModel[] = Array.isArray(data?.data)
      ? data.data.slice(0, 40).map((m: { id: string }) => ({
          modelKey: m.id,
          displayName: m.id,
          supportsVision: /gpt-4o|gpt-4\.1|vision|vl/i.test(m.id),
          supportsReasoning: /^o1|^o3|^o4|reasoner|r1/i.test(m.id),
          supportsImageGen: /dall-e|gpt-image|flux|imagen/i.test(m.id),
        }))
      : [];

    return {
      ok: true,
      message: `Connected to ${provider.name} (${discoveredModels.length} models listed).`,
      latencyMs,
      discoveredModels,
    };
  } catch (err: unknown) {
    const latencyMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : "Unknown network error";
    return {
      ok: false,
      message: `Connection error: ${msg}`,
      latencyMs,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function isWebResearchConfigured(): boolean {
  return Boolean(
    process.env.TAVILY_API_KEY?.trim() || process.env.BRAVE_SEARCH_API_KEY?.trim()
  );
}

export async function runWebResearch(
  query: string,
  signal?: AbortSignal
): Promise<WebResearchResponse> {
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();

  if (!tavilyKey && !braveKey) {
    return {
      available: false,
      results: [],
      error:
        "Web research is not configured. Set TAVILY_API_KEY or BRAVE_SEARCH_API_KEY on the server to enable live web search.",
    };
  }

  if (tavilyKey) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query,
          search_depth: "basic",
          max_results: 5,
        }),
        signal,
      });
      if (!res.ok) {
        return {
          available: true,
          provider: "tavily",
          results: [],
          error: `Tavily search failed: ${await readErrorBody(res)}`,
        };
      }
      const data = await res.json();
      const results: WebSearchResult[] = Array.isArray(data?.results)
        ? data.results.map(
            (r: { title?: string; url?: string; content?: string }) => ({
              title: String(r.title || r.url || "Untitled"),
              url: String(r.url || ""),
              snippet: String(r.content || "").slice(0, 500),
            })
          )
        : [];
      return { available: true, provider: "tavily", results };
    } catch (err: unknown) {
      return {
        available: true,
        provider: "tavily",
        results: [],
        error: err instanceof Error ? err.message : "Tavily search error",
      };
    }
  }

  // Brave Search fallback
  try {
    const res = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(
        query
      )}&count=5`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": braveKey!,
        },
        signal,
      }
    );
    if (!res.ok) {
      return {
        available: true,
        provider: "brave",
        results: [],
        error: `Brave search failed: ${await readErrorBody(res)}`,
      };
    }
    const data = await res.json();
    const webResults = data?.web?.results;
    const results: WebSearchResult[] = Array.isArray(webResults)
      ? webResults.map(
          (r: { title?: string; url?: string; description?: string }) => ({
            title: String(r.title || r.url || "Untitled"),
            url: String(r.url || ""),
            snippet: String(r.description || "").slice(0, 500),
          })
        )
      : [];
    return { available: true, provider: "brave", results };
  } catch (err: unknown) {
    return {
      available: true,
      provider: "brave",
      results: [],
      error: err instanceof Error ? err.message : "Brave search error",
    };
  }
}
