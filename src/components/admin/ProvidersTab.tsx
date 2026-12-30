"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  PlugZap,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Download,
  X,
  Loader2,
  Server,
  Cloud,
  ShieldCheck,
  Sparkles,
  Check,
} from "lucide-react";
import { cn, formatRelativeDate } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";

export interface AdminProviderDTO {
  id: string;
  name: string;
  slug: string;
  type: string;
  baseUrl: string;
  hasApiKey: boolean;
  isEnabled: boolean;
  isVerified: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
  modelCount?: number;
  _count?: { models: number };
}

type DiscoveredModel =
  | {
      modelKey: string;
      displayName?: string;
      supportsVision?: boolean;
      supportsReasoning?: boolean;
      supportsImageGen?: boolean;
    }
  | string;

interface TestResult {
  ok: boolean;
  latencyMs?: number;
  message?: string;
  error?: string;
  discoveredModels?: DiscoveredModel[];
  metadata?: Record<string, unknown> | null;
}

const PROVIDER_TYPES = [
  { id: "openai", label: "OpenAI", defaultUrl: "https://api.openai.com/v1" },
  { id: "anthropic", label: "Anthropic", defaultUrl: "https://api.anthropic.com/v1" },
  {
    id: "gemini",
    label: "Google Gemini",
    defaultUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
  { id: "deepseek", label: "DeepSeek", defaultUrl: "https://api.deepseek.com/v1" },
  { id: "ollama", label: "Ollama (Local / Remote)", defaultUrl: "http://localhost:11434" },
  {
    id: "aster_v3_colab",
    label: "Aster V3 (Colab)",
    defaultUrl: "",
  },
  {
    id: "openai_compatible",
    label: "Custom OpenAI-Compatible",
    defaultUrl: "https://api.example.com/v1",
  },
];

function getProviderTypeLabel(typeId: string): string {
  const found = PROVIDER_TYPES.find((t) => t.id === typeId);
  return found ? found.label : typeId;
}

function inferModelCapabilities(modelKey: string) {
  const isImageGen = /dall-e|gpt-image|imagen|flux|stable-diffusion|aster-v3-image/i.test(modelKey);
  return {
    supportsStreaming: !isImageGen,
    supportsReasoning: /qwen3|r1|o1|o3|o4|reason|thinking|qwq/i.test(modelKey),
    supportsVision:
      !isImageGen &&
      /4o|4\.1|vision|gemini|claude-3|claude-4|sonnet|opus|llava|pixtral/i.test(modelKey),
    supportsImageGen: isImageGen,
    supportsTools: !isImageGen,
  };
}

export function ProvidersTab({ onChanged }: { onChanged?: () => void }) {
  const { toast } = useToast();
  const [providers, setProviders] = useState<AdminProviderDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminProviderDTO | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [type, setType] = useState("openai");
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [apiKey, setApiKey] = useState("");
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});
  const [importingModel, setImportingModel] = useState<string | null>(null);
  const [importingAllId, setImportingAllId] = useState<string | null>(null);
  const [importedKeys, setImportedKeys] = useState<Record<string, boolean>>({});

  const loadProviders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/providers");
      if (res.ok) {
        const data = await res.json();
        setProviders(Array.isArray(data) ? data : data.providers ?? []);
      }
    } catch {
      toast("Failed to load providers", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  const hasVerifiedProvider = providers.some((p) => p.isEnabled && p.isVerified);

  const openAdd = (presetType = "openai") => {
    const preset = PROVIDER_TYPES.find((t) => t.id === presetType) ?? PROVIDER_TYPES[0];
    setEditing(null);
    setType(preset.id);
    setName(preset.label.split(" (")[0]);
    setSlug(preset.id.replace(/_/g, "-"));
    setBaseUrl(preset.defaultUrl);
    setApiKey("");
    setIsEnabled(true);
    setModalOpen(true);
  };

  const openEdit = (p: AdminProviderDTO) => {
    setEditing(p);
    setName(p.name);
    setSlug(p.slug);
    setType(p.type);
    setBaseUrl(p.baseUrl || "");
    setApiKey("");
    setIsEnabled(p.isEnabled);
    setModalOpen(true);
  };

  const handleTypeChange = (nextType: string) => {
    setType(nextType);
    if (!editing) {
      const preset = PROVIDER_TYPES.find((t) => t.id === nextType);
      if (preset) {
        setBaseUrl(preset.defaultUrl);
        setName(preset.label.split(" (")[0]);
        setSlug(nextType.replace(/_/g, "-"));
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (type === "aster_v3_colab") {
      try {
        const parsed = new URL(baseUrl.trim());
        if (
          parsed.protocol !== "https:" ||
          !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.gradio\.live$/i.test(parsed.hostname) ||
          (parsed.pathname && parsed.pathname !== "/") ||
          parsed.search ||
          parsed.hash
        ) {
          toast(
            "Enter only the HTTPS *.gradio.live tunnel origin (no secret path in Base URL).",
            "error"
          );
          return;
        }
      } catch {
        toast("Enter a valid HTTPS *.gradio.live tunnel origin.", "error");
        return;
      }
      if (!editing && !apiKey.trim()) {
        toast("Secret path token is required for Aster V3 (Colab).", "error");
        return;
      }
    }

    setSaving(true);
    try {
      const url = editing
        ? `/api/admin/providers/${editing.id}`
        : "/api/admin/providers";
      const method = editing ? "PATCH" : "POST";
      const payload: Record<string, unknown> = {
        name: name.trim(),
        slug:
          slug.trim() ||
          name
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-"),
        type,
        baseUrl: baseUrl.trim(),
        isEnabled,
      };
      if (apiKey.trim()) {
        payload.apiKey = apiKey.trim();
      }
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data?.error || "Failed to save provider", "error");
        return;
      }
      setModalOpen(false);
      toast(
        editing
          ? "Provider updated — run Test Connection to verify"
          : "Provider added — click Test Connection to verify & discover models",
        "success"
      );
      await loadProviders();
      onChanged?.();
    } catch {
      toast("Network error saving provider", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: AdminProviderDTO) => {
    if (!confirm(`Delete provider "${p.name}" and its configured models?`)) return;
    try {
      const res = await fetch(`/api/admin/providers/${p.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      setProviders((prev) => prev.filter((item) => item.id !== p.id));
      toast("Provider deleted", "success");
      onChanged?.();
    } catch {
      toast("Failed to delete provider", "error");
    }
  };

  const handleTest = async (p: AdminProviderDTO) => {
    setTestingId(p.id);
    try {
      const res = await fetch(`/api/admin/providers/${p.id}/test`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      const ok = Boolean(data.ok && res.ok);
      const errorMsg = !ok
        ? data.error ||
          data.message ||
          `Could not reach ${p.baseUrl || p.name}. Verify the endpoint URL, network access, and API key.`
        : undefined;
      const result: TestResult = {
        ok,
        latencyMs: data.latencyMs,
        message: data.message,
        error: errorMsg,
        discoveredModels: data.discoveredModels ?? data.models ?? [],
      };
      setTestResults((prev) => ({ ...prev, [p.id]: result }));
      if (result.ok) {
        const count = result.discoveredModels?.length ?? 0;
        toast(
          count > 0
            ? `Verified ${p.name} (${result.latencyMs ?? 0}ms) · ${count} models discovered`
            : `Verified ${p.name} (${result.latencyMs ?? 0}ms)`,
          "success"
        );
      } else {
        toast(result.error || `Failed to verify ${p.name}`, "error");
      }
      await loadProviders();
      onChanged?.();
    } catch {
      const fallbackError = `Unable to reach ${p.baseUrl || p.name}. Ensure the server is running and accessible.`;
      setTestResults((prev) => ({
        ...prev,
        [p.id]: { ok: false, error: fallbackError },
      }));
      toast(fallbackError, "error");
    } finally {
      setTestingId(null);
    }
  };

  const importSingleModelRequest = async (providerId: string, raw: DiscoveredModel) => {
    const modelKey = typeof raw === "string" ? raw : raw.modelKey;
    const displayName =
      typeof raw === "string" ? raw : raw.displayName || raw.modelKey;
    const inferred = inferModelCapabilities(modelKey);
    const supportsImageGen =
      typeof raw !== "string" && typeof raw.supportsImageGen === "boolean"
        ? raw.supportsImageGen
        : inferred.supportsImageGen;
    const supportsVision =
      typeof raw !== "string" && typeof raw.supportsVision === "boolean"
        ? raw.supportsVision
        : inferred.supportsVision;
    const supportsReasoning =
      typeof raw !== "string" && typeof raw.supportsReasoning === "boolean"
        ? raw.supportsReasoning
        : inferred.supportsReasoning;

    const res = await fetch("/api/admin/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        providerId,
        modelKey,
        displayName,
        description: "Imported from provider discovery",
        contextWindow: 128000,
        supportsStreaming: !supportsImageGen,
        supportsReasoning,
        supportsVision,
        supportsImageGen,
        supportsTools: !supportsImageGen,
        isEnabled: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, modelKey, displayName, error: data?.error };
  };

  const handleImportModel = async (providerId: string, raw: DiscoveredModel) => {
    const modelKey = typeof raw === "string" ? raw : raw.modelKey;
    const token = `${providerId}:${modelKey}`;
    setImportingModel(token);
    try {
      const res = await importSingleModelRequest(providerId, raw);
      if (res.ok) {
        setImportedKeys((prev) => ({ ...prev, [token]: true }));
        toast(`Imported & enabled ${res.displayName}`, "success");
        await loadProviders();
        onChanged?.();
      } else if (res.status === 409) {
        setImportedKeys((prev) => ({ ...prev, [token]: true }));
        toast(`${res.displayName} is already configured`, "info");
      } else {
        toast(res.error || `Could not import ${modelKey}`, "error");
      }
    } catch {
      toast("Failed to import model", "error");
    } finally {
      setImportingModel(null);
    }
  };

  const handleImportAllModels = async (
    providerId: string,
    discovered: DiscoveredModel[]
  ) => {
    const batch = discovered.slice(0, 20);
    if (batch.length === 0) return;
    setImportingAllId(providerId);
    let added = 0;
    let skipped = 0;
    let failed = 0;

    try {
      for (const item of batch) {
        const key = typeof item === "string" ? item : item.modelKey;
        const token = `${providerId}:${key}`;
        if (importedKeys[token]) {
          skipped += 1;
          continue;
        }
        const res = await importSingleModelRequest(providerId, item);
        if (res.ok) {
          added += 1;
          setImportedKeys((prev) => ({ ...prev, [token]: true }));
        } else if (res.status === 409) {
          skipped += 1;
          setImportedKeys((prev) => ({ ...prev, [token]: true }));
        } else {
          failed += 1;
        }
      }

      if (added > 0) {
        toast(
          `Imported & enabled ${added} model${added === 1 ? "" : "s"}${
            skipped > 0 ? ` (${skipped} already configured)` : ""
          }`,
          "success"
        );
      } else if (skipped > 0 && failed === 0) {
        toast("All discovered models are already configured", "info");
      } else {
        toast("Could not import discovered models", "error");
      }
      await loadProviders();
      onChanged?.();
    } catch {
      toast("Network error importing models", "error");
    } finally {
      setImportingAllId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            AI Providers
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Connect live model providers. API keys are encrypted server-side with AES-256-GCM and never displayed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAdd("openai")}
          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] text-xs font-medium transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add provider
        </button>
      </div>

      {/* Quick-Setup Callout when zero providers are verified */}
      {!loading && !hasVerifiedProvider && (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)]/60 p-4 sm:p-5 space-y-4 shadow-[var(--shadow-subtle)]">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-muted)] text-[var(--accent)] flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-medium text-[var(--text-primary)]">
                Connect your first live AI provider
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Workspace chat and image generation activate as soon as at least one provider is verified and has an enabled model. Choose local or cloud below, then click{" "}
                <span className="text-[var(--text-primary)] font-medium">Test Connection</span>{" "}
                to verify and import models in one click.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                  <Server className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Local or Remote Ollama
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  No API key required. Point to{" "}
                  <code className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-primary)]">
                    http://localhost:11434
                  </code>{" "}
                  or your private Ollama host to auto-discover installed models.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openAdd("ollama")}
                className="self-start inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                Connect Ollama
              </button>
            </div>

            <div className="rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] p-3.5 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                  <Cloud className="w-3.5 h-3.5 text-[var(--accent)]" />
                  OpenAI, Anthropic, Gemini &amp; DeepSeek
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Paste your provider API key — encrypted at rest on the server with{" "}
                  <span className="text-[var(--text-primary)] font-medium">AES-256-GCM</span>{" "}
                  and never exposed to the browser.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAdd("openai")}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] text-xs font-medium transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Connect Cloud Provider
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <AsterLoadingSpinner size={24} />
        </div>
      ) : providers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] py-12 px-6 text-center space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No providers configured yet
          </p>
          <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
            Add OpenAI, Anthropic, Google Gemini, DeepSeek, Ollama, or any OpenAI-compatible endpoint using the options above.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {providers.map((p) => {
            const status = !p.isEnabled
              ? "Disabled"
              : p.isVerified
                ? "Verified"
                : "Unverified";
            const result = testResults[p.id];
            const discovered = result?.discoveredModels ?? [];
            const modelCount = p.modelCount ?? p._count?.models ?? 0;

            return (
              <div
                key={p.id}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-colors p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-medium text-[var(--text-primary)]">
                        {p.name}
                      </h3>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[11px] font-medium",
                          status === "Verified"
                            ? "bg-emerald-500/15 text-[var(--status-success)]"
                            : status === "Unverified"
                              ? "bg-amber-500/15 text-[var(--status-warning)]"
                              : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                        )}
                      >
                        {status}
                      </span>
                      {p.hasApiKey && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                          <KeyRound className="w-3 h-3 text-[var(--accent)]" />
                          {p.type === "aster_v3_colab"
                            ? "Secret path encrypted"
                            : "AES-256-GCM key saved"}
                        </span>
                      )}
                      {p.type === "ollama" && !p.hasApiKey && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                          Local / No key needed
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-secondary)]">
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-primary)]">
                        {getProviderTypeLabel(p.type)}
                      </span>
                      <span className="truncate max-w-full sm:max-w-xs font-mono text-[11px]">
                        {p.baseUrl || "Default endpoint"}
                      </span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span>
                        {modelCount} {modelCount === 1 ? "model" : "models"}
                      </span>
                      {p.lastCheckedAt && (
                        <>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="text-[var(--text-muted)]">
                            Checked {formatRelativeDate(p.lastCheckedAt)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTest(p)}
                      disabled={testingId === p.id}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-60 transition-colors"
                    >
                      {testingId === p.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                      ) : (
                        <PlugZap className="w-3.5 h-3.5 text-[var(--accent)]" />
                      )}
                      {testingId === p.id ? "Testing..." : "Test Connection"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border border-transparent hover:border-[var(--border-subtle)] transition-colors"
                      title="Edit provider"
                      aria-label={`Edit ${p.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:bg-red-500/10 transition-colors"
                      title="Delete provider"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Last error or live test result */}
                {(result || p.lastError) && (
                  <div
                    className={cn(
                      "rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2.5 border",
                      result?.ok
                        ? "bg-emerald-500/10 border-emerald-500/25 text-[var(--status-success)]"
                        : "bg-red-500/10 border-red-500/25 text-[var(--status-error)]"
                    )}
                  >
                    {result?.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 min-w-0">
                      {result?.ok ? (
                        <p className="leading-relaxed">
                          {result.message || (
                            <>
                              Connection verified
                              {result.latencyMs !== undefined ? ` in ${result.latencyMs} ms` : ""}.
                            </>
                          )}
                          {result.latencyMs !== undefined && result.message
                            ? ` (${result.latencyMs} ms)`
                            : ""}
                        </p>
                      ) : (
                        <>
                          <p className="font-medium leading-relaxed break-words">
                            {result?.error || p.lastError}
                          </p>
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            {p.type === "ollama"
                              ? "Make sure Ollama is running locally (ollama serve) or that the remote host is reachable from this server."
                              : p.type === "aster_v3_colab"
                                ? "Verify your Colab tunnel is active, the HTTPS *.gradio.live origin is current, and the rotated secret path token matches."
                                : "Check that the Base URL is correct, your API key is valid, and outbound network access is available."}
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Discovered Models 1-Click Import */}
                {discovered.length > 0 && (
                  <div className="rounded-xl bg-[var(--bg-main)] border border-[var(--border-default)] p-3.5 sm:p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div>
                        <span className="text-xs font-medium text-[var(--text-primary)]">
                          Discovered models ({discovered.length})
                        </span>
                        <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                          Import all at once or click individual models to enable them for workspace users.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={importingAllId === p.id}
                        onClick={() => handleImportAllModels(p.id, discovered)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-xs font-medium transition-colors shrink-0"
                      >
                        {importingAllId === p.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        {importingAllId === p.id
                          ? "Importing..."
                          : `Import & Enable Models${discovered.length > 20 ? " (Top 20)" : ""}`}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto pt-0.5">
                      {discovered.slice(0, 30).map((item, idx) => {
                        const key = typeof item === "string" ? item : item.modelKey;
                        const token = `${p.id}:${key}`;
                        const busy = importingModel === token;
                        const done = Boolean(importedKeys[token]);
                        return (
                          <button
                            key={`${key}-${idx}`}
                            type="button"
                            disabled={busy || importingAllId === p.id}
                            onClick={() => handleImportModel(p.id, item)}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors",
                              done
                                ? "bg-emerald-500/10 border-emerald-500/30 text-[var(--status-success)]"
                                : "bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border-[var(--border-default)] text-[var(--text-primary)]"
                            )}
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)]" />
                            ) : done ? (
                              <Check className="w-3 h-3 text-[var(--status-success)]" />
                            ) : (
                              <Download className="w-3 h-3 text-[var(--accent)]" />
                            )}
                            <span className="font-mono">{key}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Provider Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)]">
              <h3 className="text-base font-medium text-[var(--text-primary)]">
                {editing ? `Edit ${editing.name}` : "Add AI provider"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Provider type
                  </label>
                  <select
                    value={type}
                    onChange={(e) => handleTypeChange(e.target.value)}
                    disabled={Boolean(editing)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] disabled:opacity-60 focus:outline-none focus:border-[var(--border-strong)]"
                  >
                    {PROVIDER_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Display name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  {type === "aster_v3_colab"
                    ? "Tunnel Origin (HTTPS *.gradio.live)"
                    : "Base URL"}
                </label>
                <input
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  required={type === "aster_v3_colab"}
                  placeholder={
                    type === "ollama"
                      ? "http://localhost:11434"
                      : type === "aster_v3_colab"
                        ? "https://<tunnel>.gradio.live"
                        : "https://api.openai.com/v1"
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
                />
                {type === "aster_v3_colab" && (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Enter only the HTTPS tunnel origin. Never include the secret path here.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    {type === "aster_v3_colab"
                      ? "Secret Path Token"
                      : `API Key ${type === "ollama" ? "(optional for local Ollama)" : ""}`}
                  </label>
                  {editing?.hasApiKey && (
                    <span className="text-[11px] text-[var(--status-success)]">
                      {type === "aster_v3_colab"
                        ? "Token saved — leave blank to keep existing"
                        : "Key saved — leave blank to keep existing"}
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    editing?.hasApiKey
                      ? "••••••••••••••••••••"
                      : type === "aster_v3_colab"
                        ? "Rotated secret path segment"
                        : type === "ollama"
                          ? "Optional bearer token"
                          : "sk-..."
                  }
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
                />
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {type === "aster_v3_colab"
                    ? "Encrypted server-side with AES-256-GCM. The full gateway URL is assembled only on the server and never logged."
                    : "Encrypted server-side with AES-256-GCM before storage."}
                </p>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="rounded border-[var(--border-default)] accent-[var(--accent)]"
                />
                <span className="text-xs text-[var(--text-primary)]">
                  Enable this provider for workspace routing
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[38px] px-4 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {saving ? "Saving..." : editing ? "Save changes" : "Add provider"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
