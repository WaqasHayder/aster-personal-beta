"use client";

import React from "react";
import Link from "next/link";
import { AsterWordmark } from "@/components/brand/AsterLogo";
import { cn } from "@/lib/utils";

interface AuthShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  className,
}: AuthShellProps) {
  return (
    <div
      data-theme="dark"
      className="relative min-h-screen w-full overflow-hidden bg-[#031010] text-[var(--text-primary)] flex flex-col items-center justify-center px-4 py-12"
    >
      {/* Subtle atmospheric dark emerald light streaks */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -top-40 right-[-12%] h-[520px] w-[680px] rounded-full blur-[130px] opacity-30"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(0,229,171,0.42) 0%, rgba(0,229,171,0.06) 50%, transparent 75%)",
          }}
        />
        <div
          className="absolute -bottom-44 left-[-12%] h-[420px] w-[580px] rounded-full blur-[130px] opacity-20"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(0,229,171,0.3) 0%, transparent 70%)",
          }}
        />
        <div
          className="absolute inset-x-0 top-[28%] h-px opacity-25 -rotate-6"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(0,229,171,0.12) 25%, rgba(0,229,171,0.42) 55%, transparent 100%)",
          }}
        />
      </div>

      <div className={cn("relative z-10 w-full max-w-[420px]", className)}>
        {/* Brand wordmark above card */}
        <div className="mb-7 flex justify-center">
          <Link
            href="/"
            className="inline-flex items-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            aria-label="Back to Aster AI home"
          >
            <AsterWordmark size={26} />
          </Link>
        </div>

        {/* Centered translucent card */}
        <div className="rounded-2xl aster-glass border border-[var(--border-subtle)] p-7 sm:p-8 shadow-[var(--shadow-elevated)]">
          <div className="text-center">
            <h1 className="text-[22px] font-medium tracking-[-0.02em] text-[var(--text-primary)]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-2 text-[14px] font-normal leading-[1.55] text-[var(--text-secondary)]">
                {subtitle}
              </p>
            )}
          </div>

          <div className="mt-6">{children}</div>
        </div>

        {footer && (
          <div className="mt-6 text-center text-[13.5px] font-normal text-[var(--text-secondary)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
