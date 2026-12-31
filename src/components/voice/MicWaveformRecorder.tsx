"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, X, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MicWaveformRecorderProps {
  onRecorded: (file: File) => void;
  minSeconds?: number;
  maxSeconds?: number;
  disabled?: boolean;
  className?: string;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function pickSupportedMimeType(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "", ext: "webm" };
  }
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: "audio/webm;codecs=opus", ext: "webm" },
    { mimeType: "audio/webm", ext: "webm" },
    { mimeType: "audio/ogg;codecs=opus", ext: "ogg" },
    { mimeType: "audio/mp4", ext: "m4a" },
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: "", ext: "webm" };
}

function readThemeColors() {
  if (typeof window === "undefined") {
    return {
      accent: "#00e5ab",
      idleBar: "rgba(147, 170, 164, 0.25)",
      centerLine: "rgba(255, 255, 255, 0.08)",
    };
  }
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const isLight = root.getAttribute("data-theme") === "light";
  const accent = styles.getPropertyValue("--accent").trim() || (isLight ? "#009e75" : "#00e5ab");
  const idleBar = isLight ? "rgba(66, 89, 84, 0.22)" : "rgba(147, 170, 164, 0.25)";
  const centerLine = isLight ? "rgba(11, 25, 23, 0.08)" : "rgba(255, 255, 255, 0.08)";
  return { accent, idleBar, centerLine };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fill();
}

function friendlyMicError(err: unknown): string {
  if (!err || typeof err !== "object") {
    return "Could not access the microphone. Please check your device settings.";
  }
  const name = "name" in err ? String((err as { name: unknown }).name) : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "Microphone permission was denied. Allow microphone access in your browser settings and try again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No microphone was detected. Connect a microphone or upload an audio clip instead.";
    case "NotReadableError":
    case "TrackStartError":
      return "Your microphone is currently in use by another application. Close it and try again.";
    case "OverconstrainedError":
      return "Could not configure the selected microphone. Try another input device.";
    default:
      return "Unable to start microphone recording. Check permissions or upload an audio file instead.";
  }
}

const MAX_HISTORY_BARS = 120;

type InputLevelState = "quiet" | "good" | "loud";

