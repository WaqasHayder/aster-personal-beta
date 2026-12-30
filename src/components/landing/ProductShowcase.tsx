"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  MessageSquare,
  Code2,
  Image as ImageIcon,
  Brain,
  FolderKanban,
  Paperclip,
  Sparkles,
  ArrowUp,
  Monitor,
  Tablet,
  Smartphone,
  Check,
  FileText,
  SlidersHorizontal,
} from "lucide-react";
import { AsterStar } from "@/components/brand/AsterLogo";
import { cn } from "@/lib/utils";

type TabId = "chat" | "canvas" | "images" | "memory" | "projects";

interface ShowcaseTab {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
}

const TABS: ShowcaseTab[] = [
  {
    id: "chat",
    label: "Multi-Model Chat",
    icon: MessageSquare,
    summary: "Stream responses from leading frontier and local models inside one distraction-free reading surface.",
  },
  {
    id: "canvas",
    label: "Interactive Canvas",
    icon: Code2,
    summary: "Edit, version, and preview HTML, React, SVG, and Markdown side-by-side in a strictly sandboxed frame.",
  },
  {
    id: "images",
    label: "Image Studio",
    icon: ImageIcon,
    summary: "Generate concept art and visual assets with aspect ratio control, reference uploads, and a persistent gallery.",
  },
  {
    id: "memory",
    label: "Personal Memory",
    icon: Brain,
    summary: "Inspectable, toggleable personal context so Aster adapts to your preferences without hidden black boxes.",
  },
  {
    id: "projects",
    label: "Projects & Library",
    icon: FolderKanban,
    summary: "Organize conversations, custom instructions, uploaded files, and generated artifacts into dedicated workspaces.",
  },
];

