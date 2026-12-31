"use client";

import React from "react";
import { Moon, Sun, Monitor, Check } from "lucide-react";
import type { UserPreferenceDTO } from "@/types/aster";
import {
  useTheme,
  ASTER_PALETTES,
  type FontSizeMode,
  type PaletteId,
  type ThemeMode,
} from "@/components/providers/ThemeProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { cn } from "@/lib/utils";

interface AppearanceTabProps {
  preferences: UserPreferenceDTO;
  onUpdatePreferences: (patch: Partial<UserPreferenceDTO>) => Promise<void>;
}

export function AppearanceTab({
  preferences,
  onUpdatePreferences,
}: AppearanceTabProps) {
  const {
    theme,
    palette,
    fontSize,
    reducedMotion,
    setTheme,
    setPalette,
    setFontSize,
    setReducedMotion,
  } = useTheme();
  const { toast } = useToast();

  const handleThemeChange = async (mode: ThemeMode) => {
    setTheme(mode);
    await onUpdatePreferences({ theme: mode });
    toast(`Theme set to ${mode}`, "success");
  };

  const handlePaletteChange = (id: PaletteId, label: string) => {
    setPalette(id);
    toast(`Color palette set to ${label}`, "success");
  };

  const handleFontSizeChange = async (size: FontSizeMode) => {
    setFontSize(size);
    await onUpdatePreferences({ fontSize: size });
    toast(`Text size set to ${size}`, "success");
  };

  const handleReducedMotion = async (checked: boolean) => {
    setReducedMotion(checked);
    await onUpdatePreferences({ reducedMotion: checked });
  };

  const handleSidebarCollapsed = async (checked: boolean) => {
    await onUpdatePreferences({ sidebarCollapsed: checked });
  };

  const themeOptions: Array<{
    id: ThemeMode;
    label: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    previewBg: string;
    previewCard: string;
    previewAccent: string;
  }> = [
    {
      id: "dark",
      label: "Dark",
      description: "Deep emerald obsidian",
      icon: Moon,
      previewBg: "#031010",
      previewCard: "#081b19",
      previewAccent: "#00e5ab",
    },
    {
      id: "light",
      label: "Light",
      description: "Crisp sunlit mist",
      icon: Sun,
      previewBg: "#f7faf9",
      previewCard: "#ffffff",
      previewAccent: "#009e75",
    },
    {
      id: "system",
      label: "System",
      description: "Match OS appearance",
      icon: Monitor,
      previewBg: "linear-gradient(135deg, #031010 50%, #f7faf9 50%)",
      previewCard: "#142b28",
      previewAccent: "#00e5ab",
    },
  ];

  const fontSizes: Array<{ id: FontSizeMode; label: string; sample: string }> = [
    { id: "compact", label: "Compact", sample: "15px" },
    { id: "default", label: "Default", sample: "16px" },
    { id: "comfortable", label: "Comfortable", sample: "17px" },
  ];

  return (
    <div className="space-y-6">
      {/* Theme Selection */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm font-medium text-[var(--text-primary)]">Theme</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Choose how Aster looks on your device.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {themeOptions.map((opt) => {
            const Icon = opt.icon;
            const selected = (preferences.theme || theme) === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleThemeChange(opt.id)}
                className={cn(
                  "rounded-xl border p-3.5 text-left transition-all space-y-3",
                  selected
                    ? "border-[var(--accent)] bg-[var(--bg-active)] shadow-[var(--shadow-subtle)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-input)] hover:border-[var(--border-default)]"
                )}
              >
                <div
                  className="h-16 rounded-lg border border-white/10 p-2.5 flex flex-col justify-between"
                  style={{ background: opt.previewBg }}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: opt.previewAccent }}
                    />
                    <span className="h-1.5 w-10 rounded-full bg-white/30" />
                  </div>
                  <div
                    className="h-5 rounded-md w-3/4 opacity-95"
                    style={{ backgroundColor: opt.previewCard }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                      <Icon className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      {opt.label}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                      {opt.description}
                    </p>
                  </div>
                  {selected && (
                    <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Palette */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm font-medium text-[var(--text-primary)]">Color palette</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Personalize Aster&apos;s accent and subtle surface tint across dark and light modes.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {ASTER_PALETTES.map((item) => {
            const selected = palette === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected}
                onClick={() => handlePaletteChange(item.id, item.label)}
                className={cn(
                  "rounded-xl border p-3.5 text-left transition-all flex flex-col gap-2.5",
                  selected
                    ? "border-[var(--accent)] ring-1 ring-[var(--accent)]/40 bg-[var(--bg-active)] shadow-[var(--shadow-subtle)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-input)] hover:border-[var(--border-default)]"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center -space-x-1.5">
                    <span
                      className="w-5 h-5 rounded-full border-2 border-[var(--bg-surface)] shadow-sm"
                      style={{ backgroundColor: item.swatchDark }}
                      title="Dark mode accent"
                    />
                    <span
                      className="w-5 h-5 rounded-full border-2 border-[var(--bg-surface)] shadow-sm"
                      style={{ backgroundColor: item.swatchLight }}
                      title="Light mode accent"
                    />
                  </div>
                  {selected && (
                    <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {item.label}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-1">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Text Size */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm font-medium text-[var(--text-primary)]">Text size</h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Adjust reading comfort across conversations and documents.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
          {fontSizes.map((item) => {
            const active = (preferences.fontSize || fontSize) === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleFontSizeChange(item.id)}
                className={cn(
                  "min-h-[56px] px-3 sm:px-4 py-3 rounded-xl border text-center transition-all",
                  active
                    ? "border-[var(--accent)] bg-[var(--bg-active)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:text-[var(--text-primary)]"
                )}
              >
                <p className="text-sm font-medium">{item.label}</p>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{item.sample}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Motion & Layout Toggles */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--text-primary)]">Reduced motion</p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
              Minimize subtle transitions and ambient orbital animations.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle reduced motion"
            aria-checked={preferences.reducedMotion ?? reducedMotion}
            onClick={() =>
              handleReducedMotion(!(preferences.reducedMotion ?? reducedMotion))
            }
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors",
              preferences.reducedMotion ?? reducedMotion
                ? "bg-[var(--accent)]"
                : "bg-[var(--bg-elevated)] border border-[var(--border-default)]"
            )}
          >
            <span
              className={cn(
                "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition-transform mt-0.5",
                preferences.reducedMotion ?? reducedMotion
                  ? "translate-x-5"
                  : "translate-x-0.5"
              )}
            />
          </button>
        </div>

        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Default sidebar collapsed
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
              Start workspace sessions with the left navigation rail minimized for maximum focus.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Toggle default sidebar collapsed"
            aria-checked={preferences.sidebarCollapsed}
            onClick={() => handleSidebarCollapsed(!preferences.sidebarCollapsed)}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors",
              preferences.sidebarCollapsed
                ? "bg-[var(--accent)]"
                : "bg-[var(--bg-elevated)] border border-[var(--border-default)]"
            )}
          >
            <span
              className={cn(
                "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition-transform mt-0.5",
                preferences.sidebarCollapsed ? "translate-x-5" : "translate-x-0.5"
              )}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
