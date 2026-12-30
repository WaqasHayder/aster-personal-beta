import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import type { ProviderConfig, WebSearchResult } from "./types";

export type RequestedCapability = "general" | "reasoning" | "vision" | "imageGen";

export interface ResolvedModel {
  id: string;
  modelKey: string;
  displayName: string;
  supportsStreaming: boolean;
  supportsReasoning: boolean;
  supportsVision: boolean;
  supportsImageGen: boolean;
  provider: ProviderConfig;
}

function decryptProviderKey(encrypted: string | null): string | null {
  if (!encrypted) return null;
  try {
    return decryptSecret(encrypted);
  } catch {
    return null;
  }
}

export async function resolveVerifiedModel(options: {
  requestedModelId?: string | null;
  preferredModelId?: string | null;
  capability?: RequestedCapability;
}): Promise<ResolvedModel | null> {
  const { requestedModelId, preferredModelId, capability = "general" } = options;

  const availableModels = await prisma.aIModel.findMany({
    where: {
      isEnabled: true,
      provider: {
        isEnabled: true,
        isVerified: true,
      },
    },
    include: {
      provider: true,
    },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });

  if (availableModels.length === 0) {
    return null;
  }

  const filterByCap = (list: typeof availableModels) => {
    if (capability === "imageGen") return list.filter((m) => m.supportsImageGen);
    if (capability === "vision") return list.filter((m) => m.supportsVision);
    if (capability === "reasoning") return list.filter((m) => m.supportsReasoning);
    return list.filter((m) => !m.supportsImageGen);
  };

  let chosen: (typeof availableModels)[number] | undefined;

  // 1. Explicit requested model (if not "auto")
  if (requestedModelId && requestedModelId !== "auto") {
    const exact = availableModels.find((m) => m.id === requestedModelId);
    if (exact) {
      if (capability === "imageGen" && !exact.supportsImageGen) {
        // Never route image generation to a non-image model
        return null;
      }
      chosen = exact;
    }
  }

  // 2. Capability-matched selection
  if (!chosen) {
    const matching = filterByCap(availableModels);

    if (preferredModelId && matching.length > 0) {
      chosen = matching.find((m) => m.id === preferredModelId);
    }

    if (!chosen && matching.length > 0) {
      chosen = matching.find((m) => m.isDefault) ?? matching[0];
    }

    // For imageGen, never fall back to a non-image model
    if (!chosen && capability === "imageGen") {
      return null;
    }

    // For reasoning/vision/general, fall back to any non-image chat model
    if (!chosen) {
      const chatModels = availableModels.filter((m) => !m.supportsImageGen);
      chosen = chatModels.find((m) => m.isDefault) ?? chatModels[0];
    }
  }

  if (!chosen) return null;

  return {
    id: chosen.id,
    modelKey: chosen.modelKey,
    displayName: chosen.displayName,
    supportsStreaming: chosen.supportsStreaming,
    supportsReasoning: chosen.supportsReasoning,
    supportsVision: chosen.supportsVision,
    supportsImageGen: chosen.supportsImageGen,
    provider: {
      id: chosen.provider.id,
      name: chosen.provider.name,
      slug: chosen.provider.slug,
      type: chosen.provider.type,
      baseUrl: chosen.provider.baseUrl,
      apiKey: decryptProviderKey(chosen.provider.apiKeyEncrypted),
    },
  };
}

