"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Paperclip,
  ArrowUp,
  Square,
  ChevronDown,
  Sparkles,
  Brain,
  Globe,
  Mic,
  MicOff,
  X,
  FileText,
  Image as ImageIcon,
  Loader2,
  AlertTriangle,
  Check,
  Eye,
  Wrench,
} from "lucide-react";
import { useWorkspace } from "./WorkspaceProvider";
import { useToast } from "@/components/providers/ToastProvider";
import type { AttachmentItem, StoredFileDTO } from "@/types/aster";
import { cn, formatBytes } from "@/lib/utils";

interface PendingAttachment {
  tempId: string;
  file?: AttachmentItem;
  name: string;
  mimeType: string;
  size: number;
  uploading: boolean;
  previewUrl?: string;
}

export interface ComposerSubmitPayload {
  content: string;
  attachments: AttachmentItem[];
  modelId: string;
  reasoning: boolean;
  webResearch: boolean;
}

interface MessageComposerProps {
  conversationId?: string | null;
  isStreaming?: boolean;
  disabled?: boolean;
  externalPrompt?: string | null;
  onExternalPromptConsumed?: () => void;
  onSubmit: (payload: ComposerSubmitPayload) => void;
  onStop?: () => void;
  placeholder?: string;
  className?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const MAX_AI_IMAGE_BYTES = 450 * 1024;
const TARGET_AI_IMAGE_BYTES = 650 * 1024;
const MAX_AI_IMAGE_DIM = 1280;

async function optimizeImageForAI(file: File): Promise<File> {
  const mime = (file.type || "").toLowerCase();
  if (
    file.size <= MAX_AI_IMAGE_BYTES ||
    !["image/png", "image/jpeg", "image/webp"].includes(mime)
  ) {
    return file;
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = objectUrl!;
    });

    const attempts: Array<{ maxDim: number; quality: number }> = [
      { maxDim: MAX_AI_IMAGE_DIM, quality: 0.85 },
      { maxDim: 1024, quality: 0.72 },
      { maxDim: 800, quality: 0.65 },
    ];

