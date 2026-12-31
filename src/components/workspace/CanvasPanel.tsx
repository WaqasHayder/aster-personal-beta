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
type PreviewKind = "html" | "svg" | "react" | "css" | "markdown" | "none";

function detectPreviewKind(kind: string, language: string, code: string): PreviewKind {
  const k = kind.toLowerCase();
  const l = language.toLowerCase();

  if (k === "markdown" || k === "document" || l === "markdown" || l === "md") return "markdown";
  if (k === "svg" || l === "svg") return "svg";
  if (k === "html" || l === "html" || l === "htm") return "html";
  if (l === "css") return "css";
  if (k === "react" || l === "jsx" || l === "tsx" || l === "react") return "react";

  const trimmed = code.trim();
  if (!trimmed) return "none";
  if (/^<!doctype\s+html/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) return "html";
  if (/^<svg[\s>]/i.test(trimmed)) return "svg";
  if (
    /import\s+[\s\S]*?from\s+['"]react['"]/.test(trimmed) ||
    /export\s+default\s+(?:function|class|\()/.test(trimmed)
  ) {
    return "react";
  }
  return "none";
}

function buildSandboxedSrcDoc(previewKind: PreviewKind, code: string, isLight: boolean): string {
  const bg = isLight ? "#f8faf9" : "#071413";
  const fg = isLight ? "#10201c" : "#f1f5f4";
  const cardBg = isLight ? "#ffffff" : "#0d1f1d";
  const border = isLight ? "#d6e0dc" : "#1f3734";

  if (previewKind === "svg") {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 16px;
    width: 100%;
    height: 100%;
    background: ${bg};
    color: ${fg};
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: auto;
  }
  svg {
    display: block;
    max-width: 100%;
    max-height: 100%;
    width: auto;
    height: auto;
    min-width: 48px;
  }
</style>
</head>
<body>${code}</body>
</html>`;
  }

  if (previewKind === "html") {
    const trimmed = code.trim();
    if (/^<!doctype/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
      return trimmed;
    }
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    min-height: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: ${fg};
    background: ${bg};
  }
  body { padding: 20px; line-height: 1.5; }
</style>
</head>
<body>${code}</body>
</html>`;
  }

  if (previewKind === "css") {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  html, body { margin: 0; padding: 24px; background: ${bg}; color: ${fg}; font-family: system-ui, sans-serif; }
  .preview-demo { background: ${cardBg}; border: 1px solid ${border}; border-radius: 14px; padding: 24px; max-width: 560px; }
</style>
<style>${code}</style>
</head>
<body>
  <div class="preview-demo">
    <h1>CSS Preview</h1>
    <p>Styles applied to this sandboxed document.</p>
    <button type="button">Sample Button</button>
  </div>
</body>
</html>`;
  }

  if (previewKind === "react") {
    const safeCode = code.replace(/<\/script>/gi, "<\\/script>");
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    min-height: 100%;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: ${bg};
    color: ${fg};
  }
  body { padding: 16px; }
  .err {
    color: ${isLight ? "#b91c1c" : "#fca5a5"};
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    white-space: pre-wrap;
    word-break: break-word;
    padding: 12px 14px;
    border: 1px solid rgba(248, 113, 113, 0.35);
    border-radius: 10px;
    background: rgba(248, 113, 113, 0.08);
  }
</style>
<script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
<script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
</head>
<body>
<div id="root"></div>
<script>
  function showError(message) {
    var root = document.getElementById('root');
    if (!root) return;
    var box = document.createElement('div');
    box.className = 'err';
    box.textContent = String(message || 'Preview error');
    root.innerHTML = '';
    root.appendChild(box);
  }

  window.addEventListener('error', function (ev) {
    showError(ev.error && ev.error.message ? ev.error.message : ev.message);
  });
  window.addEventListener('unhandledrejection', function (ev) {
    showError(ev.reason && ev.reason.message ? ev.reason.message : ev.reason);
  });

  try {
    if (!window.React || !window.ReactDOM || !window.Babel) {
      showError('React preview requires network access to load the sandboxed runtime. Switch to the Code tab to inspect or edit.');
    } else {
      var raw = ${JSON.stringify(safeCode)};

      // Strip single-line and multi-line ESM imports so browser compilation succeeds
      var cleaned = raw
        .replace(/^\\s*import\\s+(?:type\\s+)?[\\s\\S]*?\\s+from\\s+['"][^'"]+['"];?\\s*$/gm, '')
        .replace(/^\\s*import\\s+['"][^'"]+['"];?\\s*$/gm, '')
        .replace(/^\\s*export\\s+\\{\\s*[^}]+\\s*\\};?\\s*$/gm, '');

      var compExpr = null;

      // Capture export default forms
      var expDefFn = cleaned.match(/export\\s+default\\s+function\\s+([A-Za-z0-9_]+)/);
      var expDefClass = cleaned.match(/export\\s+default\\s+class\\s+([A-Za-z0-9_]+)/);
      var expDefId = cleaned.match(/export\\s+default\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*;?/);

      if (expDefFn) {
        compExpr = expDefFn[1];
        cleaned = cleaned.replace(/export\\s+default\\s+function\\s+/, 'function ');
      } else if (expDefClass) {
        compExpr = expDefClass[1];
        cleaned = cleaned.replace(/export\\s+default\\s+class\\s+/, 'class ');
      } else if (expDefId && !['function', 'class', 'async', 'const', 'let', 'var'].includes(expDefId[1])) {
        compExpr = expDefId[1];
        cleaned = cleaned.replace(/export\\s+default\\s+[A-Za-z_][A-Za-z0-9_]*\\s*;?/, '');
      } else if (/export\\s+default\\s+/.test(cleaned)) {
        compExpr = '__AsterDefaultExport';
        cleaned = cleaned.replace(/export\\s+default\\s+/, 'const __AsterDefaultExport = ');
      }

      // Remove remaining named exports
      cleaned = cleaned.replace(/^\\s*export\\s+(?=(?:async\\s+)?function|const|let|var|class|interface|type)/gm, '');

      if (!compExpr) {
        var namedFn = cleaned.match(/(?:function|class)\\s+([A-Z][A-Za-z0-9_]*)/);
        var namedConst = cleaned.match(/const\\s+([A-Z][A-Za-z0-9_]*)\\s*=/);
        compExpr = namedFn ? namedFn[1] : (namedConst ? namedConst[1] : null);
      }

      var prelude = [
        'const {',
        '  useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef,',
        '  useReducer, useContext, createContext, forwardRef, memo, Fragment,',
        '  Children, cloneElement, isValidElement, useId, useTransition, useDeferredValue',
        '} = React;',
        'class __AsterErrorBoundary extends React.Component {',
        '  constructor(props) { super(props); this.state = { error: null }; }',
        '  static getDerivedStateFromError(error) { return { error }; }',
        '  render() {',
        '    if (this.state.error) {',
        '      return React.createElement("div", { className: "err" }, String(this.state.error.message || this.state.error));',
        '    }',
        '    return this.props.children;',
        '  }',
        '}'
      ].join('\\n');

      var mount = compExpr
        ? '\\n;const __AsterTarget = typeof ' + compExpr + ' === "function" ? ' + compExpr + ' : null;' +
          'if (!__AsterTarget) { showError("Could not find a React component to render."); }' +
          'else { ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(__AsterErrorBoundary, null, React.createElement(__AsterTarget))); }'
        : '\\n;showError("No React component export found. Export a component (e.g. export default function App() { ... }).");';

      var compiled = Babel.transform(prelude + '\\n' + cleaned + mount, {
        presets: [
          ['react', { runtime: 'classic' }],
          'typescript'
        ],
        filename: 'component.tsx'
      }).code;

      new Function('React', 'ReactDOM', 'showError', compiled)(window.React, window.ReactDOM, showError);
    }
  } catch (e) {
    showError(e && e.message ? e.message : e);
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
  const [iframeLoading, setIframeLoading] = useState(false);
  const [isLightTheme, setIsLightTheme] = useState(false);

  const draggingRef = useRef(false);
  const versionRef = useRef<HTMLDivElement>(null);

  // Sync preview theme with Aster's active data-theme attribute
  useEffect(() => {
    const syncTheme = () => {
      setIsLightTheme(document.documentElement.getAttribute("data-theme") === "light");
    };
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);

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

  const previewKind = useMemo<PreviewKind>(() => {
    if (!artifact) return "none";
    return detectPreviewKind(artifact.kind, artifact.language, draftCode || currentVersionObj?.content || "");
  }, [artifact, draftCode, currentVersionObj?.content]);

  const canPreview = previewKind !== "none";

  useEffect(() => {
    if (artifact && !canPreview) {
      setTab("code");
    } else if (artifact && canPreview) {
      setTab("preview");
    }
  }, [artifact?.id, canPreview]);

  useEffect(() => {
    if (tab === "preview" && canPreview && previewKind !== "markdown") {
      setIframeLoading(true);
    } else {
      setIframeLoading(false);
    }
  }, [tab, canPreview, previewKind, refreshKey, artifact?.id, currentVersionObj?.version]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (versionRef.current && !versionRef.current.contains(e.target as Node)) {
        setVersionMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isFullscreen]);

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

  const isMarkdown = previewKind === "markdown";

  const srcDoc = useMemo(() => {
    if (!canPreview || isMarkdown) return "";
    return buildSandboxedSrcDoc(previewKind, draftCode, isLightTheme);
  }, [canPreview, isMarkdown, previewKind, draftCode, isLightTheme]);

  if (!canvasOpen || !artifact) return null;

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
          : "fixed inset-0 md:relative md:inset-auto w-full md:w-[var(--canvas-width)] h-dvh md:h-full"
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
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
        {/* Left: Artifact selector / title */}
        <div className="flex items-center gap-2 min-w-0">
          {activeArtifacts.length > 1 ? (
            <select
              value={artifact.id}
              onChange={(e) => setSelectedArtifactId(e.target.value)}
              className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-primary)] max-w-[160px] truncate focus:outline-none focus:border-[var(--border-strong)]"
            >
              {activeArtifacts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-medium text-[var(--text-primary)] truncate max-w-[150px]">
              {artifact.title}
            </span>
          )}

          {/* Preview / Code Tabs */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] shrink-0">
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
        <div className="flex items-center gap-1 shrink-0 ml-auto">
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
            <div className="flex-1 min-h-0 overflow-y-auto p-6">
              <MarkdownRenderer content={draftCode} />
            </div>
          ) : (
            <div className="relative flex-1 min-h-0 overflow-auto flex justify-center bg-[var(--bg-main)] p-2 sm:p-3">
              {iframeLoading && (
                <div className="pointer-events-none absolute top-4 right-4 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                  <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)]" />
                  <span>Loading preview...</span>
                </div>
              )}
              <iframe
                key={`${artifact.id}-${currentVersionObj?.version}-${refreshKey}-${isLightTheme ? "l" : "d"}`}
                title={artifact.title}
                sandbox="allow-scripts"
                srcDoc={srcDoc}
                onLoad={() => setIframeLoading(false)}
                style={{ width: viewportWidth }}
                className="w-full h-full min-h-[360px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-main)] transition-[width] duration-200"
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
