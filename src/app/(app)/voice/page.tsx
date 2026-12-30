"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Mic,
  Square,
  Upload,
  Sparkles,
  Download,
  Trash2,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  Volume2,
  Sliders,
  Users,
  BookOpen,
  Library as LibraryIcon,
  Wand2,
  FileAudio,
  Lock,
  Settings2,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace/WorkspaceProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import type { StoredFileDTO } from "@/types/aster";
import { cn, formatRelativeDate } from "@/lib/utils";

type VoiceTab = "clone" | "design" | "mix" | "dialogue" | "narrate" | "library";

interface VoiceStatusResponse {
  configured: boolean;
  enabled: boolean;
  adminOnly: boolean;
  canGenerate: boolean;
  status: string;
  lastCheckedAt: string | null;
  lastError: string | null;
  lastLatencyMs: number | null;
  supportedSections: {
    clone: boolean;
    transcribe: boolean;
    design: boolean;
    mix: boolean;
    dialogue: boolean;
    narrate: boolean;
    library: boolean;
  };
  models: Array<{ id: "qwen" | "zonos3-mini"; label: string; description: string }>;
}

const TABS: Array<{
  id: VoiceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}> = [
  { id: "clone", label: "Clone", icon: Mic },
  { id: "design", label: "Design", icon: Wand2 },
  { id: "mix", label: "Mix", icon: Sliders, badge: "Soon" },
  { id: "dialogue", label: "Dialogue", icon: Users, badge: "Soon" },
  { id: "narrate", label: "Narrate", icon: BookOpen, badge: "Soon" },
  { id: "library", label: "Library", icon: LibraryIcon },
];

const DEFAULT_DESIGN_SAMPLE =
  "Welcome to Aster Voice Studio. This audio clip is generated with artificial intelligence for clear, expressive narration.";

