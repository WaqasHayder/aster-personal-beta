"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Shield,
  Save,
  Mail,
  ExternalLink,
  Loader2,
} from "lucide-react";
import type { UserDTO } from "@/types/aster";
import { useToast } from "@/components/providers/ToastProvider";

interface ProfileTabProps {
  user: UserDTO | null;
  onUserUpdated: (user: UserDTO) => void;
}

export function ProfileTab({ user, onUserUpdated }: ProfileTabProps) {
  const { toast } = useToast();
  const [name, setName] = useState(user?.name ?? "");
  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [saving, setSaving] = useState(false);

  const [sendingVerification, setSendingVerification] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{
    message: string;
    devVerifyUrl?: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name ?? "");
      setFirstName(user.firstName ?? "");
    }
  }, [user]);

  if (!user) return null;

  const isDirty =
    name.trim() !== user.name ||
    firstName.trim() !== (user.firstName ?? "");

  const initials = (user.name || user.email)
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast("Display name cannot be empty", "error");
      return;
    }
    setSaving(true);
    try {
      const trimmedFirst = firstName.trim();
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          firstName: trimmedFirst ? trimmedFirst : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data?.error || "Could not update profile", "error");
        return;
      }
      onUserUpdated(
        data.user ?? {
          ...user,
          name: name.trim(),
          firstName: trimmedFirst ? trimmedFirst : null,
        }
      );
      toast("Profile updated", "success");
    } catch {
      toast("Network error updating profile", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSendVerification = async () => {
    setSendingVerification(true);
    setVerifyFeedback(null);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data?.error || "Could not send verification link", "error");
        return;
      }
      setVerifyFeedback({
        message: data.message || "Verification link generated.",
        devVerifyUrl: data.devVerifyUrl,
      });
      toast(
        data.devVerifyUrl
          ? "Verification link ready below"
          : data.message || "Verification requested",
        "success"
      );
    } catch {
      toast("Network error requesting verification link", "error");
    } finally {
      setSendingVerification(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-6">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-[var(--accent-muted)] border border-[var(--border-strong)] text-[var(--accent)] flex items-center justify-center text-lg font-medium shrink-0">
            {initials}
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-medium text-[var(--text-primary)] truncate">
                {user.name}
              </h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                <Shield className="w-3 h-3 text-[var(--accent)]" />
                {user.role === "ADMIN" ? "Administrator" : "Member"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-[var(--text-muted)]">
              <span className="truncate">{user.email}</span>
              {user.emailVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--status-success)]/10 text-[var(--status-success)] border border-[var(--status-success)]/25 font-medium">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--status-warning)]/10 text-[var(--status-warning)] border border-[var(--status-warning)]/25 font-medium">
                  <Clock className="w-3 h-3" />
                  Unverified
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
          <div className="space-y-1.5">
            <label
              htmlFor="profile-full-name"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Full name
            </label>
            <input
              id="profile-full-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-greeting-name"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Preferred greeting name
            </label>
            <input
              id="profile-greeting-name"
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="e.g., Waqas"
              maxLength={60}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
            />
            <p className="text-[11px] text-[var(--text-muted)]">
              Used in your welcome greeting. Leave blank to auto-format from your full name.
            </p>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="profile-email"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Email address
            </label>
            <input
              id="profile-email"
              type="email"
              value={user.email}
              disabled
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] text-sm text-[var(--text-muted)] cursor-not-allowed"
            />
          </div>
        </div>

        {/* Email Verification Action */}
        {!user.emailVerified && (
          <div className="rounded-xl bg-[var(--bg-elevated)]/50 border border-[var(--status-warning)]/25 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                  <Mail className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0" />
                  <span>Verify your email address</span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  Confirm ownership of {user.email} to secure your account.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSendVerification}
                disabled={sendingVerification}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 transition-colors shrink-0"
              >
                {sendingVerification ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Mail className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Send verification link</span>
                  </>
                )}
              </button>
            </div>

            {verifyFeedback && (
              <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2 text-xs">
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {verifyFeedback.message}
                </p>
                {verifyFeedback.devVerifyUrl && (
                  <Link
                    href={verifyFeedback.devVerifyUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] font-medium transition-colors"
                  >
                    <span>Open verification link</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end pt-2">
          <button
            type="submit"
            disabled={!isDirty || saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-medium transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? "Saving..." : "Save profile"}
          </button>
        </div>
      </div>
    </form>
  );
}
