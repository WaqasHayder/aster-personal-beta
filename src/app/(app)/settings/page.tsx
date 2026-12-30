"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { AIModelDTO, UserDTO, UserPreferenceDTO } from "@/types/aster";
import { cn } from "@/lib/utils";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import { ProfileTab } from "@/components/settings/ProfileTab";
import { AppearanceTab } from "@/components/settings/AppearanceTab";
import { PersonalizationTab } from "@/components/settings/PersonalizationTab";
import { MemoryTab } from "@/components/settings/MemoryTab";
import { PrivacySecurityTab } from "@/components/settings/PrivacySecurityTab";
import { DataControlsTab } from "@/components/settings/DataControlsTab";

type SettingsTabId =
  | "profile"
  | "appearance"
  | "personalization"
  | "memory"
  | "privacy"
  | "data";

const TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: "profile", label: "Profile" },
  { id: "appearance", label: "Appearance" },
  { id: "personalization", label: "Personalization" },
  { id: "memory", label: "Memory" },
  { id: "privacy", label: "Privacy & Security" },
  { id: "data", label: "Data Controls" },
];

const DEFAULT_PREFS: UserPreferenceDTO = {
  theme: "dark",
  fontSize: "default",
  reducedMotion: false,
  sidebarCollapsed: false,
  memoryEnabled: true,
  customInstructions: "",
  responseStyle: "balanced",
  preferredLanguage: "en",
  preferredModelId: null,
  notificationsEmail: true,
  shareAnalytics: false,
};

export default function SettingsPage() {
  const { toast } = useToast();
  const { setTheme, setFontSize, setReducedMotion } = useTheme();

  const [activeTab, setActiveTab] = useState<SettingsTabId>("profile");
  const [user, setUser] = useState<UserDTO | null>(null);
  const [preferences, setPreferences] = useState<UserPreferenceDTO>(DEFAULT_PREFS);
  const [models, setModels] = useState<AIModelDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam && TABS.some((t) => t.id === tabParam)) {
        setActiveTab(tabParam as SettingsTabId);
      }
    }
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, modelsRes] = await Promise.all([
        fetch("/api/settings"),
        fetch("/api/models"),
      ]);
      if (settingsRes.ok) {
        const data = await settingsRes.json();
        if (data.user) setUser(data.user);
        if (data.preferences) {
          const prefs: UserPreferenceDTO = { ...DEFAULT_PREFS, ...data.preferences };
          setPreferences(prefs);
          if (prefs.theme) setTheme(prefs.theme);
          if (prefs.fontSize) setFontSize(prefs.fontSize);
          if (typeof prefs.reducedMotion === "boolean") {
            setReducedMotion(prefs.reducedMotion);
          }
        }
      }
      if (modelsRes.ok) {
        const mData = await modelsRes.json();
        setModels(Array.isArray(mData) ? mData : mData.models ?? []);
      }
    } catch {
      toast("Failed to load settings", "error");
    } finally {
      setLoading(false);
    }
  }, [toast, setTheme, setFontSize, setReducedMotion]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleUpdatePreferences = async (patch: Partial<UserPreferenceDTO>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        toast(data?.error || "Could not save setting", "error");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (data.preferences) {
        setPreferences((prev) => ({ ...prev, ...data.preferences }));
      }
    } catch {
      toast("Network error saving setting", "error");
    }
  };

  return (
    <div
      tabIndex={0}
      className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden focus:outline-none"
      data-scroll-container="settings"
    >
      <div className="w-full px-4 py-6 sm:px-6 md:px-10 md:py-10 max-w-4xl mx-auto space-y-7">
      {/* Header */}
      <div className="space-y-1">
        <h1 className="text-2xl md:text-[28px] font-medium tracking-[-0.02em] text-[var(--text-primary)]">
          Settings
        </h1>
      </div>

      {/* Clean Underline Tab Bar */}
      <div className="border-b border-[var(--border-subtle)] overflow-x-auto">
        <nav className="flex items-center gap-6 min-w-max" aria-label="Settings sections">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "relative pb-3 text-sm font-medium transition-colors whitespace-nowrap",
                  active
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                )}
              >
                {tab.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[var(--accent)]" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-muted)]">
          <AsterLoadingSpinner size={26} />
          <span>Loading settings...</span>
        </div>
      ) : (
        <div className="pb-10">
          {activeTab === "profile" && (
            <ProfileTab user={user} onUserUpdated={setUser} />
          )}
          {activeTab === "appearance" && (
            <AppearanceTab
              preferences={preferences}
              onUpdatePreferences={handleUpdatePreferences}
            />
          )}
          {activeTab === "personalization" && (
            <PersonalizationTab
              preferences={preferences}
              models={models}
              onUpdatePreferences={handleUpdatePreferences}
            />
          )}
          {activeTab === "memory" && (
            <MemoryTab
              preferences={preferences}
              onUpdatePreferences={handleUpdatePreferences}
            />
          )}
          {activeTab === "privacy" && (
            <PrivacySecurityTab
              preferences={preferences}
              onUpdatePreferences={handleUpdatePreferences}
            />
          )}
          {activeTab === "data" && <DataControlsTab />}
        </div>
      )}
      </div>
    </div>
  );
}
