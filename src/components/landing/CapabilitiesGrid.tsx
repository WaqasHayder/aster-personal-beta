"use client";

import React from "react";
import { motion } from "framer-motion";
import { Cpu, Brain, Image as ImageIcon, Code2, FolderKanban } from "lucide-react";

const PROVIDERS = ["OpenAI", "Anthropic", "Google Gemini", "DeepSeek", "Ollama"];

export function CapabilitiesGrid() {
  return (
    <section id="capabilities" className="relative py-20 sm:py-28 border-t border-[var(--border-subtle)]">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.5 }}
          className="max-w-2xl"
        >
          <p className="text-[13px] font-medium tracking-[0.04em] uppercase text-[var(--accent)]">
            Capabilities
          </p>
          <h2 className="mt-3 text-[32px] sm:text-[42px] font-medium tracking-[-0.025em] leading-[1.15] text-[var(--text-primary)]">
            Built for depth, speed, and everyday clarity.
          </h2>
          <p className="mt-4 text-[16px] leading-[1.65] text-[var(--text-secondary)]">
            Every capability in Aster is designed to work together cleanly—no cluttered dashboards, no locked-in ecosystems.
          </p>
        </motion.div>

        <div className="mt-12 grid gap-4 md:grid-cols-6">
          {/* Card 1: Multi-model intelligence (spans 4 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.45 }}
            className="md:col-span-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-6 sm:p-7 hover:border-[var(--border-strong)] transition-colors flex flex-col justify-between"
          >
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--accent)]">
                <Cpu className="h-5 w-5" />
              </div>
              <h3 className="mt-5 text-[20px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                Multi-model intelligence
              </h3>
              <p className="mt-2.5 max-w-xl text-[15px] leading-[1.65] text-[var(--text-secondary)]">
                Connect and switch seamlessly across frontier cloud models and local runtimes. Choose the right model for reasoning, synthesis, or rapid drafting within the same workspace.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              {PROVIDERS.map((provider) => (
                <span
                  key={provider}
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3.5 py-1 text-[12.5px] text-[var(--text-secondary)]"
                >
                  {provider}
                </span>
              ))}
            </div>
          </motion.div>

          {/* Card 2: Personal AI Memory (spans 2 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.45, delay: 0.05 }}
            className="md:col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-6 sm:p-7 hover:border-[var(--border-strong)] transition-colors"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--accent)]">
              <Brain className="h-5 w-5" />
            </div>
            <h3 className="mt-5 text-[20px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Personal AI Memory
            </h3>
            <p className="mt-2.5 text-[15px] leading-[1.65] text-[var(--text-secondary)]">
              Private, inspectable, and controllable. Review what Aster remembers, edit entries directly, or pause memory in temporary sessions.
            </p>
          </motion.div>

          {/* Card 3: Image Generation & Vision (spans 2 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="md:col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-6 sm:p-7 hover:border-[var(--border-strong)] transition-colors"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--accent)]">
              <ImageIcon className="h-5 w-5" />
            </div>
            <h3 className="mt-5 text-[20px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Image Generation &amp; Vision
            </h3>
            <p className="mt-2.5 text-[15px] leading-[1.65] text-[var(--text-secondary)]">
              Create bespoke imagery with aspect ratio control in Image Studio, or attach screenshots and diagrams for grounded visual understanding.
            </p>
          </motion.div>

          {/* Card 4: Coding & Live Sandboxed Canvas (spans 2 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.45, delay: 0.12 }}
            className="md:col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-6 sm:p-7 hover:border-[var(--border-strong)] transition-colors"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--accent)]">
              <Code2 className="h-5 w-5" />
            </div>
            <h3 className="mt-5 text-[20px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Coding &amp; Live Canvas
            </h3>
            <p className="mt-2.5 text-[15px] leading-[1.65] text-[var(--text-secondary)]">
              Render HTML, React, SVG, and Markdown artifacts in a side-by-side sandboxed Canvas with responsive viewports and version history.
            </p>
          </motion.div>

          {/* Card 5: Projects & Personal Library (spans 2 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.45, delay: 0.16 }}
            className="md:col-span-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-6 sm:p-7 hover:border-[var(--border-strong)] transition-colors"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--accent)]">
              <FolderKanban className="h-5 w-5" />
            </div>
            <h3 className="mt-5 text-[20px] font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Projects &amp; Personal Library
            </h3>
            <p className="mt-2.5 text-[15px] leading-[1.65] text-[var(--text-secondary)]">
              Keep ongoing work organized with project-specific instructions, attached reference files, and a unified library of every document and image.
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
