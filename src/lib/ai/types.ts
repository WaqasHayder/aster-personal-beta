export type ProviderType =
  | "openai"
  | "openai_compatible"
  | "anthropic"
  | "gemini"
  | "deepseek"
  | "ollama"
  | "image_openai"
  | "aster_v3_colab";

export interface ProviderConfig {
  id: string;
  name: string;
  slug: string;
  type: ProviderType | string;
  baseUrl: string;
  apiKey: string | null;
}

export interface ChatImagePart {
  mimeType: string;
  base64: string;
}

export interface ChatInputMessage {
  role: "system" | "user" | "assistant";
  content: string;
  images?: ChatImagePart[];
}

export interface ChatStreamParams {
  provider: ProviderConfig;
  modelKey: string;
  messages: ChatInputMessage[];
  temperature?: number;
  maxTokens?: number;
  memory?: string[];
  web?: boolean;
  image?: string;
  signal?: AbortSignal;
}

export interface StreamLinkItem {
  title: string;
  url: string;
  snippet?: string;
}

export type ChatStreamChunk =
  | { type: "delta"; text: string }
  | { type: "reasoning"; text: string }
  | { type: "links"; links: StreamLinkItem[] }
  | { type: "usage"; promptTokens: number; completionTokens: number };

export interface GenerateImageParams {
  provider: ProviderConfig;
  modelKey: string;
  prompt: string;
  size?: string;
  quality?: "standard" | "hd";
  signal?: AbortSignal;
}

export interface GenerateImageResult {
  buffer: Buffer;
  mimeType: string;
  revisedPrompt?: string;
}

export interface DiscoveredModel {
  modelKey: string;
  displayName: string;
  supportsVision?: boolean;
  supportsReasoning?: boolean;
  supportsImageGen?: boolean;
}

export interface TestConnectionResult {
  ok: boolean;
  message: string;
  latencyMs: number;
  discoveredModels?: DiscoveredModel[];
  metadata?: Record<string, unknown>;
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface WebResearchResponse {
  available: boolean;
  provider?: "tavily" | "brave";
  results: WebSearchResult[];
  error?: string;
}