    let bestBlob: Blob | null = null;
    for (const { maxDim, quality } of attempts) {
      const longest = Math.max(img.naturalWidth, img.naturalHeight);
      const scale = longest > maxDim ? maxDim / longest : 1;
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      // White background prevents transparent PNG regions turning black in JPEG
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality)
      );
      if (!blob) continue;
      bestBlob = blob;
      if (blob.size <= TARGET_AI_IMAGE_BYTES) break;
    }

    if (!bestBlob || bestBlob.size >= file.size) {
      return file;
    }

    const stem = file.name.replace(/\.[^.]+$/, "") || "image";
    return new File([bestBlob], `${stem}.jpg`, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function MessageComposer({
  conversationId,
  isStreaming = false,
  disabled = false,
  externalPrompt,
  onExternalPromptConsumed,
  onSubmit,
  onStop,
  placeholder = "Ask Aster anything...",
  className,
}: MessageComposerProps) {
  const {
    user,
    models,
    capabilities,
    hasConfiguredModels,
    selectedModelId,
    setSelectedModelId,
  } = useWorkspace();
  const { toast } = useToast();

  const draftKey = `aster_draft_${conversationId || "new"}`;

  const [value, setValue] = useState("");
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [reasoningEnabled, setReasoningEnabled] = useState(false);
  const [researchEnabled, setResearchEnabled] = useState(false);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  // Check Web Speech API support
  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  // Load draft from sessionStorage when conversation changes
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(draftKey);
      setValue(saved || "");
    } catch {
      setValue("");
    }
  }, [draftKey]);

  // Persist draft in sessionStorage
  useEffect(() => {
    try {
      if (value) {
        sessionStorage.setItem(draftKey, value);
      } else {
        sessionStorage.removeItem(draftKey);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [draftKey, value]);

  // Apply external prompt (e.g. from quick action buttons)
  useEffect(() => {
    if (externalPrompt) {
      setValue(externalPrompt);
      onExternalPromptConsumed?.();
      setTimeout(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(externalPrompt.length, externalPrompt.length);
        }
      }, 20);
    }
  }, [externalPrompt, onExternalPromptConsumed]);

  // Auto-grow textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  // Close model dropdown on outside click
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setModelDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  // Reset research if capability is unavailable
  useEffect(() => {
    if (!capabilities.webResearch && researchEnabled) {
      setResearchEnabled(false);
    }
  }, [capabilities.webResearch, researchEnabled]);

  const uploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      for (const rawFile of files) {
        const tempId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const isImg = rawFile.type.startsWith("image/");
        const previewUrl = isImg ? URL.createObjectURL(rawFile) : undefined;

        setAttachments((prev) => [
          ...prev,
          {
            tempId,
            name: rawFile.name,
            mimeType: rawFile.type || "application/octet-stream",
            size: rawFile.size,
            uploading: true,
            previewUrl,
          },
        ]);

        try {
          const uploadFile = isImg ? await optimizeImageForAI(rawFile) : rawFile;
          let stored: StoredFileDTO | null = null;

          // For files > 3.5 MB (Vercel serverless body limit is 4.5 MB), attempt signed direct upload first
          if (uploadFile.size > 3.5 * 1024 * 1024) {
            const preRes = await fetch("/api/files/presign", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                fileName: uploadFile.name,
                mimeType: uploadFile.type || "application/octet-stream",
                size: uploadFile.size,
              }),
            });
            const preData = await preRes.json().catch(() => ({}));
            if (preRes.ok && preData.uploadUrl && preData.storagePath) {
              const putRes = await fetch(preData.uploadUrl, {
                method: "PUT",
                headers: {
                  "Content-Type": uploadFile.type || "application/octet-stream",
                },
                body: uploadFile,
              });
              if (!putRes.ok) {
                throw new Error("Direct upload to private storage failed");
              }
              const compRes = await fetch("/api/files/complete", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  storagePath: preData.storagePath,
                  originalName: uploadFile.name,
                  mimeType: uploadFile.type || "application/octet-stream",
                }),
              });
              const compData = await compRes.json().catch(() => ({}));
              if (!compRes.ok || !compData.file) {
                throw new Error(compData.error || "Could not finalize upload");
              }
              stored = compData.file as StoredFileDTO;
            }
          }

          if (!stored) {
            const formData = new FormData();
            formData.append("file", uploadFile);
            const res = await fetch("/api/files", {
              method: "POST",
              body: formData,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.file) {
              throw new Error(data.error || "Upload failed");
            }
            stored = data.file as StoredFileDTO;
          }

          const item: AttachmentItem = {
            fileId: stored.id,
            name: stored.originalName || stored.name,
            mimeType: stored.mimeType,
            size: stored.size,
            url: stored.url,
            kind: stored.kind,
          };
          setAttachments((prev) =>
            prev.map((a) =>
              a.tempId === tempId ? { ...a, uploading: false, file: item } : a
            )
          );
        } catch (err) {
          setAttachments((prev) => prev.filter((a) => a.tempId !== tempId));
          toast(
            err instanceof Error ? err.message : `Failed to upload ${rawFile.name}`,
            "error"
          );
        }
      }
    },
    [toast]
  );

  const removeAttachment = (tempId: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.tempId === tempId);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.tempId !== tempId);
    });
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      uploadFiles(files);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      uploadFiles(e.dataTransfer.files);
    }
  };

  const toggleVoiceInput = () => {
    if (!speechSupported) {
      toast("Voice input is not supported in this browser", "info");
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const recognition = new SpeechRec();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript || "";
      }
      if (transcript.trim()) {
        setValue((prev) => (prev ? `${prev.trimEnd()} ${transcript.trim()}` : transcript.trim()));
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const hasUploading = attachments.some((a) => a.uploading);
  const readyAttachments = attachments
    .map((a) => a.file)
    .filter((f): f is AttachmentItem => Boolean(f));
  const canSend =
    !disabled &&
    !isStreaming &&
    !hasUploading &&
    (value.trim().length > 0 || readyAttachments.length > 0);

  const handleSend = () => {
    if (!canSend) return;
    const text = value.trim();
    onSubmit({
      content: text,
      attachments: readyAttachments,
      modelId: selectedModelId,
      reasoning: reasoningEnabled,
      webResearch: researchEnabled,
    });
    setValue("");
    setAttachments([]);
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (isStreaming) return;
      handleSend();
    }
  };

  const selectedModel =
    selectedModelId === "auto"
      ? null
      : models.find((m) => m.id === selectedModelId) || null;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
      className={cn(
        "relative w-full rounded-2xl bg-[var(--bg-surface)] border transition-colors shadow-[var(--shadow-subtle)]",
        isDragging
          ? "border-[var(--accent)] ring-2 ring-[var(--accent-muted)]"
          : "border-[var(--border-default)] focus-within:border-[var(--border-strong)]",
        className
      )}
    >
      {/* Drag overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-20 rounded-2xl bg-[var(--bg-surface)]/95 flex flex-col items-center justify-center gap-1.5 pointer-events-none border-2 border-dashed border-[var(--accent)]">
          <Paperclip className="w-5 h-5 text-[var(--accent)]" />
          <span className="text-sm font-medium text-[var(--text-primary)]">
            Drop files to attach
          </span>
        </div>
      )}

      {/* Attachment chips */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3.5 pt-3">
          {attachments.map((att) => {
            const isImage = att.mimeType.startsWith("image/");
            return (
              <div
                key={att.tempId}
                className="flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] max-w-[230px]"
              >
                {att.uploading ? (
                  <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin shrink-0" />
                ) : isImage && (att.previewUrl || att.file?.url) ? (
                  <img
                    src={att.previewUrl || att.file?.url}
                    alt={att.name}
                    className="w-7 h-7 rounded-md object-cover shrink-0"
                  />
                ) : isImage ? (
                  <ImageIcon className="w-4 h-4 text-[var(--accent)] shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-[var(--accent)] shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-[var(--text-primary)] truncate">
                    {att.name}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {att.uploading ? "Uploading..." : formatBytes(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeAttachment(att.tempId)}
                  className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  aria-label={`Remove ${att.name}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Textarea */}
      <div className="px-4 pt-3.5 pb-2">
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder={placeholder}
          disabled={disabled}
          className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none max-h-[220px]"
        />
      </div>

      {/* Bottom Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 pb-3 pt-1">
        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
          {/* Paperclip upload */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) uploadFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            title="Attach files (or drag & paste)"
            aria-label="Attach files"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          {/* Model Selector Dropdown (opens ABOVE composer) */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setModelDropdownOpen((o) => !o)}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border",
                !hasConfiguredModels
                  ? "border-[var(--status-warning)]/40 text-[var(--status-warning)] bg-[var(--status-warning)]/5"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              )}
              aria-expanded={modelDropdownOpen}
            >
              {!hasConfiguredModels ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              )}
              <span className="truncate max-w-[120px] sm:max-w-[170px]">
                {!hasConfiguredModels
                  ? "No models"
                  : selectedModel
                  ? selectedModel.displayName
                  : "Auto"}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
            </button>

            {modelDropdownOpen && (
              <div className="absolute left-0 bottom-full mb-2 w-72 sm:w-80 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1.5 z-50 max-h-80 overflow-y-auto">
                {!hasConfiguredModels ? (
                  <div className="p-3.5 text-xs space-y-2">
                    <div className="flex items-center gap-2 font-medium text-[var(--status-warning)]">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>No AI models configured</span>
                    </div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {user?.role === "ADMIN"
                        ? "Add and verify an AI provider (OpenAI, Anthropic, Gemini, DeepSeek, or Ollama) to enable chat."
                        : "Ask your workspace administrator to configure and verify an AI provider in Management."}
                    </p>
                    {user?.role === "ADMIN" && (
                      <Link
                        href="/admin"
                        onClick={() => setModelDropdownOpen(false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-medium hover:bg-[var(--accent-hover)] transition-colors"
                      >
                        Open Management
                      </Link>
                    )}
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedModelId("auto");
                        setModelDropdownOpen(false);
                      }}
                      className={cn(
                        "w-full flex items-start gap-2.5 px-3 py-2 text-left transition-colors",
                        selectedModelId === "auto"
                          ? "bg-[var(--bg-active)]"
                          : "hover:bg-[var(--bg-hover)]"
                      )}
                    >
                      <Sparkles className="w-4 h-4 text-[var(--accent)] mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text-primary)]">
                            Auto
                          </span>
                          {selectedModelId === "auto" && (
                            <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          Automatically routes to the best verified model for your task
                        </p>
                      </div>
                    </button>

                    <div className="my-1 border-t border-[var(--border-subtle)]" />

                    {models.map((m) => {
                      const active = selectedModelId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedModelId(m.id);
                            setModelDropdownOpen(false);
                          }}
                          className={cn(
                            "w-full flex items-start gap-2.5 px-3 py-2 text-left transition-colors",
                            active ? "bg-[var(--bg-active)]" : "hover:bg-[var(--bg-hover)]"
                          )}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                                {m.displayName}
                              </span>
                              {active && (
                                <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                                {m.providerName}
                              </span>
                              {m.supportsReasoning && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-muted)] text-[var(--accent)]">
                                  <Brain className="w-2.5 h-2.5" /> Reasoning
                                </span>
                              )}
                              {m.supportsVision && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                                  <Eye className="w-2.5 h-2.5" /> Vision
                                </span>
                              )}
                              {m.supportsTools && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                                  <Wrench className="w-2.5 h-2.5" /> Tools
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Reasoning toggle */}
          <button
            type="button"
            onClick={() => setReasoningEnabled((v) => !v)}
            aria-pressed={reasoningEnabled}
            className={cn(
              "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border",
              reasoningEnabled
                ? "bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--border-strong)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border-transparent"
            )}
            title="Enable deeper step-by-step reasoning"
          >
            <Brain className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reasoning</span>
          </button>

          {/* Web Research toggle */}
          <button
            type="button"
            disabled={!capabilities.webResearch}
            onClick={() => capabilities.webResearch && setResearchEnabled((v) => !v)}
            aria-pressed={researchEnabled}
            className={cn(
              "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border",
              !capabilities.webResearch
                ? "opacity-45 cursor-not-allowed text-[var(--text-muted)] border-transparent"
                : researchEnabled
                ? "bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--border-strong)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border-transparent"
            )}
            title={
              capabilities.webResearch
                ? "Search the live web for grounded sources"
                : "Web research is unavailable — configure TAVILY_API_KEY or BRAVE_SEARCH_API_KEY on the server"
            }
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Research</span>
          </button>
        </div>

        {/* Right: Voice + Send/Stop */}
        <div className="flex items-center gap-1.5 shrink-0">
          {speechSupported && (
            <button
              type="button"
              onClick={toggleVoiceInput}
              className={cn(
                "p-2 rounded-full transition-colors",
                isListening
                  ? "bg-[var(--accent-muted)] text-[var(--accent)] animate-pulse"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              )}
              title={isListening ? "Stop voice input" : "Voice input"}
              aria-label={isListening ? "Stop voice input" : "Voice input"}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              className="w-9 h-9 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] flex items-center justify-center transition-colors shadow-sm"
              title="Stop generation"
              aria-label="Stop generation"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend}
              className={cn(
                "w-9 h-9 rounded-full flex items-center justify-center transition-all",
                canSend
                  ? "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] shadow-sm"
                  : "bg-[var(--bg-elevated)] text-[var(--text-muted)] cursor-not-allowed"
              )}
              title="Send message (Enter)"
              aria-label="Send message"
            >
              <ArrowUp className="w-4 h-4 stroke-[2.25]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
