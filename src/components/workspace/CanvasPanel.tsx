"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Eye,
  Code2,
  RefreshCw,
  Monitor,
  Tablet,
  Smartphone,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Download,
  Save,
  History,
  ChevronDown,
  Loader2,
} from "lucide-react";
import { useWorkspace } from "./WorkspaceProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { MarkdownRenderer } from "./MarkdownRenderer";
import type { ArtifactDTO } from "@/types/aster";
import { cn, formatRelativeDate } from "@/lib/utils";

type ViewportMode = "desktop" | "tablet" | "mobile";

function buildSandboxedSrcDoc(kind: string, language: string, code: string): string {
  const k = kind.toLowerCase();
  const l = language.toLowerCase();

  if (k === "svg" || l === "svg") {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #071413; display: flex; align-items: center; justify-content: center; overflow: auto; }
  svg { max-width: 92%; max-height: 92%; }
</style>
</head>
<body>${code}</body>
</html>`;
  }

  if (k === "html" || l === "html" || l === "htm") {
    const trimmed = code.trim();
    if (/^<!doctype/i.test(trimmed) || /^<html/i.test(trimmed)) {
      return trimmed;
    }
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body { margin: 0; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #f5f5f7; background: #071413; }
</style>
</head>
<body>${code}</body>
</html>`;
  }

  if (l === "css") {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>${code}</style>
</head>
<body style="font-family: system-ui, sans-serif; padding: 24px;">
  <div class="preview-demo">
    <h1>CSS Preview</h1>
    <p>Styles applied to this sandboxed document.</p>
    <button>Sample Button</button>
  </div>
</body>
</html>`;
  }

  if (k === "react" || l === "jsx" || l === "tsx" || l === "react") {
    const safeCode = code.replace(/<\/script>/gi, "<\\/script>");
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body { margin: 0; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #071413; color: #f5f5f7; }
  .err { color: #f87171; font-family: monospace; white-space: pre-wrap; padding: 12px; border: 1px solid rgba(248,113,113,0.3); border-radius: 8px; background: rgba(248,113,113,0.08); }
</style>
<script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
<script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
</head>
<body>
<div id="root"></div>
<script>
  window.onerror = function(msg) {
    document.getElementById('root').innerHTML = '<div class="err">' + String(msg) + '</div>';
  };
  try {
    if (!window.React || !window.Babel) {
      document.getElementById('root').innerHTML = '<div class="err">React preview requires network access to load the sandboxed runtime. Switch to the Code tab to inspect or edit.</div>';
    } else {
      const raw = ${JSON.stringify(safeCode)};
      const cleaned = raw
        .replace(/^\\s*import\\s+.*?;?\\s*$/gm, '')
        .replace(/export\\s+default\\s+function\\s+([A-Za-z0-9_]+)/, 'function $1')
        .replace(/export\\s+default\\s+/, 'const __DefaultExport = ');
      const fnMatch = raw.match(/export\\s+default\\s+function\\s+([A-Za-z0-9_]+)/) || raw.match(/function\\s+([A-Z][A-Za-z0-9_]*)/);
      const compName = fnMatch ? fnMatch[1] : '__DefaultExport';
      const wrapped = cleaned + '\\n;const __Root = typeof ' + compName + ' !== "undefined" ? ' + compName + ' : (() => React.createElement("div", null, "Component rendered")); ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(__Root));';
      const compiled = Babel.transform(wrapped, { presets: ['react', 'typescript'], filename: 'component.tsx' }).code;
      new Function('React', 'ReactDOM', compiled)(window.React, window.ReactDOM);
    }
  } catch (e) {
    document.getElementById('root').innerHTML = '<div class="err">' + String(e) + '</div>';
  }
</script>
</body>
</html>`;
  }

  return "";
}

function getFileExtension(kind: string, language: string): string {
  const l = language.toLowerCase();
  if (l && l !== "text" && l !== "code") return l === "markdown" ? "md" : l;
  if (kind === "html") return "html";
  if (kind === "svg") return "svg";
  if (kind === "react") return "tsx";
  if (kind === "markdown") return "md";
  return "txt";
}

