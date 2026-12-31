"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Mic,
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
  Lock,
  Settings2,
  X,
  Copy,
  Check,
  RefreshCw,
  Search,
  Clock,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace/WorkspaceProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import {
  AudioWaveformPlayer,
  GeneratingWaveform,
} from "@/components/voice/AudioWaveformPlayer";
import { MicWaveformRecorder } from "@/components/voice/MicWaveformRecorder";
import {
  VoiceMixTab,
  VoiceDialogueTab,
  VoiceNarrateTab,
  formatFileSize,
  formatDurationBadge,
  useFileDuration,
} from "@/components/voice/VoiceExtraTabs";
import type { StoredFileDTO } from "@/types/aster";
import { cn, formatRelativeDate } from "@/lib/utils";

type VoiceTab = "clone" | "design" | "mix" | "dialogue" | "narrate" | "library";
type LibraryFilter = "all" | "clone" | "design" | "mix" | "dialogue" | "narrate";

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
  { id: "mix", label: "Mix", icon: Sliders },
  { id: "dialogue", label: "Dialogue", icon: Users },
  { id: "narrate", label: "Narrate", icon: BookOpen },
  { id: "library", label: "Library", icon: LibraryIcon },
];

const LIBRARY_FILTERS: Array<{ id: LibraryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "clone", label: "Clone" },
  { id: "design", label: "Design" },
  { id: "mix", label: "Mix" },
  { id: "dialogue", label: "Dialogue" },
  { id: "narrate", label: "Narrate" },
];

const DEFAULT_DESIGN_SAMPLE =
  "Welcome to Aster Voice Studio. This audio clip is generated with artificial intelligence for clear, expressive narration.";

const CLONE_EXAMPLES: Array<{ label: string; text: string }> = [
  {
    label: "Welcome",
    text: "Hey, welcome back to Aster. I just recorded a quick sample so we can preview this voice cleanly.",
  },
  {
    label: "Narrator",
    text: "Before sunrise, the observatory dome opened quietly toward the northern sky, revealing a crisp band of stars.",
  },
  {
    label: "Product note",
    text: "This release brings real-time waveform previews, faster audio synthesis, and private library controls directly inside Aster.",
  },
];

const DESIGN_EXAMPLES: Array<{ label: string; description: string; sample: string }> = [
  {
    label: "Warm Narrator",
    description: "Warm, calm documentary narrator with crisp pacing, gentle resonance, and neutral accent.",
    sample: "Across the quiet valley, morning fog lifted slowly from the pines as the first light reached the ridge.",
  },
  {
    label: "Calm Podcast Host",
    description: "Calm, friendly conversational podcast host with relaxed pacing, natural warmth, and clear articulation.",
    sample: "Welcome back everyone — today we are breaking down a surprisingly simple idea that changes everything.",
  },
  {
    label: "Documentary",
    description: "Measured, authoritative documentary voice with rich depth, steady cadence, and understated emotion.",
    sample: "For centuries, sailors navigated these northern waters using little more than the stars and memory.",
  },
  {
    label: "Crisp Educator",
    description: "Crisp, clear educator voice with bright enunciation, structured pacing, and encouraging energy.",
    sample: "Let us break this concept into three simple steps so you can apply it right away.",
  },
];

