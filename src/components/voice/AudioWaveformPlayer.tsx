"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Download,
  AlertCircle,
  Repeat,
  RotateCcw,
  RotateCw,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface AudioWaveformPlayerProps {
  src: string;
  title?: string;
  badge?: string;
  downloadName?: string;
  statusText?: string | null;
  className?: string;
  compact?: boolean;
  autoDecode?: boolean;
}

export interface GeneratingWaveformProps {
  label?: string;
  elapsedSeconds?: number;
  className?: string;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 0.75] as const;
const CANONICAL_BARS = 140;
const MAX_WAVEFORM_CACHE = 60;

// Shared lazy AudioContext to avoid exhausting browser limits across Library cards
let sharedDecodeCtx: AudioContext | null = null;
const decodedPeaksCache = new Map<string, number[]>();

function getDecodeAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedDecodeCtx || sharedDecodeCtx.state === "closed") {
    sharedDecodeCtx = new AudioCtx();
  }
  return sharedDecodeCtx;
}

function cachePeaks(key: string, peaks: number[]) {
  if (decodedPeaksCache.size >= MAX_WAVEFORM_CACHE) {
    const oldestKey = decodedPeaksCache.keys().next().value;
    if (oldestKey !== undefined) {
      decodedPeaksCache.delete(oldestKey);
    }
  }
  decodedPeaksCache.set(key, peaks);
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildFallbackPeaks(seedKey: string, count = CANONICAL_BARS): number[] {
  let seed = hashString(seedKey || "aster-voice");
  const nextRand = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) % 1000) / 1000;
  };

  const peaks: number[] = [];
  const phaseA = nextRand() * Math.PI * 2;
  const phaseB = nextRand() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const envelope = Math.sin(t * Math.PI) * 0.52 + 0.48;
    const wave =
      Math.abs(Math.sin(t * 15.5 + phaseA)) * 0.42 +
      Math.abs(Math.sin(t * 33.0 + phaseB)) * 0.24 +
      nextRand() * 0.34;
    peaks.push(Math.max(0.14, Math.min(1, wave * envelope)));
  }
  return peaks;
}

function normalizeChannelData(buffer: AudioBuffer, count = CANONICAL_BARS): number[] {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  if (channels === 0 || length === 0) {
    return buildFallbackPeaks("empty", count);
  }

  const blockSize = Math.max(1, Math.floor(length / count));
  const raw: number[] = new Array(count).fill(0);
  const channelArrays: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelArrays.push(buffer.getChannelData(c));
  }

  let maxVal = 0;
  for (let i = 0; i < count; i++) {
    const start = i * blockSize;
    const end = Math.min(length, start + blockSize);
    // Stride large blocks for instant decoding on long narration files
    const stride = Math.max(1, Math.floor((end - start) / 128));
    let sumSq = 0;
    let peak = 0;
    let samples = 0;

    for (let s = start; s < end; s += stride) {
      let mixed = 0;
      for (let c = 0; c < channels; c++) {
        mixed += channelArrays[c][s];
      }
      mixed /= channels;
      const abs = Math.abs(mixed);
      if (abs > peak) peak = abs;
      sumSq += mixed * mixed;
      samples++;
    }

    const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
    // Blend RMS and peak for a rich speech waveform profile
    const combined = rms * 0.55 + peak * 0.45;
    raw[i] = combined;
    if (combined > maxVal) maxVal = combined;
  }

  if (maxVal <= 0.0001) {
    return new Array(count).fill(0.14);
  }

  return raw.map((v) => {
    const norm = v / maxVal;
    // Gentle curve so quiet consonants remain visible next to louder syllables
    return Math.max(0.1, Math.min(1, Math.pow(norm, 0.78)));
  });
}

