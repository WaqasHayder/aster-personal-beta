"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Upload,
  Loader2,
  AlertTriangle,
  Download,
  Volume2,
  FileAudio,
  Sliders,
  Users,
  BookOpen,
  X,
  Copy,
  Check,
  Mic,
  Sparkles,
} from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";
import {
  AudioWaveformPlayer,
  GeneratingWaveform,
} from "@/components/voice/AudioWaveformPlayer";
import { cn } from "@/lib/utils";

interface SharedVoiceTabProps {
  canGenerate: boolean;
  isAdmin: boolean;
  adminOnly: boolean;
  onSendToClone?: (url: string, label: string) => void | Promise<void>;
}

const DIALOGUE_EXAMPLES: Array<{ label: string; script: string }> = [
  {
    label: "Podcast intro",
    script:
      "Voice 1: Welcome back to Aster Radio — today we are talking about calm software design.\nVoice 2: Thanks for having me! It is great to slow down and talk craft.",
  },
  {
    label: "Product demo",
    script:
      "Voice 1: Want to preview a new script without booking a studio?\nVoice 2: Just upload a clean clip, hit generate, and hear it in seconds.",
  },
  {
    label: "Short story",
    script:
      "Voice 1: The rain tapped softly against the observatory glass.\nVoice 2: Look up — the clouds are finally parting.",
  },
];

