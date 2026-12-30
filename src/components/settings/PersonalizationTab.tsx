"use client";

import React, { useState } from "react";
import { Save } from "lucide-react";
import type { AIModelDTO, UserPreferenceDTO } from "@/types/aster";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";

interface PersonalizationTabProps {
  preferences: UserPreferenceDTO;
  models: AIModelDTO[];
  onUpdatePreferences: (patch: Partial<UserPreferenceDTO>) => Promise<void>;
}

const RESPONSE_STYLES: Array<{
  id: UserPreferenceDTO["responseStyle"];
  label: string;
  desc: string;
}> = [
  { id: "concise", label: "Concise", desc: "Direct, brief, and to the point" },
  { id: "balanced", label: "Balanced", desc: "Clear context without bloat" },
  { id: "detailed", label: "Detailed", desc: "Thorough explanations & examples" },
  { id: "technical", label: "Technical", desc: "Precise engineering terminology" },
];

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "ja", label: "Japanese" },
  { code: "zh", label: "Chinese" },
  { code: "ar", label: "Arabic" },
  { code: "ur", label: "Urdu" },
  { code: "pt", label: "Portuguese" },
];

export function PersonalizationTab({
  preferences,
  models,
  onUpdatePreferences,
}: PersonalizationTabProps) {
  const { toast } = useToast();
  const [customInstructions, setCustomInstructions] = useState(
    preferences.customInstructions ?? ""
  );
  const [responseStyle, setResponseStyle] = useState<UserPreferenceDTO["responseStyle"]>(
    preferences.responseStyle ?? "balanced"
  );
  const [preferredLanguage, setPreferredLanguage] = useState(
    preferences.preferredLanguage ?? "en"
  );
  const [preferredModelId, setPreferredModelId] = useState<string>(
    preferences.preferredModelId ?? ""
  );
  const [notificationsEmail, setNotificationsEmail] = useState(
    preferences.notificationsEmail ?? true
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdatePreferences({
        customInstructions,
        responseStyle,
        preferredLanguage,
        preferredModelId: preferredModelId || null,
        notificationsEmail,
      });
      toast("Personalization preferences saved", "success");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Custom Instructions */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-3">
        <div>
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Custom instructions
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Share what Aster should know about you and how you prefer responses structured.
          </p>
        </div>
        <textarea
          value={customInstructions}
          onChange={(e) => setCustomInstructions(e.target.value)}
          rows={4}
          placeholder="e.g. I'm a full-stack TypeScript engineer. Prefer practical code snippets over lengthy theory."
          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] resize-y"
        />
      </div>

      {/* Response Style */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
        <div>
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Preferred response style
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Controls default verbosity and tone across new chats.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {RESPONSE_STYLES.map((style) => {
            const active = responseStyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => setResponseStyle(style.id)}
                className={cn(
                  "p-3.5 rounded-xl border text-left transition-all",
                  active
                    ? "border-[var(--accent)] bg-[var(--bg-active)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-input)] hover:border-[var(--border-default)]"
                )}
              >
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {style.label}
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{style.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Language & Model */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Preferred language
          </label>
          <select
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            Preferred model
          </label>
          <select
            value={preferredModelId}
            onChange={(e) => setPreferredModelId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
          >
            <option value="">Auto (best available model)</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName} ({m.providerName})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Email Notifications */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Email notifications
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Receive important security alerts and account updates by email.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={notificationsEmail}
          onClick={() => setNotificationsEmail(!notificationsEmail)}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors",
            notificationsEmail
              ? "bg-[var(--accent)]"
              : "bg-[var(--bg-elevated)] border border-[var(--border-default)]"
          )}
        >
          <span
            className={cn(
              "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition-transform mt-0.5",
              notificationsEmail ? "translate-x-5" : "translate-x-0.5"
            )}
          />
        </button>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-xs font-medium transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? "Saving..." : "Save personalization"}
        </button>
      </div>
    </form>
  );
}
