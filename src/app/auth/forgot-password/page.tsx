"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Mail, AlertCircle, CheckCircle2, ArrowLeft, ExternalLink } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError("Please enter the email address associated with your account.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data?.error || "Unable to process your request. Please try again.");
        setLoading(false);
        return;
      }

      const localLink: string | null =
        data?.resetUrl ||
        data?.resetLink ||
        data?.devResetUrl ||
        (data?.token ? `/auth/reset-password?token=${encodeURIComponent(data.token)}` : null);

      setDevResetUrl(localLink);
      setSubmitted(true);
      setLoading(false);
    } catch {
      setError("Unable to reach the server. Please try again.");
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={submitted ? "Check your inbox" : "Reset your password"}
      subtitle={
        submitted
          ? "If an account exists for that email address, we've prepared a password reset link."
          : "Enter your account email and we'll send you a link to set a new password."
      }
      footer={
        <Link
          href="/auth/sign-in"
          className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to sign in</span>
        </Link>
      }
    >
      {submitted ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-active)] p-4 text-[13.5px] leading-[1.6] text-[var(--text-primary)]">
            <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[var(--accent)]" />
            <div>
              <p>
                Reset instructions have been generated for <span className="font-medium">{email.trim()}</span>.
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                The link expires automatically for your security.
              </p>
            </div>
          </div>

          {devResetUrl && (
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-input)] p-4">
              <div className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-[var(--accent)]">
                Local development reset link
              </div>
              <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                Email delivery is running in local mode. Use the link below to test password reset immediately:
              </p>
              <Link
                href={devResetUrl}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <span>Open reset link</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              setDevResetUrl(null);
            }}
            className="flex h-10 w-full items-center justify-center rounded-full border border-[var(--border-default)] text-[13.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            Try another email
          </button>
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-400/25 bg-red-500/10 px-3.5 py-3 text-[13px] leading-[1.5] text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-error)]" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="forgot-email"
                className="block text-[13px] font-normal text-[var(--text-secondary)] mb-1.5"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-input)] pl-10 pr-3.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-[14.5px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <AsterLoadingSpinner size={16} />
                  <span>Sending link...</span>
                </>
              ) : (
                <span>Send reset link</span>
              )}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
