"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Save } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";

interface SystemSettingsState {
  rateLimitRpm: number;
  registrationEnabled: boolean;
  maxUploadSizeMb: number;
  featureCanvas: boolean;
  featureMemory: boolean;
  featureProjects: boolean;
  featureImageGen: boolean;
  featureWebResearch: boolean;
}

const DEFAULTS: SystemSettingsState = {
  rateLimitRpm: 60,
  registrationEnabled: true,
  maxUploadSizeMb: 20,
  featureCanvas: true,
  featureMemory: true,
  featureProjects: true,
  featureImageGen: true,
  featureWebResearch: true,
};

function parseBool(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v === "true";
  return fallback;
}

function parseNum(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function SystemTab() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<SystemSettingsState>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSystem = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/settings");
      if (res.ok) {
        const data = await res.json();
        const raw = data.settings ?? data;
        setSettings({
          rateLimitRpm: parseNum(raw.rateLimitRpm ?? raw.rate_limit_rpm, DEFAULTS.rateLimitRpm),
          registrationEnabled: parseBool(
            raw.registrationEnabled ?? raw.registration_enabled,
            DEFAULTS.registrationEnabled
          ),
          maxUploadSizeMb: parseNum(
            raw.maxUploadSizeMb ?? raw.max_upload_size_mb,
            DEFAULTS.maxUploadSizeMb
          ),
          featureCanvas: parseBool(raw.featureCanvas ?? raw.feature_canvas, DEFAULTS.featureCanvas),
          featureMemory: parseBool(raw.featureMemory ?? raw.feature_memory, DEFAULTS.featureMemory),
          featureProjects: parseBool(
            raw.featureProjects ?? raw.feature_projects,
            DEFAULTS.featureProjects
          ),
          featureImageGen: parseBool(
            raw.featureImageGen ?? raw.feature_image_gen,
            DEFAULTS.featureImageGen
          ),
          featureWebResearch: parseBool(
            raw.featureWebResearch ?? raw.feature_web_research,
            DEFAULTS.featureWebResearch
          ),
        });
      }
    } catch {
      toast("Failed to load system settings", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadSystem();
  }, [loadSystem]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error();
      toast("System settings saved", "success");
    } catch {
      toast("Failed to save system settings", "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <AsterLoadingSpinner size={24} />
      </div>
    );
  }

  const featureFlags: Array<{
    key: keyof SystemSettingsState;
    label: string;
    desc: string;
  }> = [
    { key: "featureCanvas", label: "Canvas", desc: "Interactive code, HTML, and SVG artifact studio" },
    { key: "featureMemory", label: "Memory", desc: "Cross-conversation user memory storage & recall" },
    { key: "featureProjects", label: "Projects", desc: "Dedicated project workspaces with custom instructions" },
    { key: "featureImageGen", label: "Image Gen", desc: "Image generation when an image model is configured" },
    { key: "featureWebResearch", label: "Web Research", desc: "Live web search when search API keys are configured" },
  ];

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Operational Limits */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5">
        <div>
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Workspace limits &amp; access
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Control rate limits, file upload caps, and new account sign-ups.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Rate limit (requests per minute / user)
            </label>
            <input
              type="number"
              min={5}
              max={1000}
              value={settings.rateLimitRpm}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  rateLimitRpm: Number(e.target.value) || 60,
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Max upload size (MB)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={settings.maxUploadSizeMb}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  maxUploadSizeMb: Number(e.target.value) || 20,
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Allow new registrations
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Permit new users to create accounts on the sign-up screen.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.registrationEnabled}
            onClick={() =>
              setSettings((prev) => ({
                ...prev,
                registrationEnabled: !prev.registrationEnabled,
              }))
            }
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors",
              settings.registrationEnabled
                ? "bg-[var(--accent)]"
                : "bg-[var(--bg-elevated)] border border-[var(--border-default)]"
            )}
          >
            <span
              className={cn(
                "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition-transform mt-0.5",
                settings.registrationEnabled ? "translate-x-5" : "translate-x-0.5"
              )}
            />
          </button>
        </div>
      </div>

      {/* Feature Flags */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Feature flags
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Enable or disable core workspace capabilities globally.
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {featureFlags.map((flag) => {
            const checked = Boolean(settings[flag.key]);
            return (
              <div
                key={flag.key}
                className="px-6 py-4 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {flag.label}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">{flag.desc}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() =>
                    setSettings((prev) => ({ ...prev, [flag.key]: !checked }))
                  }
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors",
                    checked
                      ? "bg-[var(--accent)]"
                      : "bg-[var(--bg-elevated)] border border-[var(--border-default)]"
                  )}
                >
                  <span
                    className={cn(
                      "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition-transform mt-0.5",
                      checked ? "translate-x-5" : "translate-x-0.5"
                    )}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-xs font-medium transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? "Saving..." : "Save system settings"}
        </button>
      </div>
    </form>
  );
}
