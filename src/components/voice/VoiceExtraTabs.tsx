"use client";

import React, { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";
import { cn } from "@/lib/utils";

interface SharedVoiceTabProps {
  canGenerate: boolean;
  isAdmin: boolean;
  adminOnly: boolean;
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

export function VoiceMixTab({ canGenerate, isAdmin, adminOnly }: SharedVoiceTabProps) {
  const { toast } = useToast();
  const [voiceA, setVoiceA] = useState<File | null>(null);
  const [voiceB, setVoiceB] = useState<File | null>(null);
  const [model, setModel] = useState<"qwen" | "zonos3-mini">("qwen");
  const [blend, setBlend] = useState(50);
  const [sampleText, setSampleText] = useState(
    "This blended voice combines two consenting speakers into a balanced AI narration."
  );
  const [seed, setSeed] = useState(-1);
  const [temperature, setTemperature] = useState(0.9);
  const [consent, setConsent] = useState(false);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const elapsed = useElapsed(running);

  useEffect(() => {
    return () => {
      if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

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

      const res = await fetch("/api/voice/mix", { method: "POST", body: fd });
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
      const msg = err instanceof Error ? err.message : "Voice mix failed.";
      setError(msg);
      toast(msg, "error");
    } finally {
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
            { label: "Voice A", file: voiceA, set: setVoiceA },
            { label: "Voice B", file: voiceB, set: setVoiceB },
          ].map((slot) => (
            <label
              key={slot.label}
              className="rounded-xl bg-[var(--bg-elevated)] border border-dashed border-[var(--border-default)] hover:border-[var(--accent)]/60 p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors text-center"
            >
              <Upload className="w-4 h-4 text-[var(--accent)]" />
              <span className="text-xs font-medium text-[var(--text-primary)]">{slot.label}</span>
              <span className="text-[11px] text-[var(--text-muted)] truncate max-w-full">
                {slot.file ? slot.file.name : "Upload WAV / MP3 / M4A"}
              </span>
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

        <div className="space-y-1.5">
          <label className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Blend Ratio (Voice A ↔ Voice B)</span>
            <span className="font-mono text-[var(--text-primary)]">
              {100 - blend}% A / {blend}% B
            </span>
          </label>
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

        <textarea
          value={sampleText}
          onChange={(e) => setSampleText(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Sample line to speak with the blended voice..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] outline-none resize-y"
        />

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
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
          {outputUrl ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                  <span>AI-generated mixed WAV</span>
                  {saved && (
                    <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                      Saved privately
                    </span>
                  )}
                </div>
                <audio controls src={outputUrl} className="w-full h-10" />
                {statusText && <p className="text-[11px] text-[var(--text-muted)]">{statusText}</p>}
              </div>
              <a
                href={outputUrl}
                download={`aster-mix-${Date.now()}.wav`}
                className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download WAV
              </a>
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
  const [script, setScript] = useState("Voice 1: Welcome back to Aster.\nVoice 2: Thanks — excited to be here.");
  const [gap, setGap] = useState(0.4);
  const [format, setFormat] = useState<"Full WAV" | "ZIP: WAV + line clips + subtitles">("Full WAV");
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
  const elapsed = useElapsed(running);

  useEffect(() => {
    return () => {
      if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  const updateSpeaker = (idx: number, patch: Partial<SpeakerSlot>) => {
    setSpeakers((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const hasAnyFile = speakers.some((s) => Boolean(s.file));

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

      const res = await fetch("/api/voice/dialogue", { method: "POST", body: fd });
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
      const msg = err instanceof Error ? err.message : "Dialogue generation failed.";
      setError(msg);
      toast(msg, "error");
    } finally {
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
                <p className="text-[10px] text-[var(--accent)] truncate">{sp.file.name}</p>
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

        <textarea
          value={script}
          onChange={(e) => setScript(e.target.value)}
          rows={5}
          maxLength={6000}
          placeholder={"Voice 1: Hello!\nVoice 2: Welcome to Aster Voice Studio."}
          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm font-mono text-[var(--text-primary)] outline-none resize-y"
        />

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
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
          {outputUrl ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                  <span>{outputMime.includes("zip") ? "ZIP Bundle Ready" : "AI-generated Scene WAV"}</span>
                  {saved && (
                    <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                      Saved privately
                    </span>
                  )}
                </div>
                {outputMime.startsWith("audio/") && (
                  <audio controls src={outputUrl} className="w-full h-10" />
                )}
                {statusText && <p className="text-[11px] text-[var(--text-muted)]">{statusText}</p>}
              </div>
              <a
                href={outputUrl}
                download={outputMime.includes("zip") ? `aster-dialogue-${Date.now()}.zip` : `aster-dialogue-${Date.now()}.wav`}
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
  const [refText, setRefText] = useState("");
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
  const [error, setError] = useState<string | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const lastAutoRef = useRef<File | null>(null);
  const elapsed = useElapsed(running);

  useEffect(() => {
    return () => {
      if (outputUrl?.startsWith("blob:")) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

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

      const res = await fetch("/api/voice/narrate", { method: "POST", body: fd });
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
      const msg = err instanceof Error ? err.message : "Narration failed.";
      setError(msg);
      toast(msg, "error");
    } finally {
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

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="h-9 px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Upload narrator clip
            <input
              type="file"
              accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setAudioFile(f);
                  setRefText("");
                }
                e.target.value = "";
              }}
            />
          </label>
          {audioFile && (
            <span className="text-xs text-[var(--text-secondary)] truncate max-w-[220px]">
              {audioFile.name}
            </span>
          )}
          {transcribing && (
            <span className="text-xs text-[var(--accent)] inline-flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" />
              Auto-transcribing...
            </span>
          )}
        </div>

        {audioFile && (
          <textarea
            value={refText}
            onChange={(e) => setRefText(e.target.value)}
            rows={2}
            placeholder="Narrator reference transcript (auto-filled by Whisper after consent)."
            className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] outline-none resize-none"
          />
        )}

        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Chapter title"
          className="w-full h-9 px-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] outline-none"
        />

        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={6}
          maxLength={10000}
          placeholder="Paste chapter text to narrate..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] focus:border-[var(--accent)] text-sm text-[var(--text-primary)] outline-none resize-y"
        />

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
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">Output Preview</h3>
          {outputUrl ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <FileAudio className="w-4 h-4 text-[var(--accent)]" />
                  <span>AI-generated Chapter WAV</span>
                  {saved && (
                    <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                      Saved privately
                    </span>
                  )}
                </div>
                <audio controls src={outputUrl} className="w-full h-10" />
                {statusText && <p className="text-[11px] text-[var(--text-muted)]">{statusText}</p>}
              </div>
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
