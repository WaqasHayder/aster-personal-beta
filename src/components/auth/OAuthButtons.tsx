"use client";

import React from "react";

interface OAuthButtonsProps {
  disabled?: boolean;
}

export function OAuthButtons({ disabled = false }: OAuthButtonsProps) {
  return (
    <div className="space-y-2.5">
      <a
        href={disabled ? undefined : "/api/auth/oauth/google"}
        aria-disabled={disabled}
        className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)]/55 px-4 text-[14px] font-normal text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] transition-colors aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
          />
          <path
            fill="#34A853"
            d="M3.5 7.4l3.2 2.3C7.6 7.9 9.6 6.6 12 6.6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.4z"
          />
          <path
            fill="#FBBC05"
            d="M12 21.6c2.5 0 4.6-.8 6.2-2.3l-2.9-2.3c-.8.5-1.8.9-3.3.9-2.5 0-4.6-1.7-5.4-4l-3.2 2.5c1.6 3.1 4.8 5.2 8.6 5.2z"
          />
          <path
            fill="#4285F4"
            d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.5-2.1 3.2l2.9 2.3c1.7-1.6 3-4 3-7.8z"
          />
        </svg>
        <span>Continue with Google</span>
      </a>

      <a
        href={disabled ? undefined : "/api/auth/oauth/microsoft"}
        aria-disabled={disabled}
        className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)]/55 px-4 text-[14px] font-normal text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] transition-colors aria-disabled:pointer-events-none aria-disabled:opacity-50"
      >
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 21 21" aria-hidden="true">
          <rect x="1" y="1" width="9" height="9" fill="#F25022" />
          <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
          <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
          <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
        </svg>
        <span>Continue with Microsoft</span>
      </a>
    </div>
  );
}
