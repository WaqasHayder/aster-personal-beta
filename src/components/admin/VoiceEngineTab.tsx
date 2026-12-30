"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Mic,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Shield,
  Trash2,
  Save,
  Loader2,
  PlugZap,
} from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";
import { cn, formatRelativeDate } from "@/lib/utils";

interface VoiceEngineSettings {
  configured: boolean;
  source: "database" | "env" | "none";
  maskedOrigin: string | null;
  enabled: boolean;
  adminOnly: boolean;
  lastStatus: string;
  lastCheckedAt: string | null;
  lastError: string | null;
  lastLatencyMs: number | null;
  endpoints: string[];
}

const KNOWN_ENDPOINTS = [
  "/prepare_reference",
  "/transcribe",
  "/synthesise",
  "/design_voice",
  "/mix_voice",
  "/make_scene",
  "/narr_step",
];

export function VoiceEngineTab() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<VoiceEngineSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [originInput, setOriginInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/voice", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load Voice Engine settings.");
      const data = await res.json();
      setSettings(data.settings as VoiceEngineSettings);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to load settings", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveOrigin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!originInput.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/voice", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ origin: originInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save Voice Engine URL.");
      setSettings(data.settings as VoiceEngineSettings);
      setOriginInput("");
      toast("Voice Engine URL saved (encrypted at rest). Run connection test next.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (field: "enabled" | "adminOnly", value: boolean) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/voice", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update setting.");
      setSettings(data.settings as VoiceEngineSettings);
      toast("Voice Engine policy updated", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Update failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/voice", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearOrigin: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to clear endpoint.");
      setSettings(data.settings as VoiceEngineSettings);
      toast("Stored Voice Engine URL cleared", "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Clear failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/admin/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(originInput.trim() ? { origin: originInput.trim() } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (data.settings) setSettings(data.settings as VoiceEngineSettings);
      if (data.ok) {
        toast(`Voice Engine online (${data.latencyMs}ms)`, "success");
      } else {
        toast(data.error || "Connection test failed", "error");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Connection test failed", "error");
    } finally {
      setTesting(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 flex items-center justify-center gap-3 text-sm text-[var(--text-muted)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading Voice Engine configuration...
      </div>
    );
  }

  const statusBadge =
    settings.lastStatus === "online"
      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
      : settings.lastStatus === "expired" || settings.lastStatus === "offline"
        ? "bg-red-500/15 text-[var(--status-error)] border-red-500/30"
        : "bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-default)]";

  return (
    <div className="space-y-6">
      {/* Status Card */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent)]/12 border border-[var(--accent)]/25 text-[var(--accent)] flex items-center justify-center shrink-0">
              <Mic className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-medium text-[var(--text-primary)]">
                  My-Voice-Studio Backend
                </h2>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border capitalize",
                    statusBadge
                  )}
                >
                  {settings.lastStatus === "online" ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <AlertTriangle className="w-3 h-3" />
                  )}
                  {settings.lastStatus}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Server-side encrypted Gradio origin for Voice Studio. The raw URL is never sent to browsers or logged.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || (!settings.configured && !originInput.trim())}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 transition-colors"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PlugZap className="w-3.5 h-3.5 text-[var(--accent)]" />
              )}
              Test connection
            </button>
            <button
              type="button"
              onClick={loadSettings}
              className="p-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors"
              title="Refresh"
              aria-label="Refresh Voice Engine status"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
            <p className="text-[11px] text-[var(--text-muted)]">Current Endpoint (Masked)</p>
            <p className="mt-1 text-xs font-mono text-[var(--text-primary)] truncate">
              {settings.maskedOrigin || "Not configured"}
            </p>
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">
              Source: {settings.source}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
            <p className="text-[11px] text-[var(--text-muted)]">Last Health Check</p>
            <p className="mt-1 text-xs text-[var(--text-primary)]">
              {settings.lastCheckedAt ? formatRelativeDate(settings.lastCheckedAt) : "Never checked"}
            </p>
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">
              {settings.lastLatencyMs ? `Latency: ${settings.lastLatencyMs}ms` : "No latency sample"}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
            <p className="text-[11px] text-[var(--text-muted)]">Access Mode</p>
            <p className="mt-1 text-xs text-[var(--text-primary)] flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[var(--accent)]" />
              {settings.adminOnly ? "Administrators only" : "All signed-in users"}
            </p>
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">
              Recommended: keep Admin-only for unauthenticated Colab tunnels.
            </p>
          </div>
        </div>

        {settings.lastError && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/25 px-3.5 py-2.5 text-xs text-[var(--status-error)]">
            Last error: {settings.lastError}
          </div>
        )}
      </div>

      {/* Rotate URL Form */}
      <form
        onSubmit={handleSaveOrigin}
        className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4"
      >
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">
            Rotate Endpoint URL (No Redeploy Required)
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Enter a trusted HTTPS origin (<code className="font-mono text-[11px]">https://&lt;tunnel&gt;.gradio.live</code> or <code className="font-mono text-[11px]">*.hf.space</code>). Paths, query strings, HTTP, and private IPs are blocked.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={originInput}
            onChange={(e) => setOriginInput(e.target.value)}
            placeholder="https://your-session.gradio.live"
            className="flex-1 h-10 px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors"
            autoComplete="off"
            spellCheck={false}
          />
          <button
            type="submit"
            disabled={saving || !originInput.trim()}
            className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:opacity-95 text-[var(--accent-foreground,#062118)] text-xs font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-opacity shrink-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save encrypted
          </button>
          {settings.source === "database" && (
            <button
              type="button"
              onClick={handleClear}
              disabled={saving}
              className="h-10 px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-red-500/10 border border-[var(--border-default)] hover:border-red-500/30 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
        </div>
      </form>

      {/* Policy & Discovered Endpoints */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">Runtime Access Controls</h3>

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-[var(--text-primary)]">Enable Voice Studio</p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Allow voice transcription and generation requests through Aster&apos;s server-side proxy.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => handleToggle("enabled", e.target.checked)}
              disabled={saving}
              className="mt-1 h-4 w-4 accent-[var(--accent)]"
            />
          </label>

          <div className="h-px bg-[var(--border-subtle)]" />

          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-[var(--text-primary)]">Admin-only generation (Recommended)</p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Keep generation restricted to administrators while using an unauthenticated public Colab tunnel.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.adminOnly}
              onChange={(e) => handleToggle("adminOnly", e.target.checked)}
              disabled={saving}
              className="mt-1 h-4 w-4 accent-[var(--accent)]"
            />
          </label>
        </div>

        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-3">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">Discovered Gradio Endpoints</h3>
          <div className="flex flex-wrap gap-2">
            {KNOWN_ENDPOINTS.map((ep) => {
              const found = settings.endpoints.includes(ep);
              return (
                <span
                  key={ep}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-mono border",
                    found
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                      : "bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]"
                  )}
                >
                  {ep}
                </span>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Clone, Transcribe, and Design run end-to-end with isolated per-job <code className="font-mono">session_hash</code>. Mix, Dialogue, and Narrate stay gated until multi-slot session isolation is backed by an authenticated gateway.
          </p>
        </div>
      </div>
    </div>
  );
}
