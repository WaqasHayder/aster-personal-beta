"use client";

import React from "react";
import { motion } from "framer-motion";
import { ShieldCheck, KeyRound, Box, UserCheck } from "lucide-react";

const COMMITMENTS = [
  {
    icon: ShieldCheck,
    title: "User-isolated data",
    description:
      "Every conversation, uploaded file, project, artifact, and memory item is strictly scoped to your authenticated account.",
  },
  {
    icon: KeyRound,
    title: "Server-encrypted provider keys",
    description:
      "API credentials for connected AI providers are encrypted at rest on the server and never exposed to client browsers.",
  },
  {
    icon: Box,
    title: "Sandboxed iframe execution",
    description:
      "Live Canvas previews execute inside isolated sandboxed frames without same-origin access to your session cookies or storage.",
  },
  {
    icon: UserCheck,
    title: "Independent Aster accounts",
    description:
      "First-party accounts with HTTP-only session cookies, strong password hashing, and optional OAuth sign-in when configured.",
  },
];

export function PrivacySection() {
  return (
    <section id="privacy" className="relative py-20 sm:py-28 border-t border-[var(--border-subtle)]">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.5 }}
            className="lg:col-span-5"
          >
            <p className="text-[13px] font-medium tracking-[0.04em] uppercase text-[var(--accent)]">
              Privacy &amp; Security
            </p>
            <h2 className="mt-3 text-[32px] sm:text-[40px] font-medium tracking-[-0.025em] leading-[1.15] text-[var(--text-primary)]">
              Engineered for boundaries you can verify.
            </h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[var(--text-secondary)]">
              Trust shouldn&apos;t rely on vague promises. Aster is architected with strict account isolation, encrypted secrets management, and isolated code execution from the ground up.
            </p>
          </motion.div>

          <div className="lg:col-span-7 grid gap-4 sm:grid-cols-2">
            {COMMITMENTS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ duration: 0.45, delay: idx * 0.05 }}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-6"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--accent)]">
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <h3 className="mt-4 text-[16.5px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[14.5px] leading-[1.62] text-[var(--text-secondary)]">
                    {item.description}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