function ChatPreview() {
  return (
    <div className="grid min-h-[420px] grid-cols-1 md:grid-cols-12">
      {/* Mini sidebar */}
      <div className="hidden md:flex md:col-span-3 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-4">
        <div className="flex items-center justify-between mb-4">
          <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
            <AsterStar size={16} />
            Aster
          </span>
          <span className="rounded-md border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
            ⌘K
          </span>
        </div>
        <div className="rounded-full border border-[var(--border-default)] px-3 py-1.5 text-[12px] text-[var(--text-primary)] text-center mb-5">
          + New chat
        </div>
        <div className="text-[11px] text-[var(--text-muted)] mb-2 px-2">Today</div>
        <div className="space-y-1">
          <div className="rounded-lg bg-[var(--bg-active)] px-2.5 py-2 text-[12.5px] text-[var(--text-primary)] truncate">
            Q3 architecture review
          </div>
          <div className="rounded-lg px-2.5 py-2 text-[12.5px] text-[var(--text-secondary)] truncate">
            PostgreSQL indexing notes
          </div>
          <div className="rounded-lg px-2.5 py-2 text-[12.5px] text-[var(--text-secondary)] truncate">
            Design token audit
          </div>
        </div>
      </div>

      {/* Main chat area */}
      <div className="md:col-span-9 flex flex-col justify-between bg-[var(--bg-main)] p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-[12px] text-[var(--text-secondary)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span>Auto · Multi-Model Routing</span>
          </div>
          <span className="text-[11.5px] text-[var(--text-muted)]">Reasoning on</span>
        </div>

        <div className="my-6 space-y-5">
          <div className="flex justify-end">
            <div className="max-w-[82%] rounded-2xl bg-[var(--bg-user-bubble)] border border-[var(--border-subtle)] px-4 py-3 text-[13.5px] leading-[1.6] text-[var(--text-primary)]">
              Compare event-driven queues vs. transactional outbox for our billing webhooks, and outline a migration checklist.
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="mt-0.5 shrink-0">
              <AsterStar size={18} />
            </div>
            <div className="space-y-3 text-[13.5px] leading-[1.65] text-[var(--text-primary)]">
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)]">
                <Sparkles className="h-3 w-3 text-[var(--accent)]" />
                <span>Reasoned through delivery guarantees and idempotency</span>
              </div>
              <p className="text-[var(--text-primary)]">
                A transactional outbox guarantees that database state and webhook dispatch never drift apart. You commit the domain record and an outbox row in the same transaction, then relay asynchronously with idempotency keys.
              </p>
              <div className="grid gap-2 sm:grid-cols-2 pt-1">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[12px] font-medium text-[var(--accent)]">Transactional Outbox</div>
                  <div className="mt-1 text-[12px] text-[var(--text-secondary)]">
                    Atomic with DB writes; eliminates dual-write race conditions.
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="text-[12px] font-medium text-[var(--text-primary)]">Direct Queue Publish</div>
                  <div className="mt-1 text-[12px] text-[var(--text-secondary)]">
                    Lower latency, but requires compensating retries on broker failures.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Composer mock */}
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="text-[13px] text-[var(--text-muted)]">Ask Aster anything...</div>
          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] px-2.5 py-1">
                <Paperclip className="h-3 w-3" /> Attach
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-active)] border border-[var(--border-strong)] px-2.5 py-1 text-[var(--accent)]">
                Reasoning
              </span>
            </div>
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
              <ArrowUp className="h-3.5 w-3.5" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CanvasPreview() {
  return (
    <div className="grid min-h-[420px] grid-cols-1 lg:grid-cols-12">
      <div className="lg:col-span-5 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] bg-[var(--bg-main)] p-5">
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bg-user-bubble)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--text-primary)]">
            Build an interactive pricing estimator card with annual/monthly toggle and exportable markup.
          </div>
          <div className="flex items-start gap-2.5">
            <AsterStar size={16} className="mt-1 shrink-0" />
            <div className="space-y-2.5 text-[13px] leading-[1.6] text-[var(--text-secondary)]">
              <p className="text-[var(--text-primary)]">
                Created <span className="font-medium">SeatEstimator.tsx</span> and opened it in Canvas. You can test the live preview or switch to Code to save a new version.
              </p>
              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-active)] px-3 py-2 text-[12px] text-[var(--accent)] flex items-center justify-between">
                <span>SeatEstimator.tsx · v3</span>
                <span>Open</span>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[12px] text-[var(--text-muted)]">
          Ask for an edit or refinement...
        </div>
      </div>

      {/* Sandboxed Canvas side */}
      <div className="lg:col-span-7 flex flex-col bg-[var(--bg-sidebar)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-surface)] p-0.5 border border-[var(--border-subtle)]">
            <span className="rounded-md bg-[var(--bg-active)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--accent)]">
              Preview
            </span>
            <span className="px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)]">Code</span>
          </div>
          <div className="flex items-center gap-2 text-[var(--text-muted)]">
            <Monitor className="h-3.5 w-3.5 text-[var(--text-primary)]" />
            <Tablet className="h-3.5 w-3.5" />
            <Smartphone className="h-3.5 w-3.5" />
            <span className="ml-2 rounded-md border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
              v3
            </span>
          </div>
        </div>

        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-subtle)]">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-[var(--text-primary)]">Workspace Estimate</span>
              <span className="rounded-full bg-[var(--accent-muted)] px-2.5 py-0.5 text-[11px] text-[var(--accent)]">
                Sandboxed iframe
              </span>
            </div>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-3xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">12</span>
              <span className="text-[13px] text-[var(--text-secondary)]">active team members</span>
            </div>
            <div className="mt-4 h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div className="h-full w-3/5 rounded-full bg-[var(--accent)]" />
            </div>
            <div className="mt-4 flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
              <span>Isolated execution</span>
              <span className="text-[var(--accent)]">allow-scripts only</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ImagesPreview() {
  return (
    <div className="min-h-[420px] bg-[var(--bg-main)] p-5 sm:p-6 flex flex-col justify-between">
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="text-[13.5px] text-[var(--text-primary)]">
          Minimal architectural glass pavilion at dusk surrounded by dark evergreens, soft emerald ambient reflection, cinematic lighting
        </div>
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            <span className="rounded-full bg-[var(--bg-active)] border border-[var(--border-strong)] px-2.5 py-1 text-[var(--accent)]">
              16:9
            </span>
            <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[var(--text-secondary)]">
              1:1
            </span>
            <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[var(--text-secondary)]">
              9:16
            </span>
            <span className="rounded-full border border-[var(--border-subtle)] px-2.5 py-1 text-[var(--text-secondary)]">
              3 variations
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--accent-fg)]">
            Generate
          </span>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        {[
          {
            label: "Variation 01",
            ratio: "16:9",
            bg: "radial-gradient(circle at 75% 25%, rgba(0,229,171,0.34), rgba(6,24,22,0.92) 60%, #031010 100%)",
          },
          {
            label: "Variation 02",
            ratio: "16:9",
            bg: "linear-gradient(145deg, #06211d 0%, #0c3d35 45%, #031010 100%)",
          },
          {
            label: "Variation 03",
            ratio: "16:9",
            bg: "radial-gradient(ellipse at 30% 70%, rgba(16,217,152,0.28), #071b19 55%, #031010 100%)",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="group relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          >
            <div
              className="aspect-[16/10] w-full relative"
              style={{ background: card.bg }}
            >
              <div className="absolute inset-0 flex items-center justify-center opacity-35">
                <div className="h-16 w-24 rounded-lg border border-white/25 backdrop-blur-sm" />
              </div>
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>{card.label}</span>
                <span className="rounded bg-black/40 px-1.5 py-0.5 text-[10px]">{card.ratio}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MemoryPreview() {
  const memories = [
    {
      category: "Engineering",
      text: "Prefers TypeScript strict mode, concise explanations, and minimal dependencies.",
      active: true,
    },
    {
      category: "Writing Style",
      text: "Avoid hype language and keep technical summaries structured with clear next steps.",
      active: true,
    },
    {
      category: "Workflow",
      text: "Primary workspace stack is Next.js App Router, Prisma, and Tailwind CSS.",
      active: true,
    },
    {
      category: "Temporary",
      text: "Pause memory updates automatically during Temporary Chat sessions.",
      active: false,
    },
  ];

  return (
    <div className="min-h-[420px] bg-[var(--bg-main)] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <div className="text-[14px] font-medium text-[var(--text-primary)]">Personal Memory Vault</div>
          <div className="text-[12.5px] text-[var(--text-secondary)]">
            Every saved fact is transparent, editable, and toggleable at any time.
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-active)] border border-[var(--border-strong)] px-3 py-1 text-[12px] text-[var(--accent)]">
          <Check className="h-3.5 w-3.5" /> Memory enabled
        </span>
      </div>

      <div className="mt-4 space-y-2.5">
        {memories.map((item) => (
          <div
            key={item.text}
            className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5"
          >
            <div className="min-w-0">
              <span className="inline-block rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--accent)] mb-1.5">
                {item.category}
              </span>
              <p className="text-[13.5px] leading-[1.5] text-[var(--text-primary)]">{item.text}</p>
            </div>
            <div
              className={cn(
                "flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors",
                item.active ? "bg-[var(--accent)] justify-end" : "bg-[var(--bg-elevated)] justify-start"
              )}
            >
              <span className="h-4 w-4 rounded-full bg-[#031010]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProjectsPreview() {
  const projects = [
    {
      name: "Product Architecture",
      meta: "6 chats · 4 reference files · Custom instructions",
      accent: "Active workspace",
    },
    {
      name: "Design System Spec",
      meta: "3 chats · 2 Canvas artifacts · Token guidelines",
      accent: "Canvas linked",
    },
    {
      name: "Research Synthesis",
      meta: "5 chats · 7 PDF documents · Grounded notes",
      accent: "Library indexed",
    },
  ];

  return (
    <div className="min-h-[420px] bg-[var(--bg-main)] p-5 sm:p-6 flex flex-col justify-between">
      <div className="grid gap-4 sm:grid-cols-3">
        {projects.map((p) => (
          <div
            key={p.name}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between">
                <FolderKanban className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-[11px] text-[var(--text-muted)]">{p.accent}</span>
              </div>
              <div className="mt-3 text-[14px] font-medium text-[var(--text-primary)]">{p.name}</div>
              <div className="mt-1.5 text-[12.5px] leading-[1.55] text-[var(--text-secondary)]">
                {p.meta}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[13px] font-medium text-[var(--text-primary)]">Personal Library</span>
          <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filter by type
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {[
            { name: "system-architecture.pdf", size: "1.4 MB" },
            { name: "tokens-reference.md", size: "24 KB" },
            { name: "onboarding-flow.svg", size: "68 KB" },
          ].map((file) => (
            <div
              key={file.name}
              className="flex items-center gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2.5"
            >
              <FileText className="h-4 w-4 text-[var(--accent)] shrink-0" />
              <div className="min-w-0">
                <div className="truncate text-[12.5px] text-[var(--text-primary)]">{file.name}</div>
                <div className="text-[11px] text-[var(--text-muted)]">{file.size}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ProductShowcase() {
  const [activeTab, setActiveTab] = useState<TabId>("chat");
  const current = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <section id="showcase" className="relative py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.5 }}
          className="max-w-2xl"
        >
          <p className="text-[13px] font-medium tracking-[0.04em] uppercase text-[var(--accent)]">
            Workspace
          </p>
          <h2 className="mt-3 text-[32px] sm:text-[42px] font-medium tracking-[-0.025em] leading-[1.15] text-[var(--text-primary)]">
            One calm surface for every stage of your work.
          </h2>
          <p className="mt-4 text-[16px] leading-[1.65] text-[var(--text-secondary)]">
            Move from conversation to live code, visual generation, personal memory, and structured project files without leaving your flow.
          </p>
        </motion.div>

        {/* Interactive tab selector */}
        <div
          role="tablist"
          aria-label="Aster workspace capabilities"
          className="mt-10 flex flex-wrap gap-2"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] transition-all border",
                  isActive
                    ? "border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-default)]"
                )}
              >
                <Icon className={cn("h-3.5 w-3.5", isActive ? "text-[var(--accent)]" : "text-[var(--text-muted)]")} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <p className="mt-4 text-[14.5px] text-[var(--text-secondary)]">{current.summary}</p>

        {/* Preview container */}
        <div className="mt-6 overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]">
          {/* Minimal window chrome */}
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            </div>
            <div className="text-[11.5px] text-[var(--text-muted)]">
              aster.workspace / {current.label.toLowerCase()}
            </div>
            <div className="w-10" />
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: "easeOut" }}
            >
              {activeTab === "chat" && <ChatPreview />}
              {activeTab === "canvas" && <CanvasPreview />}
              {activeTab === "images" && <ImagesPreview />}
              {activeTab === "memory" && <MemoryPreview />}
              {activeTab === "projects" && <ProjectsPreview />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