export default function VoiceStudioPage() {
  const { user } = useWorkspace();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<VoiceTab>("clone");
  const [statusLoading, setStatusLoading] = useState(true);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatusResponse | null>(null);

  // Clone state
  const [model, setModel] = useState<"qwen" | "zonos3-mini">("qwen");
  const [refFile, setRefFile] = useState<File | null>(null);
  const [refPreviewUrl, setRefPreviewUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [refText, setRefText] = useState("");
  const [scriptText, setScriptText] = useState("");
  const [seed, setSeed] = useState<number>(-1);
  const [temperature, setTemperature] = useState<number>(0.9);
  const [xvecOnly, setXvecOnly] = useState(false);
  const [cloneConsent, setCloneConsent] = useState(false);
  const [cloneSave, setCloneSave] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [cloneProgress, setCloneProgress] = useState("");
  const [cloneOutputUrl, setCloneOutputUrl] = useState<string | null>(null);
  const [cloneOutputSaved, setCloneOutputSaved] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);
  const [cloneResultStatus, setCloneResultStatus] = useState<string | null>(null);

  // Design state
  const [description, setDescription] = useState("");
  const [designSample, setDesignSample] = useState(DEFAULT_DESIGN_SAMPLE);
  const [designSeed, setDesignSeed] = useState<number>(-1);
  const [designTemp, setDesignTemp] = useState<number>(0.9);
  const [designConsent, setDesignConsent] = useState(false);
  const [designSave, setDesignSave] = useState(false);
  const [designing, setDesigning] = useState(false);
  const [designElapsed, setDesignElapsed] = useState(0);
  const [designOutputUrl, setDesignOutputUrl] = useState<string | null>(null);
  const [designOutputSaved, setDesignOutputSaved] = useState(false);
  const [designError, setDesignError] = useState<string | null>(null);
  const [designResultStatus, setDesignResultStatus] = useState<string | null>(null);

  // Private Library state
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryItems, setLibraryItems] = useState<StoredFileDTO[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch("/api/voice/status", { cache: "no-store" });
      if (res.ok) {
        setVoiceStatus((await res.json()) as VoiceStatusResponse);
      }
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const loadLibrary = useCallback(async () => {
    setLibraryLoading(true);
    try {
      const res = await fetch("/api/files?kind=voice_audio", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.files)) {
        setLibraryItems(data.files as StoredFileDTO[]);
      }
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (activeTab === "library") loadLibrary();
  }, [activeTab, loadLibrary]);

  useEffect(() => {
    return () => {
      if (refPreviewUrl) URL.revokeObjectURL(refPreviewUrl);
      if (cloneOutputUrl && cloneOutputUrl.startsWith("blob:")) URL.revokeObjectURL(cloneOutputUrl);
      if (designOutputUrl && designOutputUrl.startsWith("blob:")) URL.revokeObjectURL(designOutputUrl);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [refPreviewUrl, cloneOutputUrl, designOutputUrl]);

  const setSelectedReference = (file: File) => {
    if (file.size > 15 * 1024 * 1024) {
      toast("Reference audio must be 15 MB or smaller.", "error");
      return;
    }
    if (refPreviewUrl) URL.revokeObjectURL(refPreviewUrl);
    setRefFile(file);
    setRefPreviewUrl(URL.createObjectURL(file));
    setRefText("");
  };

  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        toast("Microphone recording is not supported in this browser.", "error");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      setRecordSeconds(0);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const ext = blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "webm";
        const recorded = new File([blob], `recorded-reference.${ext}`, { type: blob.type });
        setSelectedReference(recorded);
        setRecording(false);
        toast("Reference recording captured. Aim for 10–20 seconds of clean speech.", "success");
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 24) {
            recorder.stop();
            return 25;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      toast("Could not access microphone. Check browser permissions or HTTPS.", "error");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleTranscribe = async () => {
    if (!refFile) {
      toast("Upload or record a reference clip first.", "error");
      return;
    }
    if (!cloneConsent) {
      toast("Confirm you own this voice or have explicit permission first.", "error");
      return;
    }
    setTranscribing(true);
    try {
      const fd = new FormData();
      fd.append("audio", refFile);
      fd.append("consentConfirmed", "true");
      const res = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Transcription failed.");
      setRefText(data.transcript || "");
      toast(data.transcript ? "Whisper transcript ready." : "No speech detected in clip.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Transcription failed", "error");
    } finally {
      setTranscribing(false);
    }
  };

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refFile) {
      toast("Please upload or record a 10–20s reference audio clip.", "error");
      return;
    }
    if (!cloneConsent) {
      toast("Please confirm voice ownership or explicit consent.", "error");
      return;
    }
    if (scriptText.trim().length < 2) {
      toast("Please enter the script you want the voice to speak.", "error");
      return;
    }

    setCloning(true);
    setCloneError(null);
    setCloneResultStatus(null);
    setCloneProgress("Uploading reference audio and preparing session...");
    if (cloneOutputUrl && cloneOutputUrl.startsWith("blob:")) {
      URL.revokeObjectURL(cloneOutputUrl);
    }
    setCloneOutputUrl(null);
    setCloneOutputSaved(false);

    try {
      const fd = new FormData();
      fd.append("audio", refFile);
      fd.append("model", model);
      fd.append("text", scriptText.trim());
      fd.append("refText", refText.trim());
      fd.append("seed", String(seed));
      fd.append("temperature", String(temperature));
      fd.append("xvecOnly", String(xvecOnly));
      fd.append("consentConfirmed", "true");
      fd.append("saveToLibrary", String(cloneSave));

      const timer = setTimeout(() => {
        setCloneProgress("Synthesising AI speech on Voice Engine (this can take 20–90s)...");
      }, 2500);

      const res = await fetch("/api/voice/clone", { method: "POST", body: fd });
      clearTimeout(timer);

      if (cloneSave) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Voice cloning failed (HTTP ${res.status}).`);
        if (data.refText && !refText) setRefText(data.refText);
        setCloneOutputUrl(data.file?.url || null);
        setCloneOutputSaved(true);
        setCloneResultStatus(data.status || null);
        toast("AI voice saved privately to your Library.", "success");
      } else {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Voice cloning failed (HTTP ${res.status}).`);
        }
        const statusHdr = res.headers.get("X-Aster-Voice-Status");
        if (statusHdr) {
          try {
            setCloneResultStatus(decodeURIComponent(statusHdr));
          } catch {
            setCloneResultStatus(statusHdr);
          }
        }
        const blob = await res.blob();
        if (blob.size === 0) throw new Error("Voice Engine returned an empty audio file.");
        setCloneOutputUrl(URL.createObjectURL(blob));
        setCloneOutputSaved(false);
        toast("AI voice generated (temporary, not stored on server).", "success");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Voice cloning failed";
      setCloneError(msg);
      toast(msg, "error");
    } finally {
      setCloning(false);
      setCloneProgress("");
    }
  };

  const handleDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    setDesignError(null);
    setDesignResultStatus(null);

    if (!canGenerate) {
      const msg = voiceStatus?.adminOnly && !isAdmin
        ? "Voice generation is currently restricted to Administrator accounts."
        : "Voice Engine is not ready. Check engine status above.";
      setDesignError(msg);
      toast(msg, "error");
      return;
    }
    if (!designConsent) {
      const msg = "Please confirm AI-generated labeling & responsible use.";
      setDesignError(msg);
      toast(msg, "error");
      return;
    }
    if (description.trim().length < 5) {
      const msg = "Describe the synthetic voice you want to create (at least 5 characters).";
      setDesignError(msg);
      toast(msg, "error");
      return;
    }

    setDesigning(true);
    setDesignElapsed(0);
    if (designOutputUrl && designOutputUrl.startsWith("blob:")) {
      URL.revokeObjectURL(designOutputUrl);
    }
    setDesignOutputUrl(null);
    setDesignOutputSaved(false);

    const elapsedTimer = setInterval(() => {
      setDesignElapsed((s) => s + 1);
    }, 1000);

    try {
      const res = await fetch("/api/voice/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: description.trim(),
          sampleText: designSample.trim(),
          seed: designSeed,
          temperature: designTemp,
          consentConfirmed: true,
          saveToLibrary: designSave,
        }),
      });

      if (designSave) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Voice design failed (HTTP ${res.status}).`);
        setDesignOutputUrl(data.file?.url || null);
        setDesignOutputSaved(true);
        setDesignResultStatus(data.status || null);
        toast("Designed voice saved privately to your Library.", "success");
      } else {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Voice design failed (HTTP ${res.status}).`);
        }
        const statusHdr = res.headers.get("X-Aster-Voice-Status");
        if (statusHdr) {
          try {
            setDesignResultStatus(decodeURIComponent(statusHdr));
          } catch {
            setDesignResultStatus(statusHdr);
          }
        }
        const blob = await res.blob();
        if (blob.size === 0) throw new Error("Voice Engine returned an empty audio file.");
        setDesignOutputUrl(URL.createObjectURL(blob));
        setDesignOutputSaved(false);
        toast("Synthetic voice generated (temporary, not stored).", "success");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Voice design failed";
      setDesignError(msg);
      toast(msg, "error");
    } finally {
      clearInterval(elapsedTimer);
      setDesigning(false);
      setDesignElapsed(0);
    }
  };

  const handleDeleteLibraryItem = async (id: string) => {
    try {
      const res = await fetch(`/api/files/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete audio file.");
      setLibraryItems((prev) => prev.filter((item) => item.id !== id));
      toast("Removed from your private Library.", "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Delete failed", "error");
    }
  };

  const canGenerate = Boolean(voiceStatus?.canGenerate);
  const isAdmin = user?.role === "ADMIN";

  const statusPillClass = !voiceStatus?.configured
    ? "bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-default)]"
    : voiceStatus.status === "online"
      ? "bg-emerald-500/12 text-emerald-400 border-emerald-500/30"
      : voiceStatus.status === "expired" || voiceStatus.status === "offline"
        ? "bg-red-500/12 text-[var(--status-error)] border-red-500/30"
        : "bg-amber-500/12 text-amber-400 border-amber-500/30";

  return (
    <div
      tabIndex={0}
      className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden focus:outline-none"
      data-scroll-container="voice"
    >
      <div className="w-full px-4 py-6 sm:px-6 md:px-10 md:py-10 max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl md:text-[28px] font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                Voice Studio
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium tracking-wide uppercase bg-[var(--accent)]/12 text-[var(--accent)] border border-[var(--accent)]/25">
                <Sparkles className="w-2.5 h-2.5" />
                AI-generated
              </span>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Clone your own voice or design expressive synthetic voices inside Aster.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusLoading ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
                <AsterLoadingSpinner size={12} />
                Checking engine...
              </span>
            ) : (
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border capitalize",
                  statusPillClass
                )}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                Engine: {voiceStatus?.configured ? voiceStatus.status : "Not configured"}
              </span>
            )}

            {isAdmin && (
              <Link
                href="/admin?tab=voice"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" />
                Engine settings
              </Link>
            )}
          </div>
        </div>

        {/* Runtime Notices */}
        {!statusLoading && voiceStatus && !voiceStatus.configured && (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">Voice Engine is not connected yet</p>
              <p>
                {isAdmin
                  ? "Open Management → Voice Engine to set and test the active HTTPS endpoint without redeploying."
                  : "An administrator needs to connect the Voice Engine backend before synthesis is available."}
              </p>
            </div>
          </div>
        )}

        {!statusLoading && voiceStatus?.configured && (voiceStatus.status === "offline" || voiceStatus.status === "expired") && (
          <div className="rounded-2xl bg-red-500/10 border border-red-500/25 p-4 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-[var(--status-error)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--status-error)]">
                Voice Engine is currently {voiceStatus.status}
              </p>
              <p>
                Temporary Colab tunnels rotate periodically.{" "}
                {isAdmin
                  ? "Update the URL in Management → Voice Engine and run a connection test."
                  : "Please check back once the administrator refreshes the Voice Engine link."}
              </p>
            </div>
          </div>
        )}

        {!statusLoading && voiceStatus?.adminOnly && !isAdmin && (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex items-start gap-3">
            <Lock className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)]">Administrator preview mode</p>
              <p>
                Voice generation is currently restricted to administrators while the backend runs on an unauthenticated Colab session. Your private Library remains available.
              </p>
            </div>
          </div>
        )}

        {/* Underline Tabs */}
        <div className="border-b border-[var(--border-subtle)] overflow-x-auto">
          <nav className="flex items-center gap-5 sm:gap-6 min-w-max" aria-label="Voice Studio sections">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "relative pb-3 text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap",
                    active
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                  )}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                  {tab.badge && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                      {tab.badge}
                    </span>
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* CLONE TAB */}
        {activeTab === "clone" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-10">
            <form onSubmit={handleClone} className="lg:col-span-7 space-y-5">
              {/* Reference Audio */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-medium text-[var(--text-primary)]">
                      1. Reference Audio (10–20s clean speech)
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      WAV, MP3, M4A, OGG, FLAC, or WebM · max 15 MB · discarded after synthesis unless saved.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setSelectedReference(f);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload clip
                  </button>

                  {!recording ? (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="h-9 px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors"
                    >
                      <Mic className="w-3.5 h-3.5 text-[var(--accent)]" />
                      Record 10–20s
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="h-9 px-3.5 rounded-xl bg-red-500/15 hover:bg-red-500/20 border border-red-500/35 text-xs font-medium text-[var(--status-error)] inline-flex items-center gap-2 transition-colors"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Stop ({recordSeconds}s)
                    </button>
                  )}

                  {refFile && (
                    <span className="text-xs text-[var(--text-secondary)] truncate max-w-[200px]">
                      {refFile.name}
                    </span>
                  )}
                </div>

                {refPreviewUrl && (
                  <div className="space-y-2.5 pt-1">
                    <audio controls src={refPreviewUrl} className="w-full h-9" />
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[var(--text-secondary)]">
                        Reference transcript (editable)
                      </label>
                      <button
                        type="button"
                        onClick={handleTranscribe}
                        disabled={transcribing || !canGenerate || !cloneConsent}
                        className="text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {transcribing && <Loader2 className="w-3 h-3 animate-spin" />}
                        Auto-transcribe (Whisper)
                      </button>
                    </div>
                    <textarea
                      value={refText}
                      onChange={(e) => setRefText(e.target.value)}
                      rows={2}
                      placeholder="Exact words spoken in the reference clip (optional if Speaker Embedding Only is enabled)."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-none"
                    />
                  </div>
                )}
              </div>

              {/* Script & Controls */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4">
                <h2 className="text-sm font-medium text-[var(--text-primary)]">
                  2. Script &amp; Model Settings
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(voiceStatus?.models || [
                    { id: "qwen" as const, label: "Qwen3-TTS 1.7B", description: "High-clarity voice cloning." },
                    { id: "zonos3-mini" as const, label: "Zonos3-mini", description: "Fast expressive synthesis." },
                  ]).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModel(m.id)}
                      className={cn(
                        "text-left p-3.5 rounded-xl border transition-all",
                        model === m.id
                          ? "bg-[var(--accent)]/10 border-[var(--accent)]/50"
                          : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-default)]"
                      )}
                    >
                      <p className="text-xs font-medium text-[var(--text-primary)]">{m.label}</p>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{m.description}</p>
                    </button>
                  ))}
                </div>

                <textarea
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  rows={4}
                  maxLength={3000}
                  placeholder="Enter the exact text you want the cloned voice to speak..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-y"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                      <span>Temperature</span>
                      <span className="font-mono text-[var(--text-primary)]">{temperature.toFixed(2)}</span>
                    </label>
                    <input
                      type="range"
                      min={0.1}
                      max={1.2}
                      step={0.05}
                      value={temperature}
                      onChange={(e) => setTemperature(Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs text-[var(--text-secondary)]">Seed (-1 = random)</label>
                    <input
                      type="number"
                      min={-1}
                      step={1}
                      value={seed}
                      onChange={(e) => setSeed(Number(e.target.value))}
                      className="w-full h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-xs font-mono text-[var(--text-primary)] outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={xvecOnly}
                      onChange={(e) => setXvecOnly(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Speaker embedding only
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cloneSave}
                      onChange={(e) => setCloneSave(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    Save output to my private Library
                  </label>
                </div>

                <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
                  <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cloneConsent}
                      onChange={(e) => setCloneConsent(e.target.checked)}
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <span>
                      <strong className="text-[var(--text-primary)] font-medium">Voice consent confirmation:</strong>{" "}
                      I confirm this is my own voice or I have explicit permission from the speaker, and I will disclose generated audio as AI-generated.
                    </span>
                  </label>
                </div>

                {cloneError && (
                  <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-[var(--status-error)] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{cloneError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={cloning || !canGenerate || !refFile || !cloneConsent}
                  className="w-full h-11 rounded-xl bg-[var(--accent)] hover:opacity-95 text-[var(--accent-foreground,#062118)] text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-opacity"
                >
                  {cloning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {cloneProgress || "Generating speech..."}
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4" />
                      Generate cloned voice
                    </>
                  )}
                </button>
                {!canGenerate && voiceStatus?.adminOnly && !isAdmin && (
                  <p className="text-[11px] text-[var(--text-muted)] text-center">
                    Generation is disabled for non-admin accounts while running on an unauthenticated Colab tunnel.
                  </p>
                )}
              </div>
            </form>

            {/* Output Preview */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4 lg:sticky lg:top-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--accent)]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Private session
                  </span>
                </div>

                {cloneOutputUrl ? (
                  <div className="space-y-4">
                    <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                        <span>AI-generated WAV output</span>
                        {cloneOutputSaved && (
                          <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                            Saved privately
                          </span>
                        )}
                      </div>
                      <audio controls src={cloneOutputUrl} className="w-full h-10" />
                      {cloneResultStatus && (
                        <p className="text-[11px] text-[var(--text-muted)]">{cloneResultStatus}</p>
                      )}
                    </div>
                    <a
                      href={cloneOutputUrl}
                      download={`aster-voice-clone-${Date.now()}.wav`}
                      className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download WAV
                    </a>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-elevated)]/40 py-14 px-6 text-center space-y-2">
                    <Volume2 className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      No audio generated yet
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] max-w-xs mx-auto">
                      Each request runs in an isolated server-side session. Temporary audio is discarded immediately unless you choose to save it.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* DESIGN TAB */}
        {activeTab === "design" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-10">
            <form onSubmit={handleDesign} className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-medium text-[var(--text-primary)]">
                  Design a New Synthetic Voice
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Create an original AI voice from a natural-language description — no reference clip required.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Voice description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="e.g. Warm, calm documentary narrator with crisp pacing and neutral accent."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-y"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Sample line</label>
                <textarea
                  value={designSample}
                  onChange={(e) => setDesignSample(e.target.value)}
                  rows={3}
                  maxLength={2000}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>Temperature</span>
                    <span className="font-mono text-[var(--text-primary)]">{designTemp.toFixed(2)}</span>
                  </label>
                  <input
                    type="range"
                    min={0.1}
                    max={1.2}
                    step={0.05}
                    value={designTemp}
                    onChange={(e) => setDesignTemp(Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-[var(--text-secondary)]">Seed (-1 = random)</label>
                  <input
                    type="number"
                    min={-1}
                    step={1}
                    value={designSeed}
                    onChange={(e) => setDesignSeed(Number(e.target.value))}
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-xs font-mono text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={designSave}
                  onChange={(e) => setDesignSave(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Save designed voice sample to my private Library
              </label>

              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
                <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={designConsent}
                    onChange={(e) => setDesignConsent(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <span>
                    I confirm this synthetic voice will not impersonate real people without consent and will be clearly labeled as AI-generated.
                  </span>
                </label>
              </div>

              {designError && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-[var(--status-error)] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{designError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={designing || !canGenerate || !designConsent}
                className="w-full h-11 rounded-xl bg-[var(--accent)] hover:opacity-95 text-[var(--accent-foreground,#062118)] text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-opacity"
              >
                {designing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Designing voice... ({designElapsed}s)
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    Generate designed voice
                  </>
                )}
              </button>
              {!canGenerate && voiceStatus?.adminOnly && !isAdmin && (
                <p className="text-[11px] text-[var(--text-muted)] text-center">
                  Generation is disabled for non-admin accounts while running on an unauthenticated Colab tunnel.
                </p>
              )}
            </form>

            <div className="lg:col-span-5">
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4">
                <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
                {designOutputUrl ? (
                  <div className="space-y-4">
                    <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                        <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                        <span>AI-generated WAV sample</span>
                        {designOutputSaved && (
                          <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                            Saved privately
                          </span>
                        )}
                      </div>
                      <audio controls src={designOutputUrl} className="w-full h-10" />
                      {designResultStatus && (
                        <p className="text-[11px] text-[var(--text-muted)]">{designResultStatus}</p>
                      )}
                    </div>
                    <a
                      href={designOutputUrl}
                      download={`aster-voice-design-${Date.now()}.wav`}
                      className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download WAV
                    </a>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-elevated)]/40 py-14 px-6 text-center space-y-2">
                    <Wand2 className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
                    <p className="text-xs font-medium text-[var(--text-secondary)]">
                      Ready to design a voice
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] max-w-xs mx-auto">
                      Describe tone, warmth, pace, and style to synthesize an original AI voice sample.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* HONEST PENDING SECTIONS: MIX / DIALOGUE / NARRATE */}
        {(activeTab === "mix" || activeTab === "dialogue" || activeTab === "narrate") && (
          <div className="pb-10">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 sm:p-10 max-w-2xl space-y-4">
              <div className="w-11 h-11 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-[var(--accent)] flex items-center justify-center">
                {activeTab === "mix" && <Sliders className="w-5 h-5" />}
                {activeTab === "dialogue" && <Users className="w-5 h-5" />}
                {activeTab === "narrate" && <BookOpen className="w-5 h-5" />}
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-medium text-[var(--text-primary)] capitalize">
                  {activeTab} — Pending isolated gateway support
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {activeTab === "mix" &&
                    "Blending two voices requires multi-slot stateful Gradio references (/mix_voice). This section stays disabled until backed by an authenticated, per-user isolated gateway so voice slots can never mix across users."}
                  {activeTab === "dialogue" &&
                    "Multi-speaker scene generation (/make_scene) relies on up to four stateful voice slots and shared temporary files on the Colab backend. It will be enabled once per-user isolation is enforced server-side."}
                  {activeTab === "narrate" &&
                    "Chapter narration (/narr_step) uses shared book storage inside the Gradio server. To protect user privacy, it stays disabled until migrated to Aster's per-user private storage."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("clone")}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] transition-colors"
              >
                Use Clone or Design now
              </button>
            </div>
          </div>
        )}

        {/* PRIVATE LIBRARY TAB */}
        {activeTab === "library" && (
          <div className="pb-10 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--text-secondary)]">
                Private audio clips stored strictly under your account in Aster&apos;s private bucket.
              </p>
              <button
                type="button"
                onClick={loadLibrary}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Refresh
              </button>
            </div>

            {libraryLoading ? (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-10 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <AsterLoadingSpinner size={18} />
                Loading your private voice clips...
              </div>
            ) : libraryItems.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-12 text-center space-y-2">
                <LibraryIcon className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
                <p className="text-sm font-medium text-[var(--text-primary)]">No saved voice clips yet</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Enable &ldquo;Save output to my private Library&rdquo; in Clone or Design to keep clips here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {libraryItems.map((item) => {
                  const meta = (item.metadata || {}) as Record<string, unknown>;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {item.originalName || item.name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            {String(meta.mode || "voice")} · AI-generated · {formatRelativeDate(item.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={item.url}
                            download={item.originalName || item.name}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                            title="Download WAV"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDeleteLibraryItem(item.id)}
                            className="p-1.5 rounded-lg hover:bg-red-500/10 text-[var(--text-secondary)] hover:text-[var(--status-error)]"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {typeof meta.textPreview === "string" && meta.textPreview && (
                        <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                          &ldquo;{meta.textPreview}&rdquo;
                        </p>
                      )}
                      <audio controls src={item.url} className="w-full h-9" />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
