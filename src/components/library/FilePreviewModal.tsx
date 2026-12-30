"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  X,
  Download,
  Copy,
  Check,
  FileText,
  Code2,
  Image as ImageIcon,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import type { ArtifactDTO, StoredFileDTO } from "@/types/aster";
import { formatBytes, formatRelativeDate } from "@/lib/utils";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";

export type PreviewItem =
  | { type: "file"; item: StoredFileDTO }
  | { type: "artifact"; item: ArtifactDTO };

interface FilePreviewModalProps {
  preview: PreviewItem | null;
  onClose: () => void;
}

const TEXT_MIME_PREFIXES = [
  "text/",
  "application/json",
  "application/javascript",
  "application/typescript",
  "application/xml",
  "application/x-yaml",
];

function isTextFile(file: StoredFileDTO) {
  if (file.kind === "code") return true;
  return TEXT_MIME_PREFIXES.some((prefix) => file.mimeType.startsWith(prefix));
}

export function FilePreviewModal({ preview, onClose }: FilePreviewModalProps) {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<number>(1);
  const [viewMode, setViewMode] = useState<"preview" | "code">("code");

  useEffect(() => {
    if (!preview) return;
    setCopied(false);
    setTextContent(null);

    if (preview.type === "artifact") {
      const art = preview.item;
      setSelectedVersion(art.currentVersion || 1);
      setViewMode(art.kind === "html" || art.kind === "svg" ? "preview" : "code");
      return;
    }

    const file = preview.item;
    if (isTextFile(file)) {
      setLoadingText(true);
      fetch(`/api/files/${file.id}`)
        .then((res) => (res.ok ? res.text() : ""))
        .then((txt) => setTextContent(txt))
        .catch(() => setTextContent("Unable to load file preview."))
        .finally(() => setLoadingText(false));
    }
  }, [preview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (preview) {
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }
  }, [preview, onClose]);

  if (!preview) return null;

  const handleCopy = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (preview.type === "artifact") {
    const art = preview.item;
    const versions = art.versions ?? [];
    const activeVer =
      versions.find((v) => v.version === selectedVersion) ??
      versions[versions.length - 1];
    const code = activeVer?.content ?? "";
    const canRenderHtml = art.kind === "html" || art.kind === "svg";

    const handleDownloadArtifact = () => {
      const ext =
        art.kind === "html"
          ? "html"
          : art.kind === "svg"
            ? "svg"
            : art.kind === "markdown"
              ? "md"
              : art.language || "txt";
      const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${art.title.replace(/[^a-z0-9-_]/gi, "_").toLowerCase()}.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    };

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-4xl max-h-[88vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent-muted)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {art.title}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {art.kind.toUpperCase()} · {art.language} · Updated {formatRelativeDate(art.updatedAt)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {versions.length > 1 && (
                <select
                  value={selectedVersion}
                  onChange={(e) => setSelectedVersion(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-default)] text-xs text-[var(--text-primary)]"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.version}>
                      v{v.version}
                    </option>
                  ))}
                </select>
              )}

              {canRenderHtml && (
                <div className="inline-flex rounded-lg bg-[var(--bg-elevated)] p-0.5 border border-[var(--border-subtle)]">
                  <button
                    onClick={() => setViewMode("preview")}
                    className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                      viewMode === "preview"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    Preview
                  </button>
                  <button
                    onClick={() => setViewMode("code")}
                    className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                      viewMode === "code"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    Code
                  </button>
                </div>
              )}

              <button
                onClick={() => handleCopy(code)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--status-success)]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                onClick={handleDownloadArtifact}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] text-xs font-medium transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-auto bg-[var(--bg-main)]">
            {canRenderHtml && viewMode === "preview" ? (
              <iframe
                title={art.title}
                sandbox="allow-scripts"
                srcDoc={
                  art.kind === "svg"
                    ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#081b19;">${code}</body></html>`
                    : code
                }
                className="w-full h-[65vh] border-0 bg-white"
              />
            ) : (
              <pre className="p-5 text-xs leading-relaxed font-mono text-[var(--text-primary)] overflow-x-auto whitespace-pre-wrap break-words">
                <code>{code || "// Empty artifact"}</code>
              </pre>
            )}
          </div>

          {art.conversationId && (
            <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-end">
              <Link
                href={`/chat/${art.conversationId}`}
                className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] hover:underline underline-offset-4"
              >
                Open in conversation
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  // StoredFile preview
  const file = preview.item;
  const isImage =
    file.kind === "image" ||
    file.kind === "generated_image" ||
    file.mimeType.startsWith("image/");
  const isPdf = file.mimeType === "application/pdf";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent)] flex items-center justify-center shrink-0">
              {isImage ? (
                <ImageIcon className="w-4 h-4" />
              ) : file.kind === "code" ? (
                <Code2 className="w-4 h-4" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-[var(--text-primary)] truncate">
                {file.name || file.originalName}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {file.mimeType} · {formatBytes(file.size)} · {formatRelativeDate(file.updatedAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {textContent !== null && (
              <button
                onClick={() => handleCopy(textContent)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[var(--status-success)]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            )}
            <a
              href={`/api/files/${file.id}?download=1`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] text-xs font-medium transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[var(--bg-main)] flex items-center justify-center min-h-[320px]">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/files/${file.id}`}
              alt={file.name || file.originalName}
              className="max-h-[70vh] max-w-full object-contain p-4"
            />
          ) : isPdf ? (
            <iframe
              src={`/api/files/${file.id}`}
              title={file.name}
              className="w-full h-[68vh] border-0"
            />
          ) : loadingText ? (
            <div className="py-16 flex flex-col items-center gap-2 text-xs text-[var(--text-muted)]">
              <AsterLoadingSpinner size={24} />
              <span>Loading preview...</span>
            </div>
          ) : textContent !== null ? (
            <pre className="w-full h-full p-5 text-xs leading-relaxed font-mono text-[var(--text-primary)] overflow-auto whitespace-pre-wrap break-words self-start">
              <code>{textContent}</code>
            </pre>
          ) : (
            <div className="p-10 text-center space-y-3">
              <FileText className="w-10 h-10 text-[var(--text-muted)] mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {file.name || file.originalName}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Inline preview isn&apos;t available for {file.mimeType}. Download the file to view it locally.
                </p>
              </div>
              <a
                href={`/api/files/${file.id}?download=1`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download ({formatBytes(file.size)})
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
