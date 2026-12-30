"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { AsterWordmark } from "@/components/brand/AsterLogo";

interface LandingFooterProps {
  isAuthenticated?: boolean;
}

export function LandingFooter({ isAuthenticated = false }: LandingFooterProps) {
  const primaryHref = isAuthenticated ? "/chat" : "/auth/sign-up";
  const year = new Date().getFullYear();

  return (
    <>
      {/* Final CTA Section */}
      <section className="relative py-20 sm:py-28 border-t border-[var(--border-subtle)] overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[340px] opacity-30 blur-[110px]"
          style={{
            background:
              "radial-gradient(ellipse at 50% 100%, rgba(0,229,171,0.38) 0%, transparent 70%)",
          }}
        />
        <div className="relative mx-auto max-w-4xl px-5 sm:px-8 text-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
            className="rounded-3xl border border-[var(--border-subtle)] aster-glass px-6 py-14 sm:px-12 sm:py-16"
          >
            <h2 className="text-[32px] sm:text-[46px] font-medium tracking-[-0.03em] leading-[1.12] text-[var(--text-primary)]">
              Ready to work with clarity?
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-[16px] leading-[1.65] text-[var(--text-secondary)]">
              Create your independent Aster account and start chatting, coding, and creating in one focused workspace.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link
                href={primaryHref}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-7 text-[15px] font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <span>Start chatting</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/auth/sign-in"
                className="inline-flex h-12 items-center justify-center rounded-full border border-[var(--border-default)] px-6 text-[15px] font-normal text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                Sign in
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Clean Professional Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-[#020c0c]">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div>
            <Link href="/" className="inline-flex items-center">
              <AsterWordmark size={22} />
            </Link>
            <p className="mt-2.5 text-[13.5px] text-[var(--text-muted)]">
              Independent multi-model AI workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-7 gap-y-3 text-[13.5px] text-[var(--text-secondary)]">
            <a href="#showcase" className="hover:text-[var(--text-primary)] transition-colors">
              Features
            </a>
            <a href="#capabilities" className="hover:text-[var(--text-primary)] transition-colors">
              Capabilities
            </a>
            <a href="#privacy" className="hover:text-[var(--text-primary)] transition-colors">
              Privacy
            </a>
            <a href="#faq" className="hover:text-[var(--text-primary)] transition-colors">
              FAQ
            </a>
            <Link href="/auth/sign-in" className="hover:text-[var(--text-primary)] transition-colors">
              Sign in
            </Link>
            <Link href={primaryHref} className="hover:text-[var(--text-primary)] transition-colors">
              Get started
            </Link>
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)]">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-5 py-5 text-[12.5px] text-[var(--text-muted)] sm:flex-row sm:items-center sm:px-8">
            <span>© {year} Aster AI. All rights reserved.</span>
            <span>Designed for thoughtful, private intelligence.</span>
          </div>
        </div>
      </footer>
    </>
  );
}