export function buildSystemPrompt(params: {
  userName?: string | null;
  responseStyle?: string;
  customInstructions?: string;
  projectName?: string | null;
  projectInstructions?: string | null;
  memories?: Array<{ content: string; category: string }>;
  webResults?: WebSearchResult[];
  deepReasoning?: boolean;
}): string {
  const sections: string[] = [
    "You are Aster, an intelligent, thoughtful, and precise AI assistant. Give clear, accurate, well-structured responses. Use Markdown formatting when helpful, and use fenced code blocks with explicit language tags for code, HTML, SVG, or React components.",
  ];

  if (params.responseStyle) {
    const styleMap: Record<string, string> = {
      concise: "Keep responses concise, direct, and free of filler.",
      balanced: "Provide balanced, clear responses with helpful depth.",
      detailed: "Provide thorough, comprehensive explanations with examples where useful.",
      technical: "Use precise technical terminology and engineering-grade detail.",
    };
    const styleGuide = styleMap[params.responseStyle];
    if (styleGuide) sections.push(`Response style: ${styleGuide}`);
  }

  if (params.deepReasoning) {
    sections.push(
      "Think carefully step by step before giving your final answer, double-checking edge cases and assumptions."
    );
  }

  if (params.customInstructions?.trim()) {
    sections.push(`User custom instructions:\n${params.customInstructions.trim()}`);
  }

  if (params.projectInstructions?.trim()) {
    const label = params.projectName
      ? `Project instructions (${params.projectName})`
      : "Project instructions";
    sections.push(`${label}:\n${params.projectInstructions.trim()}`);
  }

  if (params.memories && params.memories.length > 0) {
    const memoryLines = params.memories
      .map((m) => `- [${m.category}] ${m.content}`)
      .join("\n");
    sections.push(
      `Known user context (from saved memories; apply naturally without explicitly announcing it unless asked):\n${memoryLines}`
    );
  }

  if (params.webResults && params.webResults.length > 0) {
    const formatted = params.webResults
      .map(
        (r, idx) =>
          `[${idx + 1}] ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet}`
      )
      .join("\n\n");
    sections.push(
      `Live web search results (cite sources using markdown links when referencing facts from them):\n${formatted}`
    );
  }

  return sections.join("\n\n");
}

export interface ExtractedArtifact {
  title: string;
  kind: "html" | "react" | "svg" | "code" | "markdown";
  language: string;
  content: string;
}

export function extractArtifactsFromContent(content: string): ExtractedArtifact[] {
  const results: ExtractedArtifact[] = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]+)(?:[ \t]+([^\n]*))?\n([\s\S]*?)```/g;

  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = fenceRegex.exec(content)) !== null) {
    const rawLang = (match[1] || "").toLowerCase();
    const meta = (match[2] || "").trim();
    const code = (match[3] || "").trim();

    // Skip trivial tiny snippets
    if (code.length < 80) continue;

    let kind: ExtractedArtifact["kind"] | null = null;
    let language = rawLang;

    if (rawLang === "html" || rawLang === "htm") {
      kind = "html";
      language = "html";
    } else if (rawLang === "svg") {
      kind = "svg";
      language = "svg";
    } else if (rawLang === "tsx" || rawLang === "jsx" || rawLang === "react") {
      kind = "react";
      language = rawLang === "react" ? "tsx" : rawLang;
    } else if (
      (rawLang === "markdown" || rawLang === "md") &&
      code.length >= 250
    ) {
      kind = "markdown";
      language = "markdown";
    } else if (
      [
        "typescript",
        "ts",
        "javascript",
        "js",
        "python",
        "py",
        "css",
        "sql",
        "json",
        "go",
        "rust",
      ].includes(rawLang) &&
      code.split("\n").length >= 12
    ) {
      kind = "code";
    }

    if (!kind) continue;

    index += 1;
    let title = "";
    const titleMatch = meta.match(/title=["']?([^"']+)["']?/i);
    if (titleMatch?.[1]) {
      title = titleMatch[1].trim();
    } else if (kind === "html") {
      const htmlTitle = code.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim();
      title = htmlTitle || `Interactive HTML Preview ${index}`;
    } else if (kind === "svg") {
      title = `SVG Graphic ${index}`;
    } else if (kind === "react") {
      const compMatch = code.match(
        /(?:export\s+default\s+function|function|const)\s+([A-Z][A-Za-z0-9_]*)/
      );
      title = compMatch?.[1] ? `${compMatch[1]} Component` : `React Component ${index}`;
    } else if (kind === "markdown") {
      const heading = code.match(/^#\s+(.+)$/m)?.[1]?.trim();
      title = heading || `Document ${index}`;
    } else {
      title = `${language.toUpperCase()} Snippet ${index}`;
    }

    results.push({
      title: title.slice(0, 100),
      kind,
      language,
      content: code,
    });

    if (results.length >= 3) break;
  }

  return results;
}
