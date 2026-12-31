"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy, PanelRightOpen } from "lucide-react";
import { cn } from "@/lib/utils";

const CANVAS_LANGUAGES = new Set([
  "html",
  "htm",
  "jsx",
  "tsx",
  "react",
  "svg",
  "css",
  "markdown",
  "md",
  "javascript",
  "js",
  "typescript",
  "ts",
  "python",
  "py",
  "json",
  "xml",
  "sql",
  "sh",
  "bash",
]);

function inferArtifactKind(lang: string, rawCode = ""): string {
  const l = lang.toLowerCase();
  if (l === "html" || l === "htm") return "html";
  if (l === "svg") return "svg";
  if (l === "jsx" || l === "tsx" || l === "react") return "react";
  if (l === "markdown" || l === "md") return "markdown";
  const trimmed = rawCode.trim();
  if (/^<!doctype\s+html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) return "html";
  if (/^<svg[\s>]/i.test(trimmed)) return "svg";
  if (
    /import\s+[\s\S]*?from\s+['"]react['"]/.test(trimmed) ||
    /export\s+default\s+(?:function|class|\()/.test(trimmed)
  ) {
    return "react";
  }
  return "code";
}

function inferArtifactLanguage(lang: string, kind: string): string {
  const l = lang.toLowerCase();
  if (l) return l;
  if (kind === "html") return "html";
  if (kind === "svg") return "svg";
  if (kind === "react") return "tsx";
  if (kind === "markdown") return "md";
  return "text";
}

function extractTextFromChildren(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromChildren).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractTextFromChildren(node.props.children);
  }
  return "";
}

interface MarkdownRendererProps {
  content: string;
  className?: string;
  onOpenInCanvas?: (opts: { title: string; kind: string; language: string; content: string }) => void;
}

function CodeBlock({
  language,
  rawCode,
  children,
  onOpenInCanvas,
}: {
  language: string;
  rawCode: string;
  children: React.ReactNode;
  onOpenInCanvas?: MarkdownRendererProps["onOpenInCanvas"];
}) {
  const [copied, setCopied] = useState(false);
  const normalizedLang = language.toLowerCase();
  const canOpenCanvas = Boolean(onOpenInCanvas) && (CANVAS_LANGUAGES.has(normalizedLang) || rawCode.length > 40);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleOpenCanvas = () => {
    if (!onOpenInCanvas) return;
    const kind = inferArtifactKind(normalizedLang, rawCode);
    const resolvedLang = inferArtifactLanguage(normalizedLang, kind);
    const label = resolvedLang && resolvedLang !== "text" ? resolvedLang.toUpperCase() : "Code";
    onOpenInCanvas({
      title: `${label} Snippet`,
      kind,
      language: resolvedLang,
      content: rawCode,
    });
  };

  return (
    <div className="my-4 rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
        <span className="font-mono uppercase tracking-wider text-[11px]">
          {normalizedLang || "code"}
        </span>
        <div className="flex items-center gap-1.5">
          {canOpenCanvas && (
            <button
              type="button"
              onClick={handleOpenCanvas}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors"
              title="Open in interactive Canvas"
            >
              <PanelRightOpen className="w-3.5 h-3.5" />
              <span>Open in Canvas</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            title="Copy code"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--status-success)]" />
                <span className="text-[var(--status-success)]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      <div className="p-3.5 overflow-x-auto">{children}</div>
    </div>
  );
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({
  content,
  className,
  onOpenInCanvas,
}: MarkdownRendererProps) {
  return (
    <div className={cn("aster-prose", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { detect: false, ignoreMissing: true }]]}
        components={{
          a({ href, children, ...props }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                {...props}
              >
                {children}
              </a>
            );
          },
          pre({ children }) {
            const child = React.Children.toArray(children)[0];
            let language = "";
            let rawCode = "";

            if (React.isValidElement<{ className?: string; children?: React.ReactNode }>(child)) {
              const cls = child.props.className || "";
              const match = /language-([\w-]+)/.exec(cls);
              if (match) language = match[1];
              rawCode = extractTextFromChildren(child.props.children).replace(/\n$/, "");
            } else {
              rawCode = extractTextFromChildren(children).replace(/\n$/, "");
            }

            return (
              <CodeBlock
                language={language}
                rawCode={rawCode}
                onOpenInCanvas={onOpenInCanvas}
              >
                <pre>{children}</pre>
              </CodeBlock>
            );
          },
          table({ children }) {
            return (
              <div className="my-4 overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                <table className="!my-0">{children}</table>
              </div>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