const MIX_EXAMPLES: Array<{ label: string; text: string }> = [
  {
    label: "Narration",
    text: "This blended voice combines two consenting speakers into a balanced, warm AI narration.",
  },
  {
    label: "Announcement",
    text: "Welcome to Aster Voice Studio. Every clip here is generated with clear AI attribution.",
  },
];

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDurationBadge(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function useFileDuration(file: File | null): number | null {
  const [duration, setDuration] = useState<number | null>(null);

  useEffect(() => {
    if (!file) {
      setDuration(null);
      return;
    }
    let cancelled = false;
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      if (!cancelled && Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
      URL.revokeObjectURL(url);
    };
    audio.onerror = () => {
      if (!cancelled) setDuration(null);
      URL.revokeObjectURL(url);
    };
    audio.src = url;
    return () => {
      cancelled = true;
      audio.src = "";
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return duration;
}

function useElapsed(active: boolean) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!active) {
      setElapsed(0);
      return;
    }
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
  return elapsed;
}

function decodeStatus(res: Response): string | null {
  const raw = res.headers.get("X-Aster-Voice-Status");
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function FileMetaBadges({ file }: { file: File }) {
  const duration = useFileDuration(file);
  const durLabel = formatDurationBadge(duration);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
        {formatFileSize(file.size)}
      </span>
      {durLabel && (
        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-[var(--accent)]/10 border border-[var(--accent)]/25 text-[var(--accent)]">
          {durLabel}
        </span>
      )}
    </div>
  );
}

export function VoiceMixTab({
  canGenerate,
  isAdmin,
  adminOnly,
  onSendToClone,
}: SharedVoiceTabProps) {
  const { toast } = useToast();
  const [voiceA, setVoiceA] = useState<File | null>(null);
  const [voiceB, setVoiceB] = useState<File | null>(null);
  const [model, setModel] = useState<"qwen" | "zonos3-mini">("qwen");
  const [blend, setBlend] = useState(50);
  const [sampleText, setSampleText] = useState(MIX_EXAMPLES[0].text);
  const [seed, setSeed] = useState(-1);
  const [temperature, setTemperature] = useState(0.9);
  const [consent, setConsent] = useState(false);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [running, setRunning] = useState(false);
  const [sendingToClone, setSendingToClone] = useState(false);
  const [dragOverSlot, setDragOverSlot] = useState<"A" | "B" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const elapsed = useElapsed(running);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    toast("Voice mixing cancelled.", "info");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusText(null);
    if (!voiceA || !voiceB) {
      setError("Please upload both Voice A and Voice B reference clips.");
      return;
    }
    if (!consent) {
      setError("Please confirm consent for both reference voices.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    setOutputUrl(null);
    setSaved(false);

    try {
      const fd = new FormData();
      fd.append("voiceA", voiceA);
      fd.append("voiceB", voiceB);
      fd.append("model", model);
      fd.append("blend", String(blend));
      fd.append("sampleText", sampleText.trim());
      fd.append("seed", String(seed));
      fd.append("temperature", String(temperature));
      fd.append("consentConfirmed", "true");
      fd.append("saveToLibrary", String(saveToLibrary));

      const res = await fetch("/api/voice/mix", {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });
      if (saveToLibrary) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Voice mix failed (HTTP ${res.status}).`);
        setOutputUrl(data.file?.url || null);
        setStatusText(data.status || null);
        setSaved(true);
        toast("Mixed voice saved privately to your Library.", "success");
      } else {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Voice mix failed (HTTP ${res.status}).`);
        }
        setStatusText(decodeStatus(res));
        const blob = await res.blob();
        if (blob.size === 0) throw new Error("Voice Engine returned an empty audio file.");
        setOutputUrl(URL.createObjectURL(blob));
        toast("Mixed AI voice generated.", "success");
      }
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : "Voice mix failed.";
      setError(msg);
      toast(msg, "error");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-10">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[var(--accent)]" />
            Blend Two Consented Voices
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Upload 10–20s clean speech for Voice A and Voice B, then adjust the blend ratio.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { id: "A" as const, label: "Voice A", file: voiceA, set: setVoiceA },
            { id: "B" as const, label: "Voice B", file: voiceB, set: setVoiceB },
          ].map((slot) => (
            <label
              key={slot.label}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverSlot(slot.id);
              }}
              onDragLeave={() => {
                setDragOverSlot((prev) => (prev === slot.id ? null : prev));
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverSlot(null);
                const f = e.dataTransfer.files?.[0];
                if (f) slot.set(f);
              }}
              className={cn(
                "rounded-xl border border-dashed p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors text-center",
                dragOverSlot === slot.id
                  ? "border-[var(--accent)] bg-[var(--accent)]/5"
                  : slot.file
                    ? "bg-[var(--bg-elevated)] border-[var(--accent)]/50"
                    : "bg-[var(--bg-elevated)] border-[var(--border-default)] hover:border-[var(--accent)]/60"
              )}
            >
              <Upload className="w-4 h-4 text-[var(--accent)]" />
              <span className="text-xs font-medium text-[var(--text-primary)]">{slot.label}</span>
              <span className="text-[11px] text-[var(--text-muted)] truncate max-w-full">
                {slot.file ? slot.file.name : "Drop or click WAV / MP3 / M4A"}
              </span>
              {slot.file && <FileMetaBadges file={slot.file} />}
              <input
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) slot.set(f);
                  e.target.value = "";
                }}
              />
            </label>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>Blend Ratio (Voice A ↔ Voice B)</span>
            <div className="flex items-center gap-1.5">
              {[
                { label: "70/30", value: 30 },
                { label: "50/50", value: 50 },
                { label: "30/70", value: 70 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setBlend(preset.value)}
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-mono border transition-colors",
                    blend === preset.value
                      ? "bg-[var(--accent)]/12 border-[var(--accent)]/40 text-[var(--accent)]"
                      : "bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {preset.label}
                </button>
              ))}
              <span className="font-mono text-[var(--text-primary)] ml-1">
                {100 - blend}% A / {blend}% B
              </span>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={blend}
            onChange={(e) => setBlend(Number(e.target.value))}
            className="w-full accent-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as "qwen" | "zonos3-mini")}
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] outline-none"
          >
            <option value="qwen">Qwen3-TTS 1.7B</option>
            <option value="zonos3-mini">Zonos3-mini</option>
          </select>
          <input
            type="number"
            min={-1}
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value))}
            placeholder="Seed (-1 = random)"
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs font-mono text-[var(--text-primary)] outline-none"
          />
        </div>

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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">Sample line</label>
            <div className="flex flex-wrap items-center gap-1.5">
              {MIX_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => setSampleText(ex.text)}
                  className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
          <textarea
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Sample line to speak with the blended voice..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] outline-none resize-y"
          />
          <p className="text-[11px] font-mono text-[var(--text-muted)] text-right">
            {sampleText.length.toLocaleString()} / 2,000 chars
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={saveToLibrary}
            onChange={(e) => setSaveToLibrary(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          Save output to my private Library
        </label>

        <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
          <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-[var(--accent)]"
            />
            <span>
              I confirm I own or have explicit permission for both reference voices, and will label generated audio as AI-generated.
            </span>
          </label>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-[var(--status-error)] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={running || !canGenerate || !voiceA || !voiceB || !consent}
          className="w-full h-11 rounded-xl bg-[var(--accent)] hover:opacity-95 text-[var(--accent-foreground,#062118)] text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-opacity"
        >
          {running ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Blending voices... ({elapsed}s)
            </>
          ) : (
            <>
              <Sliders className="w-4 h-4" />
              Mix voices
            </>
          )}
        </button>
        {!canGenerate && adminOnly && !isAdmin && (
          <p className="text-[11px] text-[var(--text-muted)] text-center">
            Generation is currently restricted to Administrator accounts.
          </p>
        )}
      </form>

      <div className="lg:col-span-5">
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4 lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
            {saved && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/25">
                Saved privately
              </span>
            )}
          </div>

          {running ? (
            <div className="space-y-3">
              <GeneratingWaveform
                label="Blending voices in isolated session..."
                elapsedSeconds={elapsed}
              />
              <button
                type="button"
                onClick={handleCancel}
                className="w-full h-9 rounded-xl bg-[var(--bg-elevated)] hover:bg-red-500/10 border border-[var(--border-default)] hover:border-red-500/35 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                Cancel generation
              </button>
            </div>
          ) : outputUrl ? (
            <div className="space-y-3">
              <AudioWaveformPlayer
                src={outputUrl}
                title="AI-generated mixed voice"
                badge={`${100 - blend}/${blend} mix`}
                downloadName={`aster-mix-${Date.now()}.wav`}
                statusText={statusText}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {onSendToClone && (
                  <button
                    type="button"
                    disabled={sendingToClone}
                    onClick={async () => {
                      setSendingToClone(true);
                      try {
                        await onSendToClone(outputUrl, `aster-mix-${100 - blend}-${blend}.wav`);
                      } finally {
                        setSendingToClone(false);
                      }
                    }}
                    className="h-10 rounded-xl bg-[var(--accent)]/12 hover:bg-[var(--accent)]/20 border border-[var(--accent)]/35 text-xs font-medium text-[var(--accent)] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {sendingToClone ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                    Send to Clone
                  </button>
                )}
                <a
                  href={outputUrl}
                  download={`aster-mix-${Date.now()}.wav`}
                  className={cn(
                    "h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors",
                    !onSendToClone && "sm:col-span-2"
                  )}
                >
                  <Download className="w-3.5 h-3.5" />
                  Download WAV
                </a>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-elevated)]/40 py-14 px-6 text-center space-y-2">
              <Volume2 className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
              <p className="text-xs font-medium text-[var(--text-secondary)]">No mixed voice yet</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Upload two consented reference clips and blend them inside an isolated session.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface SpeakerSlot {
  name: string;
  transcript: string;
  file: File | null;
}