interface SessionTake {
  id: string;
  url: string;
  label: string;
  model: string;
  seed: number;
  temperature: number;
  createdAt: number;
  saved: boolean;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function normalizeLibraryMode(raw: unknown): LibraryFilter {
  const mode = String(raw || "").toLowerCase();
  if (mode.includes("design")) return "design";
  if (mode.includes("mix")) return "mix";
  if (mode.includes("dialogue") || mode.includes("scene")) return "dialogue";
  if (mode.includes("narrat") || mode.includes("book") || mode.includes("chapter")) return "narrate";
  if (mode.includes("clone")) return "clone";
  return "clone";
}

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
  const [refText, setRefText] = useState("");
  const [copiedRefText, setCopiedRefText] = useState(false);
  const [scriptText, setScriptText] = useState("");
  const [seed, setSeed] = useState<number>(-1);
  const [temperature, setTemperature] = useState<number>(0.9);
  const [xvecOnly, setXvecOnly] = useState(false);
  const [cloneConsent, setCloneConsent] = useState(false);
  const [cloneSave, setCloneSave] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [cloneElapsed, setCloneElapsed] = useState(0);
  const [cloneProgress, setCloneProgress] = useState("");
  const [cloneOutputUrl, setCloneOutputUrl] = useState<string | null>(null);
  const [cloneOutputSaved, setCloneOutputSaved] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);
  const [cloneResultStatus, setCloneResultStatus] = useState<string | null>(null);
  const [cloneDragOver, setCloneDragOver] = useState(false);
  const [cloneTakes, setCloneTakes] = useState<SessionTake[]>([]);
  const [copiedCloneSettings, setCopiedCloneSettings] = useState(false);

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
  const [sendingDesignToClone, setSendingDesignToClone] = useState(false);
  const [designTakes, setDesignTakes] = useState<SessionTake[]>([]);
  const [copiedDesignSettings, setCopiedDesignSettings] = useState(false);

  // Private Library state
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryItems, setLibraryItems] = useState<StoredFileDTO[]>([]);
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>("all");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [sendingLibraryId, setSendingLibraryId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastAutoTranscribedRef = useRef<File | null>(null);
  const cloneAbortRef = useRef<AbortController | null>(null);
  const designAbortRef = useRef<AbortController | null>(null);
  const cloneTakesRef = useRef<SessionTake[]>([]);
  const designTakesRef = useRef<SessionTake[]>([]);

  const refDuration = useFileDuration(refFile);
  const refDurationBadge = formatDurationBadge(refDuration);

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
    if (!cloning) {
      setCloneElapsed(0);
      return;
    }
    const id = setInterval(() => setCloneElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [cloning]);

  useEffect(() => {
    cloneTakesRef.current = cloneTakes;
  }, [cloneTakes]);

  useEffect(() => {
    designTakesRef.current = designTakes;
  }, [designTakes]);

  useEffect(() => {
    return () => {
      // Do NOT abort active Voice Studio requests on navigation unmount so tasks
      // keep running server-side (especially when "Save to Library" is enabled)
      // while the user switches to Chat or Images. Only Cancel button aborts.
      if (refPreviewUrl) URL.revokeObjectURL(refPreviewUrl);
      cloneTakesRef.current.forEach((t) => {
        if (t.url.startsWith("blob:")) URL.revokeObjectURL(t.url);
      });
      designTakesRef.current.forEach((t) => {
        if (t.url.startsWith("blob:")) URL.revokeObjectURL(t.url);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushCloneTake = useCallback((take: SessionTake) => {
    setCloneTakes((prev) => {
      const next = [take, ...prev];
      const evicted = next.slice(3);
      evicted.forEach((t) => {
        if (t.url.startsWith("blob:")) URL.revokeObjectURL(t.url);
      });
      return next.slice(0, 3);
    });
  }, []);

  const pushDesignTake = useCallback((take: SessionTake) => {
    setDesignTakes((prev) => {
      const next = [take, ...prev];
      const evicted = next.slice(3);
      evicted.forEach((t) => {
        if (t.url.startsWith("blob:")) URL.revokeObjectURL(t.url);
      });
      return next.slice(0, 3);
    });
  }, []);

  const handleCopySettings = useCallback(
    async (kind: "clone" | "design", info: { model: string; seed: number; temperature: number }) => {
      const summary = `Aster Voice Studio (${kind}) · model=${info.model} · seed=${info.seed} · temp=${info.temperature.toFixed(2)}`;
      try {
        await navigator.clipboard.writeText(summary);
        if (kind === "clone") {
          setCopiedCloneSettings(true);
          setTimeout(() => setCopiedCloneSettings(false), 1800);
        } else {
          setCopiedDesignSettings(true);
          setTimeout(() => setCopiedDesignSettings(false), 1800);
        }
        toast("Settings copied to clipboard.", "success");
      } catch {
        toast("Could not copy settings.", "error");
      }
    },
    [toast]
  );

  const setSelectedReference = useCallback(
    (file: File) => {
      if (file.size > 15 * 1024 * 1024) {
        toast("Reference audio must be 15 MB or smaller.", "error");
        return;
      }
      setRefPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      setRefFile(file);
      setRefText("");
      setCopiedRefText(false);
      lastAutoTranscribedRef.current = null;
    },
    [toast]
  );

  const handleSendToClone = useCallback(
    async (url: string, label: string) => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error("Could not load audio clip.");
        const blob = await res.blob();
        if (blob.size === 0) throw new Error("Audio clip is empty.");
        const safeName = label.endsWith(".wav") || label.endsWith(".mp3") ? label : `${label}.wav`;
        const file = new File([blob], safeName, { type: blob.type || "audio/wav" });
        setSelectedReference(file);
        setActiveTab("clone");
        toast("Loaded audio clip as Clone reference.", "success");
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not send audio to Clone.", "error");
      }
    },
    [setSelectedReference, toast]
  );

  const handleCopyRefText = async () => {
    if (!refText.trim()) return;
    try {
      await navigator.clipboard.writeText(refText.trim());
      setCopiedRefText(true);
      toast("Reference transcript copied.", "success");
      setTimeout(() => setCopiedRefText(false), 1800);
    } catch {
      toast("Could not copy transcript.", "error");
    }
  };

  const handleTranscribe = useCallback(
    async (fileOverride?: File) => {
      const targetFile = fileOverride || refFile;
      if (!targetFile) {
        toast("Upload or record a reference clip first.", "error");
        return;
      }
      if (!cloneConsent) {
        toast("Confirm you own this voice or have explicit permission first.", "error");
        return;
      }
      setTranscribing(true);
      setCloneError(null);
      try {
        const fd = new FormData();
        fd.append("audio", targetFile);
        fd.append("consentConfirmed", "true");
        const res = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Transcription failed.");
        setRefText(data.transcript || "");
        toast(data.transcript ? "Whisper transcript ready." : "No speech detected in clip.", "success");
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Transcription failed";
        setCloneError(msg);
        toast(msg, "error");
      } finally {
        setTranscribing(false);
      }
    },
    [refFile, cloneConsent, toast]
  );

  // Auto-transcribe immediately when a voice clip is uploaded/recorded and consent is checked
  useEffect(() => {
    if (
      refFile &&
      cloneConsent &&
      voiceStatus?.canGenerate &&
      !transcribing &&
      lastAutoTranscribedRef.current !== refFile
    ) {
      lastAutoTranscribedRef.current = refFile;
      void handleTranscribe(refFile);
    }
  }, [refFile, cloneConsent, voiceStatus?.canGenerate, transcribing, handleTranscribe]);

  const handleCancelClone = () => {
    cloneAbortRef.current?.abort();
    cloneAbortRef.current = null;
    setCloning(false);
    setCloneProgress("");
    toast("Voice cloning cancelled.", "info");
  };

  const handleCancelDesign = () => {
    designAbortRef.current?.abort();
    designAbortRef.current = null;
    setDesigning(false);
    setDesignElapsed(0);
    toast("Voice design cancelled.", "info");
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

    cloneAbortRef.current?.abort();
    const controller = new AbortController();
    cloneAbortRef.current = controller;

    setCloning(true);
    setCloneError(null);
    setCloneResultStatus(null);
    setCloneProgress("Uploading reference audio and preparing session...");
    setCloneOutputUrl(null);
    setCloneOutputSaved(false);

    const progressTimer = setTimeout(() => {
      setCloneProgress("Synthesising AI speech on Voice Engine (usually 20–90s)...");
    }, 2500);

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

      const res = await fetch("/api/voice/clone", {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });

      if (cloneSave) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Voice cloning failed (HTTP ${res.status}).`);
        if (data.refText && !refText) setRefText(data.refText);
        const outUrl: string | null = data.file?.url || null;
        setCloneOutputUrl(outUrl);
        setCloneOutputSaved(true);
        setCloneResultStatus(data.status || null);
        if (outUrl) {
          pushCloneTake({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            url: outUrl,
            label: scriptText.trim().slice(0, 48) || "Cloned take",
            model,
            seed,
            temperature,
            createdAt: Date.now(),
            saved: true,
          });
        }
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
        const outUrl = URL.createObjectURL(blob);
        setCloneOutputUrl(outUrl);
        setCloneOutputSaved(false);
        pushCloneTake({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          url: outUrl,
          label: scriptText.trim().slice(0, 48) || "Cloned take",
          model,
          seed,
          temperature,
          createdAt: Date.now(),
          saved: false,
        });
        toast("AI voice generated (temporary, not stored on server).", "success");
      }
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : "Voice cloning failed";
      setCloneError(msg);
      toast(msg, "error");
    } finally {
      clearTimeout(progressTimer);
      if (cloneAbortRef.current === controller) {
        cloneAbortRef.current = null;
      }
      setCloning(false);
      setCloneProgress("");
    }
  };

  const canGenerate = Boolean(voiceStatus?.canGenerate);
  const isAdmin = user?.role === "ADMIN";

  const handleDesign = async (e: React.FormEvent) => {
    e.preventDefault();
    setDesignError(null);
    setDesignResultStatus(null);

    if (!canGenerate) {
      const msg =
        voiceStatus?.adminOnly && !isAdmin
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

    designAbortRef.current?.abort();
    const controller = new AbortController();
    designAbortRef.current = controller;

    setDesigning(true);
    setDesignElapsed(0);
    setDesignOutputUrl(null);
    setDesignOutputSaved(false);

    const elapsedTimer = setInterval(() => {
      setDesignElapsed((s) => s + 1);
    }, 1000);

    try {
      const res = await fetch("/api/voice/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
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
        const outUrl: string | null = data.file?.url || null;
        setDesignOutputUrl(outUrl);
        setDesignOutputSaved(true);
        setDesignResultStatus(data.status || null);
        if (outUrl) {
          pushDesignTake({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            url: outUrl,
            label: description.trim().slice(0, 48) || "Designed voice",
            model: "qwen-design",
            seed: designSeed,
            temperature: designTemp,
            createdAt: Date.now(),
            saved: true,
          });
        }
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
        const outUrl = URL.createObjectURL(blob);
        setDesignOutputUrl(outUrl);
        setDesignOutputSaved(false);
        pushDesignTake({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          url: outUrl,
          label: description.trim().slice(0, 48) || "Designed voice",
          model: "qwen-design",
          seed: designSeed,
          temperature: designTemp,
          createdAt: Date.now(),
          saved: false,
        });
        toast("Synthetic voice generated (temporary, not stored).", "success");
      }
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : "Voice design failed";
      setDesignError(msg);
      toast(msg, "error");
    } finally {
      clearInterval(elapsedTimer);
      if (designAbortRef.current === controller) {
        designAbortRef.current = null;
      }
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

  const filteredLibraryItems = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return libraryItems.filter((item) => {
      const meta = (item.metadata || {}) as Record<string, unknown>;
      const mode = normalizeLibraryMode(meta.mode);
      if (libraryFilter !== "all" && mode !== libraryFilter) return false;
      if (!q) return true;
      const name = (item.originalName || item.name || "").toLowerCase();
      const preview = typeof meta.textPreview === "string" ? meta.textPreview.toLowerCase() : "";
      return name.includes(q) || mode.includes(q) || preview.includes(q);
    });
  }, [libraryItems, libraryFilter, libraryQuery]);

  const statusPillClass = !voiceStatus?.configured
    ? "bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-default)]"
    : voiceStatus.status === "online"
      ? "bg-emerald-500/12 text-emerald-500 dark:text-emerald-400 border-emerald-500/30"
      : voiceStatus.status === "expired" || voiceStatus.status === "offline"
        ? "bg-red-500/12 text-[var(--status-error)] border-red-500/30"
        : "bg-amber-500/12 text-amber-500 dark:text-amber-400 border-amber-500/30";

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
                {typeof voiceStatus?.lastLatencyMs === "number" &&
                  voiceStatus.status === "online" && (
                    <span className="font-mono text-[10px] opacity-80 ml-0.5">
                      {Math.round(voiceStatus.lastLatencyMs)}ms
                    </span>
                  )}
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
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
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

        {!statusLoading &&
          voiceStatus?.configured &&
          (voiceStatus.status === "offline" || voiceStatus.status === "expired") && (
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
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setCloneDragOver(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setCloneDragOver(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setCloneDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) setSelectedReference(f);
                }}
                className={cn(
                  "rounded-2xl border p-5 sm:p-6 space-y-4 transition-colors",
                  cloneDragOver
                    ? "border-[var(--accent)] bg-[var(--accent)]/5"
                    : "bg-[var(--bg-surface)] border-[var(--border-subtle)]"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-medium text-[var(--text-primary)]">
                      1. Reference Audio (10–20s clean speech)
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      WAV, MP3, M4A, OGG, FLAC, or WebM · max 15 MB · discarded after synthesis unless saved.
                    </p>
                  </div>
                  {refFile && (
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                        {formatFileSize(refFile.size)}
                      </span>
                      {refDurationBadge && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[var(--accent)]/12 border border-[var(--accent)]/25 text-[var(--accent)]">
                          {refDurationBadge}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
                  <div className="sm:col-span-4 flex">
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
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
                      Upload clip
                    </button>
                  </div>

                  <div className="sm:col-span-8">
                    <MicWaveformRecorder
                      onRecorded={(file) => {
                        setSelectedReference(file);
                        toast("Reference recording captured.", "success");
                      }}
                      minSeconds={10}
                      maxSeconds={20}
                      disabled={cloning}
                    />
                  </div>
                </div>

                {refPreviewUrl && refFile && (
                  <div className="space-y-3 pt-1">
                    <AudioWaveformPlayer
                      src={refPreviewUrl}
                      title={refFile.name}
                      badge={refDurationBadge || "Reference"}
                      downloadName={refFile.name}
                      compact
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[var(--text-secondary)]">
                        Reference transcript (editable)
                      </label>
                      <div className="flex items-center gap-3">
                        {refText.trim() && (
                          <button
                            type="button"
                            onClick={handleCopyRefText}
                            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 transition-colors"
                          >
                            {copiedRefText ? (
                              <Check className="w-3 h-3 text-[var(--accent)]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedRefText ? "Copied" : "Copy transcript"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleTranscribe()}
                          disabled={transcribing || !canGenerate || !cloneConsent}
                          className="text-xs font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {transcribing && <Loader2 className="w-3 h-3 animate-spin" />}
                          {transcribing ? "Auto-transcribing..." : "Re-transcribe (Whisper)"}
                        </button>
                      </div>
                    </div>

                    {!cloneConsent && canGenerate && (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Check the voice consent box below to auto-transcribe this clip with Whisper.</span>
                      </div>
                    )}

                    <div className="relative">
                      <textarea
                        value={refText}
                        onChange={(e) => setRefText(e.target.value)}
                        rows={2}
                        placeholder="Exact words spoken in the reference clip (optional if Speaker Embedding Only is enabled)."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-none"
                      />
                      {transcribing && (
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--accent)]">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Listening with Whisper to fill exact transcript...
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Script & Controls */}
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4">
                <h2 className="text-sm font-medium text-[var(--text-primary)]">
                  2. Script &amp; Model Settings
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    voiceStatus?.models || [
                      {
                        id: "qwen" as const,
                        label: "Qwen3-TTS 1.7B",
                        description: "High-clarity voice cloning.",
                      },
                      {
                        id: "zonos3-mini" as const,
                        label: "Zonos3-mini",
                        description: "Fast expressive synthesis.",
                      },
                    ]
                  ).map((m) => (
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

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-[var(--text-secondary)]">Script</label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CLONE_EXAMPLES.map((ex) => (
                        <button
                          key={ex.label}
                          type="button"
                          onClick={() => setScriptText(ex.text)}
                          className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    rows={4}
                    maxLength={3000}
                    placeholder="Enter the exact text you want the cloned voice to speak..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-y"
                  />
                  <p className="text-[11px] font-mono text-[var(--text-muted)] text-right">
                    {scriptText.length.toLocaleString()} / 3,000 chars
                  </p>
                </div>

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
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--accent)]">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Private session
                  </span>
                </div>

                {cloning ? (
                  <div className="space-y-3">
                    <GeneratingWaveform
                      label={cloneProgress || "Synthesising cloned voice..."}
                      elapsedSeconds={cloneElapsed}
                    />
                    <button
                      type="button"
                      onClick={handleCancelClone}
                      className="w-full h-9 rounded-xl bg-[var(--bg-elevated)] hover:bg-red-500/10 border border-[var(--border-default)] hover:border-red-500/35 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancel generation
                    </button>
                  </div>
                ) : cloneOutputUrl ? (
                  <div className="space-y-3">
                    <AudioWaveformPlayer
                      src={cloneOutputUrl}
                      title="AI-generated cloned voice"
                      badge={cloneOutputSaved ? "Saved privately" : model === "qwen" ? "Qwen3-TTS" : "Zonos3-mini"}
                      downloadName={`aster-voice-clone-${Date.now()}.wav`}
                      statusText={cloneResultStatus}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopySettings("clone", { model, seed, temperature })
                        }
                        className="h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {copiedCloneSettings ? (
                          <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedCloneSettings ? "Copied settings" : "Copy settings"}
                      </button>
                      <a
                        href={cloneOutputUrl}
                        download={`aster-voice-clone-${Date.now()}.wav`}
                        className="h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download WAV
                      </a>
                    </div>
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

                {cloneTakes.length > 0 && (
                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
                        Session Takes (in-memory only)
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        {cloneTakes.length}/3
                      </span>
                    </div>
                    <div className="space-y-2">
                      {cloneTakes.map((take, idx) => (
                        <div
                          key={take.id}
                          className="rounded-xl bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)] p-2.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                                Take {cloneTakes.length - idx}: {take.label}
                              </p>
                              <p className="text-[10px] font-mono text-[var(--text-muted)]">
                                {take.model} · seed {take.seed} · t={take.temperature.toFixed(2)}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={take.url}
                                download={`aster-clone-take-${take.seed}.wav`}
                                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                                title="Download take"
                              >
                                <Download className="w-3 h-3" />
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSendToClone(take.url, `aster-clone-take-${take.seed}.wav`)
                                }
                                className="h-6 px-2 rounded-md bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 border border-[var(--accent)]/25 text-[10px] font-medium text-[var(--accent)]"
                                title="Send to Clone"
                              >
                                Clone
                              </button>
                            </div>
                          </div>
                          <AudioWaveformPlayer
                            src={take.url}
                            downloadName={`aster-clone-take-${take.seed}.wav`}
                            compact
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* DESIGN TAB */}
        {activeTab === "design" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-10">
            <form
              onSubmit={handleDesign}
              className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4"
            >
              <div className="space-y-1">
                <h2 className="text-sm font-medium text-[var(--text-primary)]">
                  Design a New Synthetic Voice
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Create an original AI voice from a natural-language description — no reference clip required.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Voice description
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {DESIGN_EXAMPLES.map((ex) => (
                      <button
                        key={ex.label}
                        type="button"
                        onClick={() => {
                          setDescription(ex.description);
                          setDesignSample(ex.sample);
                        }}
                        className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="e.g. Warm, calm documentary narrator with crisp pacing and neutral accent."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none resize-y"
                />
                <p className="text-[11px] font-mono text-[var(--text-muted)] text-right">
                  {description.length.toLocaleString()} / 1,000 chars
                </p>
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
                <p className="text-[11px] font-mono text-[var(--text-muted)] text-right">
                  {designSample.length.toLocaleString()} / 2,000 chars
                </p>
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
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4 lg:sticky lg:top-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
                  {designOutputSaved && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/25">
                      Saved privately
                    </span>
                  )}
                </div>

                {designing ? (
                  <div className="space-y-3">
                    <GeneratingWaveform
                      label="Designing original synthetic voice..."
                      elapsedSeconds={designElapsed}
                    />
                    <button
                      type="button"
                      onClick={handleCancelDesign}
                      className="w-full h-9 rounded-xl bg-[var(--bg-elevated)] hover:bg-red-500/10 border border-[var(--border-default)] hover:border-red-500/35 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      Cancel generation
                    </button>
                  </div>
                ) : designOutputUrl ? (
                  <div className="space-y-3">
                    <AudioWaveformPlayer
                      src={designOutputUrl}
                      title="AI-generated synthetic voice"
                      badge="Design"
                      downloadName={`aster-voice-design-${Date.now()}.wav`}
                      statusText={designResultStatus}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={sendingDesignToClone}
                        onClick={async () => {
                          setSendingDesignToClone(true);
                          try {
                            await handleSendToClone(designOutputUrl, `aster-design-${Date.now()}.wav`);
                          } finally {
                            setSendingDesignToClone(false);
                          }
                        }}
                        className="h-10 rounded-xl bg-[var(--accent)]/12 hover:bg-[var(--accent)]/20 border border-[var(--accent)]/35 text-xs font-medium text-[var(--accent)] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        {sendingDesignToClone ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Mic className="w-3.5 h-3.5" />
                        )}
                        Send to Clone
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopySettings("design", {
                            model: "qwen-design",
                            seed: designSeed,
                            temperature: designTemp,
                          })
                        }
                        className="h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        {copiedDesignSettings ? (
                          <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedDesignSettings ? "Copied" : "Copy settings"}
                      </button>
                      <a
                        href={designOutputUrl}
                        download={`aster-voice-design-${Date.now()}.wav`}
                        className="h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </a>
                    </div>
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

                {designTakes.length > 0 && (
                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                        <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
                        Session Takes (in-memory only)
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        {designTakes.length}/3
                      </span>
                    </div>
                    <div className="space-y-2">
                      {designTakes.map((take, idx) => (
                        <div
                          key={take.id}
                          className="rounded-xl bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)] p-2.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-[var(--text-primary)] truncate">
                                Take {designTakes.length - idx}: {take.label}
                              </p>
                              <p className="text-[10px] font-mono text-[var(--text-muted)]">
                                seed {take.seed} · t={take.temperature.toFixed(2)}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={take.url}
                                download={`aster-design-take-${take.seed}.wav`}
                                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                                title="Download take"
                              >
                                <Download className="w-3 h-3" />
                              </a>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSendToClone(take.url, `aster-design-take-${take.seed}.wav`)
                                }
                                className="h-6 px-2 rounded-md bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 border border-[var(--accent)]/25 text-[10px] font-medium text-[var(--accent)]"
                                title="Send to Clone"
                              >
                                Clone
                              </button>
                            </div>
                          </div>
                          <AudioWaveformPlayer
                            src={take.url}
                            downloadName={`aster-design-take-${take.seed}.wav`}
                            compact
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* MIX / DIALOGUE / NARRATE TABS */}
        {activeTab === "mix" && (
          <VoiceMixTab
            canGenerate={canGenerate}
            isAdmin={isAdmin}
            adminOnly={Boolean(voiceStatus?.adminOnly)}
            onSendToClone={handleSendToClone}
          />
        )}
        {activeTab === "dialogue" && (
          <VoiceDialogueTab
            canGenerate={canGenerate}
            isAdmin={isAdmin}
            adminOnly={Boolean(voiceStatus?.adminOnly)}
          />
        )}
        {activeTab === "narrate" && (
          <VoiceNarrateTab
            canGenerate={canGenerate}
            isAdmin={isAdmin}
            adminOnly={Boolean(voiceStatus?.adminOnly)}
          />
        )}

        {/* PRIVATE LIBRARY TAB */}
        {activeTab === "library" && (
          <div className="pb-10 space-y-4">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {LIBRARY_FILTERS.map((f) => {
                    const active = libraryFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setLibraryFilter(f.id)}
                        className={cn(
                          "px-3 py-1 rounded-full text-xs font-medium border transition-colors",
                          active
                            ? "bg-[var(--accent)]/12 text-[var(--accent)] border-[var(--accent)]/35"
                            : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                  <span className="ml-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                    {filteredLibraryItems.length} clip{filteredLibraryItems.length === 1 ? "" : "s"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={loadLibrary}
                  disabled={libraryLoading}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline disabled:opacity-50 self-start sm:self-auto"
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", libraryLoading && "animate-spin")} />
                  Refresh
                </button>
              </div>
              <div className="relative max-w-sm">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={libraryQuery}
                  onChange={(e) => setLibraryQuery(e.target.value)}
                  placeholder="Search filename, mode, or transcript..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] focus:border-[var(--accent)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
              </div>
            </div>

            {libraryLoading ? (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-10 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <AsterLoadingSpinner size={18} />
                Loading your private voice clips...
              </div>
            ) : filteredLibraryItems.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-12 text-center space-y-2">
                <LibraryIcon className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {libraryItems.length === 0
                    ? "No saved voice clips yet"
                    : `No ${libraryFilter} clips found`}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {libraryItems.length === 0
                    ? 'Enable "Save output to my private Library" in any studio tab to keep clips here.'
                    : "Try switching the filter pill above or generate a new clip."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredLibraryItems.map((item) => {
                  const meta = (item.metadata || {}) as Record<string, unknown>;
                  const modeLabel = normalizeLibraryMode(meta.mode);
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {item.originalName || item.name}
                            </p>
                            <span className="shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-medium capitalize bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20">
                              {modeLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            AI-generated · {formatFileSize(item.size)} · {formatRelativeDate(item.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={sendingLibraryId === item.id}
                            onClick={async () => {
                              setSendingLibraryId(item.id);
                              try {
                                await handleSendToClone(item.url, item.originalName || item.name);
                              } finally {
                                setSendingLibraryId(null);
                              }
                            }}
                            className="h-7 px-2 rounded-lg bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 border border-[var(--accent)]/25 text-[10px] font-medium text-[var(--accent)] inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                            title="Use in Clone"
                          >
                            {sendingLibraryId === item.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Mic className="w-3 h-3" />
                            )}
                            Use in Clone
                          </button>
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
                      <AudioWaveformPlayer
                        src={item.url}
                        downloadName={item.originalName || item.name}
                        compact
                      />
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