export function MicWaveformRecorder({
  onRecorded,
  minSeconds = 10,
  maxSeconds = 20,
  disabled = false,
  className,
}: MicWaveformRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [themeTick, setThemeTick] = useState(0);
  const [inputLevel, setInputLevel] = useState<InputLevelState>("quiet");

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const historyRef = useRef<number[]>(new Array(MAX_HISTORY_BARS).fill(0.06));
  const lastSampleTimeRef = useRef<number>(0);
  const smoothedRmsRef = useRef<number>(0);
  const lastLevelUpdateRef = useRef<number>(0);
  const lastLevelStateRef = useRef<InputLevelState>("quiet");
  const discardRef = useRef(false);
  const mountedRef = useRef(true);
  const mimeRef = useRef<{ mimeType: string; ext: string }>({
    mimeType: "",
    ext: "webm",
  });
  const onRecordedRef = useRef(onRecorded);

  useEffect(() => {
    onRecordedRef.current = onRecorded;
  }, [onRecorded]);

  // React to light/dark theme toggle
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => setThemeTick((t) => t + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette"],
    });
    return () => observer.disconnect();
  }, []);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    analyserRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  // Ensure stream tracks and audio nodes stop cleanly on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      discardRef.current = true;
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
      recorderRef.current = null;
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const stopRecording = useCallback((discard = false) => {
    discardRef.current = discard;
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        cleanupMedia();
        if (mountedRef.current) setRecording(false);
      }
    } else {
      cleanupMedia();
      if (mountedRef.current) setRecording(false);
    }
  }, [cleanupMedia]);

  // Live real-time canvas waveform loop while recording
  useEffect(() => {
    if (!recording) return;

    const dataArray = new Uint8Array(
      analyserRef.current ? analyserRef.current.fftSize : 256
    );

    const draw = (now: number) => {
      const wrap = canvasWrapRef.current;
      const canvas = canvasRef.current;
      const analyser = analyserRef.current;

      if (wrap && canvas) {
        const width = wrap.clientWidth;
        const height = 56;
        if (width > 0) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const targetW = Math.round(width * dpr);
          const targetH = Math.round(height * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          // Sample microphone amplitude at ~24Hz for smooth readable scrolling
          if (analyser && now - lastSampleTimeRef.current >= 40) {
            lastSampleTimeRef.current = now;
            analyser.getByteTimeDomainData(dataArray);
            let sumSq = 0;
            let peak = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const centered = (dataArray[i] - 128) / 128;
              const abs = Math.abs(centered);
              if (abs > peak) peak = abs;
              sumSq += centered * centered;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            // Smooth RMS slightly for a calm, readable input level indicator
            smoothedRmsRef.current = smoothedRmsRef.current * 0.65 + rms * 0.35;
            if (now - lastLevelUpdateRef.current >= 180) {
              lastLevelUpdateRef.current = now;
              const nextLevel: InputLevelState =
                peak > 0.94 || smoothedRmsRef.current > 0.36
                  ? "loud"
                  : smoothedRmsRef.current < 0.025
                  ? "quiet"
                  : "good";
              if (nextLevel !== lastLevelStateRef.current) {
                lastLevelStateRef.current = nextLevel;
                if (mountedRef.current) setInputLevel(nextLevel);
              }
            }
            // Boost speech levels slightly so normal speaking volume fills nicely
            const level = Math.max(0.06, Math.min(1, Math.pow(rms * 3.8, 0.8)));
            historyRef.current.push(level);
            if (historyRef.current.length > MAX_HISTORY_BARS) {
              historyRef.current.shift();
            }
          }

          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, width, height);

            const { accent, idleBar, centerLine } = readThemeColors();
            const centerY = height / 2;

            // Subtle centerline
            ctx.fillStyle = centerLine;
            ctx.fillRect(0, centerY - 0.5, width, 1);

            const barWidth = 3;
            const gap = 2.5;
            const step = barWidth + gap;
            const visibleCount = Math.max(12, Math.floor((width + gap) / step));
            const history = historyRef.current;
            const maxBarH = height - 8;

            for (let i = 0; i < visibleCount; i++) {
              const historyIndex = history.length - visibleCount + i;
              const amp = historyIndex >= 0 ? history[historyIndex] : 0.06;
              const barH = Math.max(4, amp * maxBarH);
              const x = i * step;
              const y = centerY - barH / 2;

              if (amp > 0.11) {
                ctx.fillStyle = accent;
                ctx.globalAlpha = 0.45 + Math.min(0.55, amp * 0.7);
              } else {
                ctx.fillStyle = idleBar;
                ctx.globalAlpha = 1;
              }

              drawRoundedRect(ctx, x, y, barWidth, barH, barWidth / 2);
            }
            ctx.globalAlpha = 1;
          }
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [recording, themeTick]);

  const startRecording = useCallback(async () => {
    if (disabled || recording) return;
    setError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setError(
        "Microphone recording is not supported in this browser. Upload an audio clip instead."
      );
      return;
    }

    if (typeof MediaRecorder === "undefined") {
      setError(
        "Audio recording is unavailable in this browser. Upload a WAV, MP3, or M4A file instead."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      historyRef.current = new Array(MAX_HISTORY_BARS).fill(0.06);
      lastSampleTimeRef.current = 0;
      smoothedRmsRef.current = 0;
      lastLevelUpdateRef.current = 0;
      lastLevelStateRef.current = "quiet";
      setInputLevel("quiet");
      chunksRef.current = [];
      discardRef.current = false;

      // Setup Web Audio AnalyserNode for real-time volume waveform
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;
      }

      const mimeInfo = pickSupportedMimeType();
      mimeRef.current = mimeInfo;
      const recorder = mimeInfo.mimeType
        ? new MediaRecorder(stream, { mimeType: mimeInfo.mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const shouldDiscard = discardRef.current;
        const chunks = chunksRef.current;
        const resolvedMime =
          recorder.mimeType || mimeRef.current.mimeType || "audio/webm";
        const ext = resolvedMime.includes("mp4") || resolvedMime.includes("m4a")
          ? "m4a"
          : resolvedMime.includes("ogg")
          ? "ogg"
          : resolvedMime.includes("wav")
          ? "wav"
          : "webm";

        cleanupMedia();
        recorderRef.current = null;
        chunksRef.current = [];

        if (mountedRef.current) {
          setRecording(false);
          setElapsedSeconds(0);
        }

        if (!shouldDiscard && mountedRef.current && chunks.length > 0) {
          const blob = new Blob(chunks, { type: resolvedMime });
          const file = new File([blob], `aster-recording-${Date.now()}.${ext}`, {
            type: resolvedMime,
          });
          onRecordedRef.current(file);
        }
      };

      recorder.onerror = () => {
        cleanupMedia();
        recorderRef.current = null;
        if (mountedRef.current) {
          setRecording(false);
          setElapsedSeconds(0);
          setError("Recording stopped unexpectedly. Please try again.");
        }
      };

      recorderRef.current = recorder;
      recorder.start(200);
      setElapsedSeconds(0);
      setRecording(true);

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const secs = (Date.now() - startedAt) / 1000;
        if (mountedRef.current) {
          setElapsedSeconds(secs);
        }
        if (secs >= maxSeconds) {
          stopRecording(false);
        }
      }, 100);
    } catch (err) {
      cleanupMedia();
      if (mountedRef.current) {
        setRecording(false);
        setError(friendlyMicError(err));
      }
    }
  }, [disabled, recording, maxSeconds, cleanupMedia, stopRecording]);

  const progressPct = Math.max(0, Math.min(100, (elapsedSeconds / maxSeconds) * 100));
  const minZonePct = Math.max(0, Math.min(100, (minSeconds / maxSeconds) * 100));
  const inSweetSpot = elapsedSeconds >= minSeconds;

  return (
    <div className={cn("w-full", className)}>
      {!recording ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void startRecording()}
          className={cn(
            "flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
          )}
        >
          <Mic className="h-4 w-4 text-[var(--accent)]" />
          <span>Record voice</span>
          <span className="ml-1 rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-normal tabular-nums text-[var(--text-muted)]">
            {minSeconds}–{maxSeconds}s
          </span>
        </button>
      ) : (
        <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 transition-colors sm:p-4">
          {/* Top bar: status + timer + Stop / Cancel */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--status-error)] opacity-70" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--status-error)]" />
              </span>
              <span className="text-xs font-medium text-[var(--text-primary)]">
                Recording live
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {formatTimer(elapsedSeconds)}
                <span className="text-[var(--text-muted)]">
                  {" "}
                  / {formatTimer(maxSeconds)}
                </span>
              </span>
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none transition-colors",
                  inputLevel === "good" &&
                    "border-[var(--accent)]/35 bg-[var(--accent)]/12 text-[var(--accent)]",
                  inputLevel === "quiet" &&
                    "border-[var(--status-warning)]/35 bg-[var(--status-warning)]/12 text-[var(--status-warning)]",
                  inputLevel === "loud" &&
                    "border-[var(--status-error)]/35 bg-[var(--status-error)]/12 text-[var(--status-error)]"
                )}
              >
                {inputLevel === "good"
                  ? "Good level"
                  : inputLevel === "loud"
                  ? "Too loud"
                  : "Too quiet"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stopRecording(true)}
                aria-label="Cancel recording"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--accent-fg)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            </div>
          </div>

          {/* Live moving waveform canvas */}
          <div
            ref={canvasWrapRef}
            className="h-[56px] w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2"
          >
            <canvas
              ref={canvasRef}
              className="block h-full w-full"
              aria-hidden="true"
            />
          </div>

          {/* Target 10–20s range indicator bar */}
          <div className="mt-3">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              {/* Target sweet-spot zone highlight */}
              <div
                className="absolute top-0 bottom-0 right-0 bg-[var(--accent-muted)]"
                style={{ left: `${minZonePct}%` }}
                aria-hidden="true"
              />
              {/* Elapsed fill */}
              <div
                className={cn(
                  "absolute top-0 bottom-0 left-0 rounded-full transition-[width] duration-100",
                  inSweetSpot
                    ? "bg-[var(--accent)]"
                    : "bg-[var(--text-muted)]"
                )}
                style={{ width: `${progressPct}%` }}
              />
              {/* Minimum threshold tick */}
              <div
                className="absolute top-0 bottom-0 w-px bg-[var(--border-default)]"
                style={{ left: `${minZonePct}%` }}
                aria-hidden="true"
              />
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span
                className={cn(
                  "font-medium transition-colors",
                  inSweetSpot
                    ? "text-[var(--accent)]"
                    : "text-[var(--text-muted)]"
                )}
              >
                {inSweetSpot
                  ? `Ideal length reached (${minSeconds}–${maxSeconds}s)`
                  : `Speak clearly — aim for ${minSeconds}–${maxSeconds}s`}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-[var(--text-muted)]">
                {Math.max(0, Math.ceil(maxSeconds - elapsedSeconds))}s left
              </span>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-2 flex items-start gap-2 rounded-xl border border-[var(--status-error)]/30 bg-[var(--status-error)]/10 px-3 py-2 text-xs text-[var(--status-error)]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