export function VoiceDialogueTab({ canGenerate, isAdmin, adminOnly }: SharedVoiceTabProps) {
  const { toast } = useToast();
  const [speakers, setSpeakers] = useState<SpeakerSlot[]>([
    { name: "Voice 1", transcript: "", file: null },
    { name: "Voice 2", transcript: "", file: null },
    { name: "Voice 3", transcript: "", file: null },
    { name: "Voice 4", transcript: "", file: null },
  ]);
  const [model, setModel] = useState<"qwen" | "zonos3-mini">("qwen");
  const [script, setScript] = useState(
    "Voice 1: Welcome back to Aster.\nVoice 2: Thanks — excited to be here."
  );
  const [gap, setGap] = useState(0.4);
  const [format, setFormat] = useState<"Full WAV" | "ZIP: WAV + line clips + subtitles">(
    "Full WAV"
  );
  const [seed, setSeed] = useState(-1);
  const [temperature, setTemperature] = useState(0.9);
  const [xvecOnly, setXvecOnly] = useState(false);
  const [consent, setConsent] = useState(false);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputMime, setOutputMime] = useState("audio/wav");
  const [statusText, setStatusText] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const elapsed = useElapsed(running);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  const updateSpeaker = (idx: number, patch: Partial<SpeakerSlot>) => {
    setSpeakers((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const hasAnyFile = speakers.some((s) => Boolean(s.file));
  const lineCount = useMemo(
    () =>
      script
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean).length,
    [script]
  );

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    toast("Dialogue generation cancelled.", "info");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusText(null);
    if (!hasAnyFile) {
      setError("Attach at least one speaker reference clip.");
      return;
    }
    if (!consent) {
      setError("Please confirm consent for all speaker clips.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    setOutputUrl(null);
    setSaved(false);

    try {
      const fd = new FormData();
      fd.append("model", model);
      fd.append("script", script.trim());
      fd.append("gap", String(gap));
      fd.append("seed", String(seed));
      fd.append("format", format);
      fd.append("temperature", String(temperature));
      fd.append("xvecOnly", String(xvecOnly));
      fd.append("consentConfirmed", "true");
      fd.append("saveToLibrary", String(saveToLibrary));
      speakers.forEach((s, idx) => {
        fd.append(`speakerName${idx + 1}`, s.name);
        fd.append(`speakerTranscript${idx + 1}`, s.transcript);
        if (s.file) fd.append(`speakerAudio${idx + 1}`, s.file);
      });

      const res = await fetch("/api/voice/dialogue", {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });
      if (saveToLibrary && format === "Full WAV") {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Dialogue failed (HTTP ${res.status}).`);
        setOutputUrl(data.file?.url || null);
        setOutputMime("audio/wav");
        setStatusText(data.status || null);
        setSaved(true);
        toast("Dialogue saved privately to your Library.", "success");
      } else {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Dialogue failed (HTTP ${res.status}).`);
        }
        setStatusText(decodeStatus(res));
        const blob = await res.blob();
        setOutputMime(blob.type || (format.startsWith("ZIP") ? "application/zip" : "audio/wav"));
        setOutputUrl(URL.createObjectURL(blob));
        toast("Dialogue scene generated.", "success");
      }
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : "Dialogue generation failed.";
      setError(msg);
      toast(msg, "error");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-10">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--accent)]" />
            Multi-Speaker Dialogue Scene
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Configure up to 4 consenting speakers and write lines as <code className="font-mono">Name: text</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {speakers.map((sp, idx) => (
            <div
              key={idx}
              className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 space-y-2"
            >
              <div className="flex items-center gap-2">
                <input
                  value={sp.name}
                  onChange={(e) => updateSpeaker(idx, { name: e.target.value })}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] outline-none"
                  placeholder={`Voice ${idx + 1}`}
                />
                <label className="h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-[11px] font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer shrink-0">
                  <Upload className="w-3 h-3" />
                  {sp.file ? "Change" : "Audio"}
                  <input
                    type="file"
                    accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) updateSpeaker(idx, { file: f });
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              {sp.file && (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] text-[var(--accent)] truncate">{sp.file.name}</p>
                  <FileMetaBadges file={sp.file} />
                </div>
              )}
              <input
                value={sp.transcript}
                onChange={(e) => updateSpeaker(idx, { transcript: e.target.value })}
                placeholder="Optional exact reference transcript"
                className="w-full h-8 px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-primary)] outline-none"
              />
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
              Dialogue script
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {DIALOGUE_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => setScript(ex.script)}
                  className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
          <textarea
            value={script}
            onChange={(e) => setScript(e.target.value)}
            rows={5}
            maxLength={6000}
            placeholder={"Voice 1: Hello!\nVoice 2: Welcome to Aster Voice Studio."}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm font-mono text-[var(--text-primary)] outline-none resize-y"
          />
          <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
            <span>{lineCount} line{lineCount === 1 ? "" : "s"}</span>
            <span>{script.length.toLocaleString()} / 6,000 chars</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as "qwen" | "zonos3-mini")}
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] outline-none"
          >
            <option value="qwen">Qwen3-TTS 1.7B</option>
            <option value="zonos3-mini">Zonos3-mini</option>
          </select>
          <select
            value={format}
            onChange={(e) =>
              setFormat(e.target.value as "Full WAV" | "ZIP: WAV + line clips + subtitles")
            }
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] outline-none"
          >
            <option value="Full WAV">Full WAV</option>
            <option value="ZIP: WAV + line clips + subtitles">ZIP + clips + subtitles</option>
          </select>
          <input
            type="number"
            min={0}
            max={3}
            step={0.1}
            value={gap}
            onChange={(e) => setGap(Number(e.target.value))}
            title="Gap between lines (s)"
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs font-mono text-[var(--text-primary)] outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={xvecOnly}
              onChange={(e) => setXvecOnly(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Speaker embedding only
          </label>
          {format === "Full WAV" && (
            <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={saveToLibrary}
                onChange={(e) => setSaveToLibrary(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Save WAV to my private Library
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="flex justify-between text-xs text-[var(--text-secondary)]">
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
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Seed (-1 = random)</label>
            <input
              type="number"
              min={-1}
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs font-mono text-[var(--text-primary)] outline-none"
            />
          </div>
        </div>

        <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
          <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-[var(--accent)]"
            />
            <span>
              I confirm I have explicit consent for all speaker clips and will disclose generated scenes as AI-generated.
            </span>
          </label>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-[var(--status-error)] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={running || !canGenerate || !hasAnyFile || !consent}
          className="w-full h-11 rounded-xl bg-[var(--accent)] hover:opacity-95 text-[var(--accent-foreground,#062118)] text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-opacity"
        >
          {running ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Generating scene... ({elapsed}s)
            </>
          ) : (
            <>
              <Users className="w-4 h-4" />
              Generate dialogue scene
            </>
          )}
        </button>
        {!canGenerate && adminOnly && !isAdmin && (
          <p className="text-[11px] text-[var(--text-muted)] text-center">
            Generation is currently restricted to Administrator accounts.
          </p>
        )}
      </form>

      <div className="lg:col-span-5">
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4 lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
            {saved && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/25">
                Saved privately
              </span>
            )}
          </div>

          {running ? (
            <div className="space-y-3">
              <GeneratingWaveform
                label="Rendering multi-speaker dialogue scene..."
                elapsedSeconds={elapsed}
              />
              <button
                type="button"
                onClick={handleCancel}
                className="w-full h-9 rounded-xl bg-[var(--bg-elevated)] hover:bg-red-500/10 border border-[var(--border-default)] hover:border-red-500/35 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                Cancel generation
              </button>
            </div>
          ) : outputUrl ? (
            <div className="space-y-3">
              {outputMime.startsWith("audio/") ? (
                <AudioWaveformPlayer
                  src={outputUrl}
                  title="AI-generated dialogue scene"
                  badge="Dialogue"
                  downloadName={`aster-dialogue-${Date.now()}.wav`}
                  statusText={statusText}
                />
              ) : (
                <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                    <span>ZIP Bundle Ready (WAV + line clips + subtitles)</span>
                  </div>
                  {statusText && <p className="text-[11px] text-[var(--text-muted)]">{statusText}</p>}
                </div>
              )}
              <a
                href={outputUrl}
                download={
                  outputMime.includes("zip")
                    ? `aster-dialogue-${Date.now()}.zip`
                    : `aster-dialogue-${Date.now()}.wav`
                }
                className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                {outputMime.includes("zip") ? "Download ZIP" : "Download WAV"}
              </a>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-elevated)]/40 py-14 px-6 text-center space-y-2">
              <Users className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
              <p className="text-xs font-medium text-[var(--text-secondary)]">No scene generated yet</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Add speaker reference clips and dialogue lines to generate a full WAV or ZIP bundle.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function VoiceNarrateTab({ canGenerate, isAdmin, adminOnly }: SharedVoiceTabProps) {
  const { toast } = useToast();
  const [title, setTitle] = useState("Chapter 1");
  const [body, setBody] = useState("");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [refText, setRefText] = useState("");
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [model, setModel] = useState<"qwen" | "zonos3-mini">("qwen");
  const [paraGap, setParaGap] = useState(0.6);
  const [checkWhisper, setCheckWhisper] = useState(false);
  const [seed, setSeed] = useState(-1);
  const [temperature, setTemperature] = useState(0.9);
  const [xvecOnly, setXvecOnly] = useState(false);
  const [consent, setConsent] = useState(false);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [running, setRunning] = useState(false);
  const [narratorDragOver, setNarratorDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const lastAutoRef = useRef<File | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const elapsed = useElapsed(running);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (audioPreviewUrl?.startsWith("blob:")) URL.revokeObjectURL(audioPreviewUrl);
      if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    };
  }, [audioPreviewUrl, outputUrl]);

  const setNarratorFile = (file: File) => {
    if (audioPreviewUrl?.startsWith("blob:")) URL.revokeObjectURL(audioPreviewUrl);
    setAudioFile(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
    setRefText("");
    setCopiedTranscript(false);
  };

  const runTranscribe = async (file: File) => {
    setTranscribing(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("audio", file);
      fd.append("consentConfirmed", "true");
      const res = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Auto-transcription failed.");
      setRefText(data.transcript || "");
      toast("Narrator clip auto-transcribed with Whisper.", "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auto-transcription failed.");
    } finally {
      setTranscribing(false);
    }
  };

  useEffect(() => {
    if (audioFile && consent && canGenerate && !transcribing && lastAutoRef.current !== audioFile) {
      lastAutoRef.current = audioFile;
      void runTranscribe(audioFile);
    }
  }, [audioFile, consent, canGenerate, transcribing]);

  const handleCopyTranscript = async () => {
    if (!refText.trim()) return;
    try {
      await navigator.clipboard.writeText(refText.trim());
      setCopiedTranscript(true);
      toast("Transcript copied.", "success");
      setTimeout(() => setCopiedTranscript(false), 1800);
    } catch {
      toast("Could not copy transcript.", "error");
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    toast("Chapter narration cancelled.", "info");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusText(null);
    if (!audioFile) {
      setError("Please upload a narrator reference clip.");
      return;
    }
    if (!consent) {
      setError("Please confirm consent for the narrator voice.");
      return;
    }
    if (body.trim().length < 10) {
      setError("Enter at least 10 characters of chapter text.");
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    setOutputUrl(null);
    setSaved(false);

    try {
      const fd = new FormData();
      fd.append("audio", audioFile);
      fd.append("title", title.trim() || "Chapter 1");
      fd.append("body", body.trim());
      fd.append("refText", refText.trim());
      fd.append("model", model);
      fd.append("paraGap", String(paraGap));
      fd.append("checkWhisper", String(checkWhisper));
      fd.append("seed", String(seed));
      fd.append("temperature", String(temperature));
      fd.append("xvecOnly", String(xvecOnly));
      fd.append("consentConfirmed", "true");
      fd.append("saveToLibrary", String(saveToLibrary));

      const res = await fetch("/api/voice/narrate", {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });
      if (saveToLibrary) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Narration failed (HTTP ${res.status}).`);
        setOutputUrl(data.file?.url || null);
        setStatusText(data.status || null);
        setSaved(true);
        toast("Narration saved privately to your Library.", "success");
      } else {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `Narration failed (HTTP ${res.status}).`);
        }
        setStatusText(decodeStatus(res));
        const blob = await res.blob();
        setOutputUrl(URL.createObjectURL(blob));
        toast("Chapter narration generated.", "success");
      }
    } catch (err) {
      if (isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : "Narration failed.";
      setError(msg);
      toast(msg, "error");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-10">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-7 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[var(--accent)]" />
            Narrate Long-Form Chapter
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Runs in an isolated session without saving your text or audio to shared backend book storage.
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setNarratorDragOver(true);
          }}
          onDragLeave={() => setNarratorDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setNarratorDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) setNarratorFile(f);
          }}
          className={cn(
            "flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed p-3 transition-colors",
            narratorDragOver
              ? "border-[var(--accent)] bg-[var(--accent)]/5"
              : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40"
          )}
        >
          <label className="h-9 px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer transition-colors">
            <Upload className="w-3.5 h-3.5" />
            Upload narrator clip
            <input
              type="file"
              accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setNarratorFile(f);
                e.target.value = "";
              }}
            />
          </label>
          {audioFile ? (
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-xs text-[var(--text-secondary)] truncate max-w-[180px]">
                {audioFile.name}
              </span>
              <FileMetaBadges file={audioFile} />
            </div>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)]">
              or drag &amp; drop an audio file here
            </span>
          )}
          {transcribing && (
            <span className="text-xs text-[var(--accent)] inline-flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" />
              Auto-transcribing...
            </span>
          )}
        </div>

        {audioFile && audioPreviewUrl && (
          <div className="space-y-2.5">
            <AudioWaveformPlayer
              src={audioPreviewUrl}
              title={audioFile.name}
              badge="Narrator"
              compact
            />
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Narrator transcript
              </label>
              <div className="flex items-center gap-3">
                {refText.trim() && (
                  <button
                    type="button"
                    onClick={handleCopyTranscript}
                    className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                  >
                    {copiedTranscript ? (
                      <Check className="w-3 h-3 text-[var(--accent)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedTranscript ? "Copied" : "Copy"}
                  </button>
                )}
              </div>
            </div>
            {!consent && canGenerate && (
              <p className="text-[11px] text-amber-500">
                Check the consent box below to auto-transcribe this clip with Whisper.
              </p>
            )}
            <textarea
              value={refText}
              onChange={(e) => setRefText(e.target.value)}
              rows={2}
              placeholder="Narrator reference transcript (auto-filled by Whisper after consent)."
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] outline-none resize-none"
            />
          </div>
        )}

        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Chapter title"
          className="w-full h-9 px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] outline-none"
        />

        <div className="space-y-1">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={6}
            maxLength={10000}
            placeholder="Paste chapter text to narrate..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] outline-none resize-y"
          />
          <p className="text-[11px] font-mono text-[var(--text-muted)] text-right">
            {body.length.toLocaleString()} / 10,000 chars
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            value={model}
            onChange={(e) => setModel(e.target.value as "qwen" | "zonos3-mini")}
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] outline-none"
          >
            <option value="qwen">Qwen3-TTS 1.7B</option>
            <option value="zonos3-mini">Zonos3-mini</option>
          </select>
          <input
            type="number"
            min={0.1}
            max={3}
            step={0.1}
            value={paraGap}
            onChange={(e) => setParaGap(Number(e.target.value))}
            title="Pause between paragraphs (s)"
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs font-mono text-[var(--text-primary)] outline-none"
          />
          <input
            type="number"
            min={-1}
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value))}
            title="Seed (-1 = random)"
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs font-mono text-[var(--text-primary)] outline-none"
          />
        </div>

        <div className="space-y-1">
          <label className="flex justify-between text-xs text-[var(--text-secondary)]">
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

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={checkWhisper}
              onChange={(e) => setCheckWhisper(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Verify chunks with Whisper
          </label>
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
              checked={saveToLibrary}
              onChange={(e) => setSaveToLibrary(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Save to my private Library
          </label>
        </div>

        <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3.5">
          <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-[var(--accent)]"
            />
            <span>
              I confirm I own or have explicit permission for the narrator voice and will label this narration as AI-generated.
            </span>
          </label>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-[var(--status-error)] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={running || !canGenerate || !audioFile || !consent}
          className="w-full h-11 rounded-xl bg-[var(--accent)] hover:opacity-95 text-[var(--accent-foreground,#062118)] text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-opacity"
        >
          {running ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Narrating chapter... ({elapsed}s)
            </>
          ) : (
            <>
              <BookOpen className="w-4 h-4" />
              Narrate chapter
            </>
          )}
        </button>
        {!canGenerate && adminOnly && !isAdmin && (
          <p className="text-[11px] text-[var(--text-muted)] text-center">
            Generation is currently restricted to Administrator accounts.
          </p>
        )}
      </form>

      <div className="lg:col-span-5">
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4 lg:sticky lg:top-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
            {saved && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/25">
                Saved privately
              </span>
            )}
          </div>

          {running ? (
            <div className="space-y-3">
              <GeneratingWaveform
                label="Narrating chapter chunks..."
                elapsedSeconds={elapsed}
              />
              <button
                type="button"
                onClick={handleCancel}
                className="w-full h-9 rounded-xl bg-[var(--bg-elevated)] hover:bg-red-500/10 border border-[var(--border-default)] hover:border-red-500/35 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-error)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                Cancel generation
              </button>
            </div>
          ) : outputUrl ? (
            <div className="space-y-3">
              <AudioWaveformPlayer
                src={outputUrl}
                title={title.trim() || "AI-generated chapter"}
                badge="Narration"
                downloadName={`aster-chapter-${Date.now()}.wav`}
                statusText={statusText}
              />
              <a
                href={outputUrl}
                download={`aster-chapter-${Date.now()}.wav`}
                className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download WAV
              </a>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-elevated)]/40 py-14 px-6 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-[var(--text-muted)] mx-auto" />
              <p className="text-xs font-medium text-[var(--text-secondary)]">No chapter generated yet</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Upload a narrator clip and paste your chapter text to synthesize speech.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
