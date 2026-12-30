"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const FAQS = [
  {
    q: "What makes Aster AI different from single-model chat tools?",
    a: "Aster gives you one calm, unified workspace across multiple AI providers—including OpenAI, Anthropic, Google Gemini, DeepSeek, and local Ollama models—paired with live Canvas previews, Projects, Image Studio, and inspectable Personal Memory.",
  },
  {
    q: "Which AI models and providers can I use?",
    a: "Administrators can configure API keys or local endpoints for OpenAI, Anthropic, Google Gemini, DeepSeek, and Ollama. Once verified, models appear directly in the composer selector so you can pick the best model for each task.",
  },
  {
    q: "How does Personal Memory work, and can I turn it off?",
    a: "Personal Memory stores concise context about your preferences and ongoing work so you do not have to repeat yourself. You can inspect, edit, toggle, or delete any entry in Settings, or switch on Temporary Chat whenever you want a session that never writes to memory.",
  },
  {
    q: "How does the Interactive Canvas keep code previews safe?",
    a: "Canvas renders HTML, React, SVG, and Markdown artifacts inside a strictly sandboxed iframe (sandbox=\"allow-scripts\" without allow-same-origin). Previewed code cannot read your Aster cookies, local storage, or backend API credentials.",
  },
  {
    q: "Are my conversations, files, and projects private?",
    a: "Yes. Every conversation, project workspace, uploaded file, generated image, and memory record is scoped strictly to your authenticated Aster account and isolated from other users.",
  },
  {
    q: "Can I organize ongoing work into separate projects?",
    a: "Yes. Projects let you bundle dedicated instructions, uploaded reference files, conversations, and Canvas artifacts together so each initiative stays focused and easy to revisit.",
  },
];

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="relative py-20 sm:py-28 border-t border-[var(--border-subtle)]">
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.5 }}
          className="text-center"
        >
          <p className="text-[13px] font-medium tracking-[0.04em] uppercase text-[var(--accent)]">
            Questions
          </p>
          <h2 className="mt-3 text-[32px] sm:text-[40px] font-medium tracking-[-0.025em] leading-[1.15] text-[var(--text-primary)]">
            Clear answers, no fine print.
          </h2>
        </motion.div>

        <div className="mt-12 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          {FAQS.map((item, index) => {
            const isOpen = openIndex === index;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : index)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 py-5 text-left transition-colors hover:text-[var(--accent)]"
                >
                  <span className="text-[16px] font-medium tracking-[-0.01em] text-[var(--text-primary)]">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-4.5 w-4.5 shrink-0 text-[var(--text-muted)] transition-transform duration-200",
                      isOpen && "rotate-180 text-[var(--accent)]"
                    )}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: "easeOut" }}
                      className="overflow-hidden"
                    >
                      <p className="pb-5 pr-8 text-[15px] font-normal leading-[1.68] text-[var(--text-secondary)]">
                        {item.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
