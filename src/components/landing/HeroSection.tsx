"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Compass, Sparkles, Layers } from "lucide-react";
import { AsterOrbitalStar } from "@/components/brand/AsterLogo";

interface HeroSectionProps {
  isAuthenticated?: boolean;
}

const PILLARS = [
  {
    icon: Compass,
    title: "Plan",
    description: "Structure complex ideas, roadmaps, and research with clarity.",
  },
  {
    icon: Sparkles,
    title: "Create",
    description: "Draft writing, live code, and visuals in one cohesive studio.",
  },
  {
    icon: Layers,
    title: "Analyze",
    description: "Synthesize documents, data, and architecture across leading models.",
  },
];

export function HeroSection({ isAuthenticated = false }: HeroSectionProps) {
  const primaryHref = isAuthenticated ? "/chat" : "/auth/sign-up";

  return (
    <section className="relative overflow-hidden pt-16 pb-20 sm:pt-24 sm:pb-28 lg:pt-28 lg:pb-32">
      {/* Subtle curved emerald horizon light sweep & cinematic atmosphere */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-36 right-[-10%] h-[560px] w-[760px] rounded-full blur-[135px] opacity-32"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(0, 229, 171, 0.44) 0%, rgba(103, 245, 255, 0.1) 36%, rgba(0, 229, 171, 0.04) 56%, transparent 74%)",
          }}
        />
        <div
          className="absolute bottom-[-18%] left-[-8%] h-[360px] w-[540px] rounded-full blur-[125px] opacity-20"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(0, 229, 171, 0.24) 0%, transparent 70%)",
          }}
        />
        {/* Curved emerald horizon arc sweeping gracefully behind the 3D Aster star */}
        <svg
          className="absolute inset-x-0 top-[24%] h-[420px] w-full opacity-75"
          viewBox="0 0 1440 420"
          fill="none"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="aster-horizon-stroke" x1="120" y1="260" x2="1320" y2="120" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00E5AB" stopOpacity="0" />
              <stop offset="32%" stopColor="#00E5AB" stopOpacity="0.14" />
              <stop offset="68%" stopColor="#67F5FF" stopOpacity="0.42" />
              <stop offset="84%" stopColor="#00E5AB" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#00E5AB" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="aster-horizon-wash" cx="72%" cy="46%" r="48%">
              <stop offset="0%" stopColor="#00E5AB" stopOpacity="0.16" />
              <stop offset="48%" stopColor="#00E5AB" stopOpacity="0.045" />
              <stop offset="100%" stopColor="#031010" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path
            d="M-60 330 Q 480 265, 960 155 T 1520 75 L 1520 420 L -60 420 Z"
            fill="url(#aster-horizon-wash)"
          />
          <path
            d="M-60 330 Q 480 265, 960 155 T 1520 75"
            stroke="url(#aster-horizon-stroke)"
            strokeWidth="1.25"
          />
          <path
            d="M-60 356 Q 510 296, 985 190 T 1520 112"
            stroke="url(#aster-horizon-stroke)"
            strokeWidth="0.75"
            strokeOpacity="0.4"
          />
        </svg>
      </div>

      <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Editorial copy column */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-7"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-3.5 py-1.5 text-[12.5px] font-normal tracking-[0.005em] text-[var(--text-secondary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] mb-7">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_8px_rgba(0,229,171,0.75)]" />
              <span>Independent multi-model intelligence</span>
            </div>

            <h1 className="text-[48px] sm:text-[64px] lg:text-[74px] xl:text-[82px] font-medium tracking-[-0.036em] leading-[1.02] text-[var(--text-primary)]">
              Make more
              <br />
              possible.
            </h1>

            <p className="mt-6 max-w-[34rem] text-[17px] sm:text-[18.5px] font-normal leading-[1.66] text-[var(--text-secondary)]">
              A thoughtful AI partner to plan, create, analyze, and get things done with clarity and confidence.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3.5">
              <Link
                href={primaryHref}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-7 text-[15px] font-medium tracking-[-0.01em] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors shadow-[0_0_32px_rgba(0,229,171,0.2)]"
              >
                <span>Start chatting</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#showcase"
                className="inline-flex h-12 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)]/55 px-6 text-[15px] font-normal text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                Explore Aster
              </a>
            </div>
          </motion.div>

          {/* 3D Sculpted Orbital Star focal column */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-5 flex items-center justify-center"
          >
            <div className="relative flex h-[280px] w-[280px] sm:h-[360px] sm:w-[360px] items-center justify-center">
              {/* Concentric subtle orbital hairlines */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full border border-[var(--border-subtle)] opacity-55"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-8 rounded-full border border-[var(--border-subtle)] opacity-35"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-8 rounded-full opacity-45 blur-3xl"
                style={{
                  background:
                    "radial-gradient(circle, rgba(0,229,171,0.22) 0%, rgba(103,245,255,0.06) 42%, transparent 72%)",
                }}
              />
              <div className="hidden sm:block">
                <AsterOrbitalStar size={324} variant="hero" />
              </div>
              <div className="block sm:hidden">
                <AsterOrbitalStar size={244} variant="hero" />
              </div>
            </div>
          </motion.div>
        </div>

        {/* Three clean pillars */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="mt-16 sm:mt-20 grid gap-5 sm:grid-cols-3 border-t border-[var(--border-subtle)] pt-10"
        >
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="flex items-start gap-3.5 pr-4">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                    {pillar.title}
                  </h2>
                  <p className="mt-1 text-[14px] font-normal leading-[1.62] text-[var(--text-secondary)]">
                    {pillar.description}
                  </p>
                </div>
              </div>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
}
