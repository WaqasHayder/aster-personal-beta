"use client";

import React from "react";
import {
  Activity,
  Users,
  MessageSquare,
  Cpu,
  Clock,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { formatRelativeDate } from "@/lib/utils";

export interface AdminOverviewData {
  totalTokens30d: number;
  activeUsers30d: number;
  totalChats30d: number;
  configuredModels: number;
  avgLatencyMs: number;
  successRate: number;
  totalRequests30d?: number;
  recentErrors: Array<{
    id: string;
    modelName: string;
    providerSlug: string;
    requestType: string;
    errorMessage: string | null;
    createdAt: string;
  }>;
  perModelUsage: Array<{
    modelName: string;
    providerSlug?: string;
    requests: number;
    totalTokens: number;
    avgLatencyMs?: number;
  }>;
}

function formatCompactNumber(num: number): string {
  if (!Number.isFinite(num)) return "0";
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function OverviewTab({ data }: { data: AdminOverviewData }) {
  const stats = [
    {
      label: "Total usage (30d)",
      value: `${formatCompactNumber(data.totalTokens30d ?? 0)} tokens`,
      icon: Activity,
    },
    {
      label: "Active users (30d)",
      value: formatCompactNumber(data.activeUsers30d ?? 0),
      icon: Users,
    },
    {
      label: "Chats (30d)",
      value: formatCompactNumber(data.totalChats30d ?? 0),
      icon: MessageSquare,
    },
    {
      label: "Configured models",
      value: String(data.configuredModels ?? 0),
      icon: Cpu,
    },
  ];

  const successRatePct =
    typeof data.successRate === "number"
      ? data.successRate <= 1
        ? data.successRate * 100
        : data.successRate
      : 100;

  return (
    <div className="space-y-6">
      {/* 4 Primary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-colors p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-secondary)]">
                  {card.label}
                </span>
                <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                {card.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Latency & Success Rate */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-colors p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-[var(--text-secondary)]">
              Average response latency
            </p>
            <p className="text-xl font-medium text-[var(--text-primary)]">
              {data.avgLatencyMs ? `${Math.round(data.avgLatencyMs)} ms` : "—"}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[var(--bg-elevated)] text-[var(--status-info)] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-colors p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-[var(--text-secondary)]">
              Request success rate
            </p>
            <p className="text-xl font-medium text-[var(--text-primary)]">
              {data.totalRequests30d === 0
                ? "—"
                : `${successRatePct.toFixed(1)}%`}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-muted)] text-[var(--status-success)] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Per-Model Usage Breakdown */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Usage by model (last 30 days)
          </h2>
        </div>
        {!data.perModelUsage || data.perModelUsage.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-[var(--text-secondary)]">
            No model requests recorded yet. Usage metrics will appear automatically as chats run.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="py-3 px-5 font-medium">Model</th>
                  <th className="py-3 px-4 font-medium">Provider</th>
                  <th className="py-3 px-4 font-medium text-right">Requests</th>
                  <th className="py-3 px-5 font-medium text-right">Tokens</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {data.perModelUsage.map((row, idx) => (
                  <tr
                    key={`${row.modelName}-${idx}`}
                    className="hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <td className="py-3 px-5 text-[var(--text-primary)] font-medium">
                      {row.modelName}
                    </td>
                    <td className="py-3 px-4 text-[var(--text-secondary)]">
                      {row.providerSlug || "—"}
                    </td>
                    <td className="py-3 px-4 text-right text-[var(--text-secondary)]">
                      {row.requests.toLocaleString()}
                    </td>
                    <td className="py-3 px-5 text-right text-[var(--text-primary)] font-mono">
                      {row.totalTokens.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Operational Errors */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Recent operational errors
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            {data.recentErrors?.length ?? 0} recent
          </span>
        </div>

        {!data.recentErrors || data.recentErrors.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-[var(--text-secondary)]">
            No operational errors recorded. All systems operating cleanly.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="py-3 px-5 font-medium">Time</th>
                  <th className="py-3 px-4 font-medium">Provider / Model</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-5 font-medium">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {data.recentErrors.map((err) => (
                  <tr
                    key={err.id}
                    className="hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <td className="py-3 px-5 text-[var(--text-muted)] whitespace-nowrap">
                      {formatRelativeDate(err.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-[var(--text-primary)] whitespace-nowrap">
                      {err.providerSlug} · {err.modelName}
                    </td>
                    <td className="py-3 px-4 text-[var(--text-secondary)] capitalize">
                      {err.requestType}
                    </td>
                    <td className="py-3 px-5 text-[var(--status-error)]">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span className="line-clamp-2">
                          {err.errorMessage || "Unknown provider error"}
                        </span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
