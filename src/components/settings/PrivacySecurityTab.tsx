"use client";

import React, { useState } from "react";
import { KeyRound, ShieldCheck, Laptop } from "lucide-react";
import type { UserPreferenceDTO } from "@/types/aster";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";

interface PrivacySecurityTabProps {
  preferences: UserPreferenceDTO;
  onUpdatePreferences: (patch: Partial<UserPreferenceDTO>) => Promise<void>;
}

export function PrivacySecurityTab({
  preferences,
  onUpdatePreferences,
}: PrivacySecurityTabProps) {
  const { toast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/settings/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Could not update password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast("Password updated successfully", "success");
    } catch {
      setError("Network error updating password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Change Password */}
      <form
        onSubmit={handlePasswordSubmit}
        className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-5"
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-medium text-[var(--text-primary)]">
              Change password
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Use a strong password of at least 8 characters to keep your workspace secure.
            </p>
          </div>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-[var(--status-error)]">
            {error}
          </div>
        )}

        <div className="space-y-4 max-w-md">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Current password
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              New password
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Confirm new password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
            />
          </div>
        </div>

        <div>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-xs font-medium transition-colors"
          >
            {submitting ? "Updating..." : "Update password"}
          </button>
        </div>
      </form>

      {/* Privacy Analytics Toggle */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Usage diagnostics
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Allow anonymized performance telemetry (latency and error metrics) to help improve workspace reliability.
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={preferences.shareAnalytics}
          onClick={() =>
            onUpdatePreferences({ shareAnalytics: !preferences.shareAnalytics })
          }
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors",
            preferences.shareAnalytics
              ? "bg-[var(--accent)]"
              : "bg-[var(--bg-elevated)] border border-[var(--border-default)]"
          )}
        >
          <span
            className={cn(
              "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition-transform mt-0.5",
              preferences.shareAnalytics ? "translate-x-5" : "translate-x-0.5"
            )}
          />
        </button>
      </div>

      {/* Active Session Info */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
            <Laptop className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Current session
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Authenticated with HTTP-only session cookie · Active now
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--accent-muted)] text-[var(--accent)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
          Active
        </span>
      </div>
    </div>
  );
}