function resamplePeaks(peaks: number[], targetCount: number): number[] {
  if (targetCount <= 0) return [];
  if (peaks.length === 0) return new Array(targetCount).fill(0.14);
  if (peaks.length === targetCount) return peaks;

  const out: number[] = new Array(targetCount);
  const ratio = peaks.length / targetCount;
  for (let i = 0; i < targetCount; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(peaks.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let maxVal = 0;
    for (let j = start; j < end; j++) {
      if (peaks[j] > maxVal) maxVal = peaks[j];
    }
    out[i] = maxVal;
  }
  return out;
}

function readThemePalette() {
  if (typeof window === "undefined") {
    return {
      accent: "#00e5ab",
      mutedBar: "rgba(147, 170, 164, 0.34)",
      hoverBar: "rgba(0, 229, 171, 0.45)",
      isLight: false,
    };
  }
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const isLight = root.getAttribute("data-theme") === "light";
  const accent = styles.getPropertyValue("--accent").trim() || (isLight ? "#009e75" : "#00e5ab");
  const mutedBar = isLight ? "rgba(66, 89, 84, 0.28)" : "rgba(147, 170, 164, 0.32)";
  const hoverBar = isLight ? "rgba(0, 158, 117, 0.42)" : "rgba(0, 229, 171, 0.45)";
  return { accent, mutedBar, hoverBar, isLight };
}

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

function isReducedMotionActive(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.getAttribute("data-reduced-motion") === "true") {
    return true;
  }
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

export function AudioWaveformPlayer({
  src,
  title,
  badge,
  downloadName,
  statusText,
  className,
  compact = false,
  autoDecode = true,
}: AudioWaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);

  const fallbackPeaks = useMemo(
    () => buildFallbackPeaks(`${src}|${title ?? ""}`, CANONICAL_BARS),
    [src, title]
  );

  const [peaks, setPeaks] = useState<number[]>(() => {
    return decodedPeaksCache.get(src) ?? fallbackPeaks;
  });
  const [decoding, setDecoding] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [hoverProgress, setHoverProgress] = useState<number | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(0);
  const [themeTick, setThemeTick] = useState(0);

  const currentSpeed = SPEED_OPTIONS[speedIndex];
  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  // Reset player state when src changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(null);
    setHoverProgress(null);
    setPeaks(decodedPeaksCache.get(src) ?? fallbackPeaks);
  }, [src, fallbackPeaks]);

  // Decode real waveform via Web Audio API with graceful deterministic fallback
  useEffect(() => {
    if (!src || !autoDecode) {
      setDecoding(false);
      return;
    }

    const cached = decodedPeaksCache.get(src);
    if (cached) {
      setPeaks(cached);
      setDecoding(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setDecoding(true);

    (async () => {
      try {
        const res = await fetch(src, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arrayBuffer = await res.arrayBuffer();
        if (cancelled) return;

        const ctx = getDecodeAudioContext();
        if (!ctx) {
          throw new Error("Web Audio API unavailable");
        }

        // Copy buffer because some browsers detach the original ArrayBuffer
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (cancelled) return;

        const normalized = normalizeChannelData(decoded, CANONICAL_BARS);
        cachePeaks(src, normalized);
        setPeaks(normalized);
        if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
          setDuration((prev) => (prev > 0 ? prev : decoded.duration));
        }
      } catch {
        // CORS, abort, or decode failure: silently retain smooth deterministic waveform
        if (!cancelled) {
          setPeaks(fallbackPeaks);
        }
      } finally {
        if (!cancelled) {
          setDecoding(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [src, autoDecode, fallbackPeaks]);

  // Track canvas container width responsively
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el) return;

    const updateSize = () => {
      setCanvasWidth(Math.floor(el.clientWidth));
    };
    updateSize();

    const ro = new ResizeObserver(() => updateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Redraw when user toggles dark/light theme
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      setThemeTick((t) => t + 1);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette"],
    });
    return () => observer.disconnect();
  }, []);

  // Draw crisp DPR-scaled waveform bars
  const drawWaveform = useCallback(
    (displayProgress: number) => {
      const canvas = canvasRef.current;
      const wrap = canvasWrapRef.current;
      if (!canvas || !wrap) return;

      const width = wrap.clientWidth;
      const height = compact ? 36 : 52;
      if (width <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const { accent, mutedBar } = readThemePalette();
      const barWidth = compact ? 2.5 : 3;
      const gap = compact ? 2 : 2.5;
      const step = barWidth + gap;
      const barCount = Math.max(12, Math.floor((width + gap) / step));
      const sampled = resamplePeaks(peaks, barCount);

      const maxBarHeight = height - (compact ? 6 : 8);
      const centerY = height / 2;
      const playedCount = displayProgress * barCount;
      const hoverCount = hoverProgress !== null ? hoverProgress * barCount : -1;

      for (let i = 0; i < barCount; i++) {
        const amp = sampled[i];
        const barH = Math.max(compact ? 4 : 5, amp * maxBarHeight);
        const x = i * step;
        const y = centerY - barH / 2;

        if (i < playedCount) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = accent;
        } else if (hoverCount >= 0 && i < hoverCount) {
          ctx.globalAlpha = 0.45;
          ctx.fillStyle = accent;
        } else {
          ctx.globalAlpha = 1;
          ctx.fillStyle = mutedBar;
        }

        drawRoundedBar(ctx, x, y, barWidth, barH, barWidth / 2);
      }
      ctx.globalAlpha = 1;

      // Subtle playhead cursor when hovering or actively playing
      if (hoverProgress !== null || displayProgress > 0) {
        const headX = Math.max(
          1,
          Math.min(width - 1, (hoverProgress ?? displayProgress) * width)
        );
        ctx.save();
        ctx.globalAlpha = hoverProgress !== null ? 0.55 : 0.85;
        ctx.fillStyle = accent;
        ctx.fillRect(headX - 0.75, 2, 1.5, height - 4);
        ctx.restore();
      }
    },
    [peaks, compact, hoverProgress, themeTick]
  );

  useEffect(() => {
    drawWaveform(progress);
  }, [drawWaveform, progress, canvasWidth]);

  // Smooth 60fps progress updates while playing
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const audio = audioRef.current;
      if (audio && !isDraggingRef.current) {
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
        setCurrentTime(audio.currentTime);
        if (dur > 0) {
          drawWaveform(Math.max(0, Math.min(1, audio.currentTime / dur)));
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, duration, drawWaveform]);

  // Keep audio element playbackRate, muted & loop synchronized
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = currentSpeed;
    }
  }, [currentSpeed, src]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted, src]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = isLooping;
    }
  }, [isLooping, src]);

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioError(null);

    if (audio.paused || audio.ended) {
      try {
        await audio.play();
      } catch {
        setIsPlaying(false);
        setAudioError("Could not start audio playback.");
      }
    } else {
      audio.pause();
    }
  }, []);

  const cycleSpeed = useCallback(() => {
    setSpeedIndex((prev) => (prev + 1) % SPEED_OPTIONS.length);
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const toggleLoop = useCallback(() => {
    setIsLooping((prev) => !prev);
  }, []);

  const skipBy = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current;
      const targetDuration =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : duration;
      if (!audio || targetDuration <= 0) return;

      const nextTime = Math.max(0, Math.min(targetDuration, audio.currentTime + deltaSeconds));
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
      drawWaveform(nextTime / targetDuration);
    },
    [duration, drawWaveform]
  );

  const seekToRatio = useCallback(
    (ratio: number) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      const audio = audioRef.current;
      const targetDuration =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : duration;

      if (audio && targetDuration > 0) {
        const nextTime = clamped * targetDuration;
        audio.currentTime = nextTime;
        setCurrentTime(nextTime);
        drawWaveform(clamped);
      }
    },
    [duration, drawWaveform]
  );

  const getPointerRatio = useCallback((clientX: number) => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return 0;
    const rect = wrap.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      isDraggingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      const ratio = getPointerRatio(e.clientX);
      seekToRatio(ratio);
      setHoverProgress(ratio);
    },
    [getPointerRatio, seekToRatio]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const ratio = getPointerRatio(e.clientX);
      setHoverProgress(ratio);
      if (isDraggingRef.current) {
        seekToRatio(ratio);
      }
    },
    [getPointerRatio, seekToRatio]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // ignore if capture already released
        }
      }
    },
    []
  );

  const handlePointerLeave = useCallback(() => {
    if (!isDraggingRef.current) {
      setHoverProgress(null);
    }
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const audio = audioRef.current;
      if (!audio || duration <= 0) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        skipBy(5);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        skipBy(-5);
      } else if (e.key === " ") {
        e.preventDefault();
        void togglePlay();
      }
    },
    [duration, skipBy, togglePlay]
  );

  const handleContainerKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === " " && e.target === e.currentTarget) {
        e.preventDefault();
        void togglePlay();
      }
    },
    [togglePlay]
  );

  const hasHeader = !compact && (title || badge || statusText);
  const resolvedDownloadName = downloadName || "aster-audio.wav";

  return (
    <div
      tabIndex={0}
      onKeyDown={handleContainerKeyDown}
      className={cn(
        "rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60",
        compact ? "p-3" : "p-4",
        className
      )}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        loop={isLooping}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          drawWaveform(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          e.currentTarget.playbackRate = currentSpeed;
          e.currentTarget.muted = isMuted;
          e.currentTarget.loop = isLooping;
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          if (!isDraggingRef.current) {
            setCurrentTime(e.currentTarget.currentTime);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setAudioError("Unable to load audio clip.");
        }}
      />

      {hasHeader && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {title && (
              <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                {title}
              </span>
            )}
            {badge && (
              <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                {badge}
              </span>
            )}
          </div>
          {statusText && (
            <span className="truncate text-xs text-[var(--text-muted)]">
              {statusText}
            </span>
          )}
        </div>
      )}

      {compact && (title || badge) && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {title && (
              <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                {title}
              </span>
            )}
            {badge && (
              <span className="shrink-0 rounded-full bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                {badge}
              </span>
            )}
          </div>
          {statusText && (
            <span className="truncate text-[10px] text-[var(--text-muted)]">
              {statusText}
            </span>
          )}
        </div>
      )}

      <div className={cn("flex items-center", compact ? "gap-2.5" : "gap-3.5")}>
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label={isPlaying ? "Pause audio" : "Play audio"}
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] transition-transform hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]",
            compact ? "h-8 w-8" : "h-10 w-10"
          )}
        >
          {isPlaying ? (
            <Pause className={cn(compact ? "h-3.5 w-3.5" : "h-4 w-4", "fill-current")} />
          ) : (
            <Play
              className={cn(
                compact ? "h-3.5 w-3.5 translate-x-[0.5px]" : "h-4 w-4 translate-x-[1px]",
                "fill-current"
              )}
            />
          )}
        </button>

        <div
          ref={canvasWrapRef}
          role="slider"
          tabIndex={0}
          aria-label="Audio seekbar"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(currentTime)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          onKeyDown={handleKeyDown}
          className={cn(
            "relative flex-1 cursor-pointer select-none touch-none rounded-lg transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
            compact ? "h-9" : "h-[52px]",
            decoding ? "opacity-75" : "opacity-100"
          )}
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
            aria-hidden="true"
          />
          {hoverProgress !== null && (
            <div
              className="pointer-events-none absolute -top-7 z-10 -translate-x-1/2 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums text-[var(--text-primary)] shadow-sm"
              style={{
                left: `clamp(22px, ${hoverProgress * 100}%, calc(100% - 22px))`,
              }}
              aria-hidden="true"
            >
              {formatTime(duration > 0 ? hoverProgress * duration : 0)}
            </div>
          )}
        </div>
      </div>

      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          compact ? "mt-2" : "mt-2.5 pl-[54px]"
        )}
      >
        <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
          <span className="text-[var(--text-secondary)]">
            {formatTime(hoverProgress !== null && duration > 0 ? hoverProgress * duration : currentTime)}
          </span>
          <span>/</span>
          <span>{formatTime(duration)}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {!compact && (
            <>
              <button
                type="button"
                onClick={() => skipBy(-5)}
                disabled={duration <= 0}
                title="Back 5 seconds"
                aria-label="Skip back 5 seconds"
                className="flex h-6 items-center gap-0.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 font-mono text-[10px] font-medium tabular-nums text-[var(--text-secondary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3 w-3" />
                <span>5s</span>
              </button>
              <button
                type="button"
                onClick={() => skipBy(5)}
                disabled={duration <= 0}
                title="Forward 5 seconds"
                aria-label="Skip forward 5 seconds"
                className="flex h-6 items-center gap-0.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 font-mono text-[10px] font-medium tabular-nums text-[var(--text-secondary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>5s</span>
                <RotateCw className="h-3 w-3" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={cycleSpeed}
            title="Playback speed"
            aria-label={`Playback speed ${currentSpeed}x. Click to change.`}
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--text-secondary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {currentSpeed}x
          </button>

          <button
            type="button"
            onClick={toggleLoop}
            title={isLooping ? "Loop enabled" : "Loop audio"}
            aria-label={isLooping ? "Disable loop" : "Enable loop"}
            aria-pressed={isLooping}
            className={cn(
              "flex h-6 w-6 items-center justify-center rounded-full border transition-colors",
              isLooping
                ? "border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--accent)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            )}
          >
            <Repeat className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={toggleMute}
            title={isMuted ? "Unmute" : "Mute"}
            aria-label={isMuted ? "Unmute audio" : "Mute audio"}
            className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {isMuted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
          </button>

          <a
            href={src}
            download={resolvedDownloadName}
            title="Download audio"
            aria-label={`Download ${resolvedDownloadName}`}
            className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {audioError && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-[var(--status-error)]/30 bg-[var(--status-error)]/10 px-2.5 py-1.5 text-xs text-[var(--status-error)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{audioError}</span>
        </div>
      )}
    </div>
  );
}

export function GeneratingWaveform({
  label = "Generating audio…",
  elapsedSeconds,
  className,
}: GeneratingWaveformProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [themeTick, setThemeTick] = useState(0);

  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => setThemeTick((t) => t + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-palette"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const reduced = isReducedMotionActive();
    let rafId = 0;
    const startTime = performance.now();

    const renderFrame = (now: number) => {
      const width = wrap.clientWidth;
      const height = 44;
      if (width <= 0) {
        if (!reduced) rafId = requestAnimationFrame(renderFrame);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const { accent } = readThemePalette();
      const t = reduced ? 0.8 : (now - startTime) / 1000;
      const barWidth = 3;
      const gap = 3.5;
      const step = barWidth + gap;
      const barCount = Math.max(16, Math.floor((width + gap) / step));
      const totalW = barCount * step - gap;
      const startX = (width - totalW) / 2;
      const centerY = height / 2;
      const maxBarH = height - 8;

      ctx.fillStyle = accent;

      for (let i = 0; i < barCount; i++) {
        const norm = barCount > 1 ? i / (barCount - 1) : 0.5;
        const envelope = Math.sin(norm * Math.PI) * 0.65 + 0.35;
        const wave =
          0.32 +
          0.34 * Math.sin(norm * 10 - t * 4.2) +
          0.2 * Math.sin(norm * 21 + t * 2.9) +
          0.14 * Math.sin(norm * 6 - t * 1.7);
        const amp = Math.max(0.14, Math.min(1, Math.abs(wave) * envelope));
        const barH = Math.max(5, amp * maxBarH);

        ctx.globalAlpha = 0.35 + amp * 0.65;
        drawRoundedBar(ctx, startX + i * step, centerY - barH / 2, barWidth, barH, barWidth / 2);
      }

      ctx.globalAlpha = 1;
      if (!reduced) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [themeTick]);

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4",
        className
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent)] opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
          </span>
          <span className="truncate text-sm font-medium text-[var(--text-primary)]">
            {label}
          </span>
        </div>

        {typeof elapsedSeconds === "number" && (
          <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
            {formatTime(elapsedSeconds)}
          </span>
        )}
      </div>

      <div ref={wrapRef} className="h-[44px] w-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />
      </div>
    </div>
  );
}
