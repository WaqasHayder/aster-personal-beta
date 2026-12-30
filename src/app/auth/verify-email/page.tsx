"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, ArrowRight } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";

type VerifyState = "verifying" | "verified" | "error";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [state, setState] = useState<VerifyState>(token ? "verifying" : "error");
  const [message, setMessage] = useState<string>(
    token
      ? "Verifying your email address..."
      : "No verification token was provided in this link."
  );

  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    async function verify() {
      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });

        const data = await res.json().catch(() => ({}));

        if (cancelled) return;

        if (!res.ok) {
          setState("error");
          setMessage(data?.error || "This verification link is invalid or has expired.");
          return;
        }

        setState("verified");
        setMessage(data?.message || "Your email address has been verified.");
      } catch {
        if (cancelled) return;
        setState("error");
        setMessage("Unable to reach the server. Please try again.");
      }
    }

    verify();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <AuthShell
      title={
        state === "verifying"
          ? "Verifying email"
          : state === "verified"
          ? "Email verified"
          : "Verification failed"
      }
      subtitle={
        state === "verifying"
          ? "Please wait while we confirm your Aster account."
          : undefined
      }
    >
      {state === "verifying" && (
        <div className="flex flex-col items-center justify-center py-6 gap-4">
          <AsterLoadingSpinner size={30} />
          <p className="text-[14px] text-[var(--text-secondary)]">{message}</p>
        </div>
      )}

      {state === "verified" && (
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--accent)]">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <p className="text-[14.5px] leading-[1.6] text-[var(--text-secondary)]">{message}</p>
          <div className="flex flex-col gap-2.5 pt-1">
            <Link
              href="/chat"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] text-[14.5px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              <span>Open workspace</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/auth/sign-in"
              className="inline-flex h-10 w-full items-center justify-center rounded-full border border-[var(--border-default)] text-[13.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              Sign in
            </Link>
          </div>
        </div>
      )}

      {state === "error" && (
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-red-400/30 bg-red-500/10 text-[var(--status-error)]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <p className="text-[14.5px] leading-[1.6] text-[var(--text-secondary)]">{message}</p>
          <div className="flex flex-col gap-2.5 pt-1">
            <Link
              href="/auth/sign-in"
              className="inline-flex h-11 w-full items-center justify-center rounded-full bg-[var(--accent)] text-[14.5px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              Go to sign in
            </Link>
            <Link
              href="/"
              className="inline-flex h-10 w-full items-center justify-center rounded-full border border-[var(--border-default)] text-[13.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              Return home
            </Link>
          </div>
        </div>
      )}
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#031010] flex items-center justify-center">
          <AsterLoadingSpinner size={28} />
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