export function CanvasPanel() {
  const {
    activeArtifacts,
    setActiveArtifacts,
    selectedArtifactId,
    setSelectedArtifactId,
    canvasOpen,
    setCanvasOpen,
  } = useWorkspace();
  const { toast } = useToast();

  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [panelWidth, setPanelWidth] = useState(520);
  const [copied, setCopied] = useState(false);
  const [versionMenuOpen, setVersionMenuOpen] = useState(false);
  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(null);
  const [draftCode, setDraftCode] = useState("");
  const [saving, setSaving] = useState(false);

  const draggingRef = useRef(false);
  const versionRef = useRef<HTMLDivElement>(null);

  const artifact: ArtifactDTO | null = useMemo(() => {
    if (!activeArtifacts.length) return null;
    return (
      activeArtifacts.find((a) => a.id === selectedArtifactId) ||
      activeArtifacts[activeArtifacts.length - 1]
    );
  }, [activeArtifacts, selectedArtifactId]);

  const sortedVersionsDesc = useMemo(() => {
    if (!artifact?.versions?.length) return [];
    return [...artifact.versions].sort((a, b) => b.version - a.version);
  }, [artifact]);

  const currentVersionObj = useMemo(() => {
    if (!sortedVersionsDesc.length) return null;
    if (selectedVersionNum !== null) {
      const found = sortedVersionsDesc.find((v) => v.version === selectedVersionNum);
      if (found) return found;
    }
    return sortedVersionsDesc[0];
  }, [sortedVersionsDesc, selectedVersionNum]);

  useEffect(() => {
    if (artifact) {
      setSelectedVersionNum(artifact.currentVersion);
    }
  }, [artifact?.id, artifact?.currentVersion]);

  useEffect(() => {
    if (currentVersionObj) {
      setDraftCode(currentVersionObj.content);
    }
  }, [currentVersionObj]);

  const canPreview = useMemo(() => {
    if (!artifact) return false;
    const k = artifact.kind.toLowerCase();
    const l = artifact.language.toLowerCase();
    return (
      ["html", "svg", "react", "markdown", "document"].includes(k) ||
      ["html", "htm", "svg", "jsx", "tsx", "react", "css", "markdown", "md"].includes(l)
    );
  }, [artifact]);

  useEffect(() => {
    if (artifact && !canPreview) {
      setTab("code");
    } else if (artifact && canPreview) {
      setTab("preview");
    }
  }, [artifact?.id, canPreview]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (versionRef.current && !versionRef.current.contains(e.target as Node)) {
        setVersionMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  // Desktop split-pane resize drag
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const maxW = Math.floor(window.innerWidth * 0.72);
      const next = Math.max(360, Math.min(maxW, window.innerWidth - e.clientX));
      setPanelWidth(next);
    };
    const onMouseUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  if (!canvasOpen || !artifact) return null;

  const isMarkdown =
    artifact.kind === "markdown" ||
    artifact.kind === "document" ||
    artifact.language === "markdown" ||
    artifact.language === "md";

  const srcDoc = !isMarkdown
    ? buildSandboxedSrcDoc(artifact.kind, artifact.language, draftCode)
    : "";

  const isDirty = currentVersionObj ? draftCode !== currentVersionObj.content : false;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draftCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Failed to copy", "error");
    }
  };

  const handleDownload = () => {
    const ext = getFileExtension(artifact.kind, artifact.language);
    const safeTitle = (artifact.title || "artifact")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-|-$/g, "");
    const blob = new Blob([draftCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeTitle || "artifact"}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveVersion = async () => {
    if (!artifact || saving) return;
    setSaving(true);
    try {
      const isLocal = artifact.id.startsWith("local-");
      let res: Response;
      if (isLocal) {
        res = await fetch("/api/artifacts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: artifact.conversationId,
            title: artifact.title,
            kind: artifact.kind,
            language: artifact.language,
            content: draftCode,
            summary: "Saved from Canvas",
          }),
        });
      } else {
        res = await fetch(`/api/artifacts/${artifact.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: draftCode,
            summary: "Edited in Canvas",
          }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.artifact) {
        throw new Error(data.error || "Failed to save artifact");
      }

      const updated = data.artifact as ArtifactDTO;
      setActiveArtifacts((prev) =>
        prev.map((a) => (a.id === artifact.id ? updated : a))
      );
      setSelectedArtifactId(updated.id);
      setSelectedVersionNum(updated.currentVersion);
      toast(`Saved version v${updated.currentVersion}`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save version", "error");
    } finally {
      setSaving(false);
    }
  };

  const viewportWidth =
    viewport === "mobile" ? "390px" : viewport === "tablet" ? "768px" : "100%";

  return (
    <section
      style={
        isFullscreen
          ? undefined
          : ({ "--canvas-width": `${panelWidth}px` } as React.CSSProperties)
      }
      className={cn(
        "flex flex-col bg-[var(--bg-sidebar)] border-l border-[var(--border-subtle)] shrink-0 z-30",
        isFullscreen
          ? "fixed inset-0 z-50 w-full h-dvh border-l-0"
          : "fixed inset-0 md:static md:inset-auto w-full md:w-[var(--canvas-width)] h-full"
      )}
      aria-label="Interactive Canvas"
    >
      {/* Desktop resize handle */}
      {!isFullscreen && (
        <div
          onMouseDown={() => {
            draggingRef.current = true;
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
          }}
          className="hidden md:block absolute left-0 top-0 bottom-0 w-1.5 -ml-0.5 cursor-col-resize hover:bg-[var(--accent)]/40 transition-colors z-10"
          title="Drag to resize Canvas"
        />
      )}

      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
        {/* Left: Artifact selector / title */}
        <div className="flex items-center gap-2 min-w-0">
          {activeArtifacts.length > 1 ? (
            <select
              value={artifact.id}
              onChange={(e) => setSelectedArtifactId(e.target.value)}
              className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-primary)] max-w-[180px] truncate focus:outline-none focus:border-[var(--border-strong)]"
            >
              {activeArtifacts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-medium text-[var(--text-primary)] truncate max-w-[160px]">
              {artifact.title}
            </span>
          )}

          {/* Preview / Code Tabs */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-subtle)]">
            {canPreview && (
              <button
                type="button"
                onClick={() => setTab("preview")}
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors",
                  tab === "preview"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                )}
              >
                <Eye className="w-3 h-3" />
                <span>Preview</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab("code")}
              className={cn(
                "inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors",
                tab === "code"
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
            >
              <Code2 className="w-3 h-3" />
              <span>Code</span>
            </button>
          </div>
        </div>

        {/* Right: Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {tab === "preview" && canPreview && !isMarkdown && (
            <>
              <div className="hidden sm:inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] mr-1">
                <button
                  type="button"
                  onClick={() => setViewport("desktop")}
                  className={cn(
                    "p-1 rounded",
                    viewport === "desktop"
                      ? "bg-[var(--bg-elevated)] text-[var(--accent)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                  title="Desktop viewport (100%)"
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport("tablet")}
                  className={cn(
                    "p-1 rounded",
                    viewport === "tablet"
                      ? "bg-[var(--bg-elevated)] text-[var(--accent)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                  title="Tablet viewport (768px)"
                >
                  <Tablet className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport("mobile")}
                  className={cn(
                    "p-1 rounded",
                    viewport === "mobile"
                      ? "bg-[var(--bg-elevated)] text-[var(--accent)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                  title="Mobile viewport (390px)"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setRefreshKey((k) => k + 1)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                title="Refresh preview"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {/* Version History Dropdown */}
          <div className="relative" ref={versionRef}>
            <button
              type="button"
              onClick={() => setVersionMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)]"
              title="Version history"
            >
              <History className="w-3 h-3" />
              <span>v{currentVersionObj?.version ?? artifact.currentVersion}</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>

            {versionMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-56 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1 z-50 max-h-60 overflow-y-auto">
                {sortedVersionsDesc.map((ver) => (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => {
                      setSelectedVersionNum(ver.version);
                      setVersionMenuOpen(false);
                    }}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors",
                      ver.version === currentVersionObj?.version
                        ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="font-medium">Version {ver.version}</div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        {ver.summary || formatRelativeDate(ver.createdAt)}
                      </div>
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                      {formatRelativeDate(ver.createdAt)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            title="Copy code"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[var(--status-success)]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            title="Download file"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            className="hidden md:inline-flex p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setIsFullscreen(false);
              setCanvasOpen(false);
            }}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            title="Close Canvas"
            aria-label="Close Canvas"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Canvas Body */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--bg-main)]">
        {tab === "preview" && canPreview ? (
          isMarkdown ? (
            <div className="flex-1 overflow-y-auto p-6">
              <MarkdownRenderer content={draftCode} />
            </div>
          ) : (
            <div className="flex-1 overflow-auto flex justify-center bg-[#061110] p-2 sm:p-3">
              <iframe
                key={`${artifact.id}-${currentVersionObj?.version}-${refreshKey}`}
                title={artifact.title}
                sandbox="allow-scripts"
                srcDoc={srcDoc}
                style={{ width: viewportWidth }}
                className="h-full min-h-[300px] bg-white rounded-lg border border-[var(--border-subtle)] transition-[width] duration-200"
              />
            </div>
          )
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] text-xs">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                {artifact.language || artifact.kind} · {draftCode.split("\n").length} lines
              </span>
              <button
                type="button"
                onClick={handleSaveVersion}
                disabled={saving || (!isDirty && !artifact.id.startsWith("local-"))}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors",
                  isDirty || artifact.id.startsWith("local-")
                    ? "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)]"
                    : "bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-not-allowed"
                )}
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save new version</span>
              </button>
            </div>
            <textarea
              value={draftCode}
              onChange={(e) => setDraftCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Tab") {
                  e.preventDefault();
                  const target = e.currentTarget;
                  const start = target.selectionStart;
                  const end = target.selectionEnd;
                  const next = draftCode.slice(0, start) + "  " + draftCode.slice(end);
                  setDraftCode(next);
                  requestAnimationFrame(() => {
                    target.selectionStart = target.selectionEnd = start + 2;
                  });
                }
              }}
              spellCheck={false}
              className="flex-1 w-full p-4 bg-[var(--bg-main)] text-[13px] leading-relaxed font-mono text-[var(--text-primary)] resize-none focus:outline-none"
            />
          </div>
        )}
      </div>
    </section>
  );
}
