"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { User, Mail, Lock, Eye, EyeOff, AlertCircle, Check } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { OAuthButtons } from "@/components/auth/OAuthButtons";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import { useToast } from "@/components/providers/ToastProvider";
import { cn } from "@/lib/utils";

function evaluatePassword(pw: string) {
  const minLength = pw.length >= 8;
  const hasCase = /[a-z]/.test(pw) && /[A-Z]/.test(pw);
  const hasNumberOrSymbol = /[\d\W]/.test(pw);
  const score = [minLength, hasCase, hasNumberOrSymbol, pw.length >= 12].filter(Boolean).length;
  return { minLength, hasCase, hasNumberOrSymbol, score };
}

export default function SignUpPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePassword(password), [password]);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data?.error || "Could not create your account. Please try again.");
        setLoading(false);
        return;
      }

      toast("Account created. Welcome to Aster.", "success");
      router.push("/chat");
      router.refresh();
    } catch {
      setError("Unable to reach the server. Please try again.");
      setLoading(false);
    }
  }

  const strengthLabel =
    password.length === 0
      ? ""
      : !strength.minLength
      ? "Too short"
      : strength.score <= 2
      ? "Fair"
      : strength.score === 3
      ? "Good"
      : "Strong";

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start working with Aster in one private, multi-model workspace."
      footer={
        <>
          Already have an account?{" "}
          <Link
            href="/auth/sign-in"
            className="text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors"
          >
            Sign in
          </Link>
        </>
      }
    >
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
            htmlFor="sign-up-name"
            className="block text-[13px] font-normal text-[var(--text-secondary)] mb-1.5"
          >
            Full name
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              id="sign-up-name"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex Mercer"
              className="h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-input)] pl-10 pr-3.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none transition-colors"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="sign-up-email"
            className="block text-[13px] font-normal text-[var(--text-secondary)] mb-1.5"
          >
            Email
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              id="sign-up-email"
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

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="sign-up-password"
              className="block text-[13px] font-normal text-[var(--text-secondary)]"
            >
              Password
            </label>
            {strengthLabel && (
              <span
                className={cn(
                  "text-[11.5px]",
                  !strength.minLength
                    ? "text-[var(--status-error)]"
                    : strength.score >= 3
                    ? "text-[var(--accent)]"
                    : "text-[var(--status-warning)]"
                )}
              >
                {strengthLabel}
              </span>
            )}
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              id="sign-up-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="h-11 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-input)] pl-10 pr-10 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {/* Strength meter & checklist */}
          {password.length > 0 && (
            <div className="mt-2.5 space-y-2">
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((level) => (
                  <div
                    key={level}
                    className={cn(
                      "h-1 rounded-full transition-colors",
                      strength.score >= level
                        ? strength.minLength
                          ? "bg-[var(--accent)]"
                          : "bg-[var(--status-error)]"
                        : "bg-[var(--bg-elevated)]"
                    )}
                  />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-[var(--text-muted)]">
                <span className={cn("inline-flex items-center gap-1", strength.minLength && "text-[var(--accent)]")}>
                  <Check className="h-3 w-3" /> 8+ characters
                </span>
                <span className={cn("inline-flex items-center gap-1", strength.hasCase && "text-[var(--accent)]")}>
                  <Check className="h-3 w-3" /> Upper &amp; lowercase
                </span>
                <span className={cn("inline-flex items-center gap-1", strength.hasNumberOrSymbol && "text-[var(--accent)]")}>
                  <Check className="h-3 w-3" /> Number or symbol
                </span>
              </div>
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="sign-up-confirm"
            className="block text-[13px] font-normal text-[var(--text-secondary)] mb-1.5"
          >
            Confirm password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              id="sign-up-confirm"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className={cn(
                "h-11 w-full rounded-xl border bg-[var(--bg-input)] pl-10 pr-3.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none transition-colors",
                confirmPassword.length > 0 && !passwordsMatch
                  ? "border-red-400/50 focus:border-red-400"
                  : "border-[var(--border-default)] focus:border-[var(--border-strong)]"
              )}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-[14.5px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <AsterLoadingSpinner size={16} />
              <span>Creating account...</span>
            </>
          ) : (
            <span>Create account</span>
          )}
        </button>
      </form>

      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-[var(--border-subtle)]" />
        <span className="text-[12px] text-[var(--text-muted)]">or</span>
        <div className="h-px flex-1 bg-[var(--border-subtle)]" />
      </div>

      <OAuthButtons disabled={loading} />
    </AuthShell>
  );
}
