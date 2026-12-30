"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import {
  OverviewTab,
  type AdminOverviewData,
} from "@/components/admin/OverviewTab";
import { ModelsTab } from "@/components/admin/ModelsTab";
import { ProvidersTab } from "@/components/admin/ProvidersTab";
import { UsersTab } from "@/components/admin/UsersTab";
import { SystemTab } from "@/components/admin/SystemTab";
import { VoiceEngineTab } from "@/components/admin/VoiceEngineTab";

type AdminTabId = "overview" | "models" | "providers" | "voice" | "users" | "system";

const TABS: Array<{ id: AdminTabId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "models", label: "Models" },
  { id: "providers", label: "Providers" },
  { id: "voice", label: "Voice Engine" },
  { id: "users", label: "Users" },
  { id: "system", label: "System" },
];

const EMPTY_OVERVIEW: AdminOverviewData = {
  totalTokens30d: 0,
  activeUsers30d: 0,
  totalChats30d: 0,
  configuredModels: 0,
  avgLatencyMs: 0,
  successRate: 100,
  totalRequests30d: 0,
  recentErrors: [],
  perModelUsage: [],
};

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<AdminTabId>("overview");
  const [overview, setOverview] = useState<AdminOverviewData>(EMPTY_OVERVIEW);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam && TABS.some((t) => t.id === tabParam)) {
        setActiveTab(tabParam as AdminTabId);
      }
    }
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/overview");
      if (res.status === 403 || res.status === 401) {
        setForbidden(true);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setOverview({ ...EMPTY_OVERVIEW, ...(data.overview ?? data) });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-muted)]">
        <AsterLoadingSpinner size={28} />
        <span>Loading management console...</span>
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex items-center justify-center px-6 py-10">
        <div className="max-w-md w-full rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-500/10 text-[var(--status-error)] mx-auto flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-medium text-[var(--text-primary)]">
              Administrator access required
            </h1>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This area is restricted to workspace administrators. Contact an admin if you need access to provider, model, or system controls.
            </p>
          </div>
          <Link
            href="/chat"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to workspace
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden focus:outline-none"
      data-scroll-container="admin"
    >
      <div className="w-full px-4 py-6 sm:px-6 md:px-10 md:py-10 max-w-6xl mx-auto space-y-7">
      {/* Header */}
      <div className="space-y-1.5">
        <h1 className="text-2xl md:text-[28px] font-medium tracking-[-0.02em] text-[var(--text-primary)]">
          Management
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Configure models, monitor usage, and manage your Aster workspace.
        </p>
      </div>

      {/* Underline Tab Bar */}
      <div className="border-b border-[var(--border-subtle)] overflow-x-auto">
        <nav className="flex items-center gap-6 min-w-max" aria-label="Management sections">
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

      {/* Active Tab */}
      <div className="pb-10">
        {activeTab === "overview" && <OverviewTab data={overview} />}
        {activeTab === "models" && <ModelsTab onChanged={loadOverview} />}
        {activeTab === "providers" && <ProvidersTab onChanged={loadOverview} />}
        {activeTab === "voice" && <VoiceEngineTab />}
        {activeTab === "users" && <UsersTab />}
        {activeTab === "system" && <SystemTab />}
      </div>
      </div>
    </div>
  );
}
