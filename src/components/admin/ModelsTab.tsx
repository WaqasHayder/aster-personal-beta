"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  Star,
  Power,
  X,
  MessageSquare,
  Image as ImageIcon,
  Zap,
  Brain,
  Eye,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import type { AdminProviderDTO } from "./ProvidersTab";

interface AdminModelItem {
  id: string;
  providerId: string;
  providerName?: string;
  providerSlug?: string;
  providerEnabled?: boolean;
  providerVerified?: boolean;
  isAvailable?: boolean;
  modelKey: string;
  displayName: string;
  description: string;
  contextWindow: number;
  supportsStreaming: boolean;
  supportsReasoning: boolean;
  supportsVision: boolean;
  supportsImageGen: boolean;
  supportsTools: boolean;
  isEnabled: boolean;
  isDefault: boolean;
  provider?: {
    id: string;
    name: string;
    slug: string;
    isEnabled: boolean;
    isVerified: boolean;
  };
  usageCount?: number;
  totalTokens?: number;
}

type RoleFilter = "all" | "chat" | "image";

export function ModelsTab({ onChanged }: { onChanged?: () => void }) {
  const { toast } = useToast();
  const [models, setModels] = useState<AdminModelItem[]>([]);
  const [providers, setProviders] = useState<AdminProviderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminModelItem | null>(null);
  const [providerId, setProviderId] = useState("");
  const [modelKey, setModelKey] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");
  const [contextWindow, setContextWindow] = useState(128000);
  const [supportsStreaming, setSupportsStreaming] = useState(true);
  const [supportsReasoning, setSupportsReasoning] = useState(false);
  const [supportsVision, setSupportsVision] = useState(false);
  const [supportsImageGen, setSupportsImageGen] = useState(false);
  const [supportsTools, setSupportsTools] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, pRes] = await Promise.all([
        fetch("/api/admin/models"),
        fetch("/api/admin/providers"),
      ]);
      if (mRes.ok) {
        const mData = await mRes.json();
        setModels(Array.isArray(mData) ? mData : mData.models ?? []);
      }
      if (pRes.ok) {
        const pData = await pRes.json();
        setProviders(Array.isArray(pData) ? pData : pData.providers ?? []);
      }
    } catch {
      toast("Failed to load models", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const close = () => setOpenMenuId(null);
    if (openMenuId) {
      window.addEventListener("click", close);
      return () => window.removeEventListener("click", close);
    }
  }, [openMenuId]);

  const counts = useMemo(() => {
    const imageGen = models.filter((m) => m.supportsImageGen).length;
    const chat = models.filter((m) => !m.supportsImageGen).length;
    return { all: models.length, chat, imageGen };
  }, [models]);

  const filteredModels = useMemo(() => {
    if (roleFilter === "image") return models.filter((m) => m.supportsImageGen);
    if (roleFilter === "chat") return models.filter((m) => !m.supportsImageGen);
    return models;
  }, [models, roleFilter]);

  const openAdd = () => {
    setEditing(null);
    setProviderId(providers[0]?.id ?? "");
    setModelKey("");
    setDisplayName("");
    setDescription("");
    setContextWindow(128000);
    setSupportsStreaming(true);
    setSupportsReasoning(false);
    setSupportsVision(false);
    setSupportsImageGen(false);
    setSupportsTools(false);
    setIsDefault(false);
    setIsEnabled(true);
    setModalOpen(true);
  };

  const openEdit = (m: AdminModelItem) => {
    setOpenMenuId(null);
    setEditing(m);
    setProviderId(m.providerId);
    setModelKey(m.modelKey);
    setDisplayName(m.displayName);
    setDescription(m.description || "");
    setContextWindow(m.contextWindow || 128000);
    setSupportsStreaming(m.supportsStreaming);
    setSupportsReasoning(m.supportsReasoning);
    setSupportsVision(m.supportsVision);
    setSupportsImageGen(m.supportsImageGen);
    setSupportsTools(m.supportsTools);
    setIsDefault(m.isDefault);
    setIsEnabled(m.isEnabled);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!providerId || !modelKey.trim() || !displayName.trim()) {
      toast("Provider, model key, and display name are required", "error");
      return;
    }
    setSaving(true);
    try {
      const url = editing ? `/api/admin/models/${editing.id}` : "/api/admin/models";
      const method = editing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId,
          modelKey: modelKey.trim(),
          displayName: displayName.trim(),
          description: description.trim(),
          contextWindow: Number(contextWindow) || 128000,
          supportsStreaming,
          supportsReasoning,
          supportsVision,
          supportsImageGen,
          supportsTools,
          isDefault,
          isEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data?.error || "Could not save model", "error");
        return;
      }
      setModalOpen(false);
      toast(editing ? "Model updated" : "Model added", "success");
      await loadData();
      onChanged?.();
    } catch {
      toast("Network error saving model", "error");
    } finally {
      setSaving(false);
    }
  };

  const handlePatch = async (id: string, patch: Record<string, unknown>, label: string) => {
    setOpenMenuId(null);
    try {
      const res = await fetch(`/api/admin/models/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error();
      toast(label, "success");
      await loadData();
      onChanged?.();
    } catch {
      toast("Could not update model", "error");
    }
  };

  const handleDelete = async (m: AdminModelItem) => {
    setOpenMenuId(null);
    if (!confirm(`Delete model "${m.displayName}"?`)) return;
    try {
      const res = await fetch(`/api/admin/models/${m.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setModels((prev) => prev.filter((item) => item.id !== m.id));
      toast("Model deleted", "success");
      onChanged?.();
    } catch {
      toast("Failed to delete model", "error");
    }
  };

  const getCapabilities = (m: AdminModelItem) => {
    const caps: Array<{
      key: string;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      tone: string;
    }> = [];
    if (m.supportsStreaming) {
      caps.push({
        key: "streaming",
        label: "Streaming",
        icon: Zap,
        tone: "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
      });
    }
    if (m.supportsReasoning) {
      caps.push({
        key: "reasoning",
        label: "Reasoning",
        icon: Brain,
        tone: "bg-sky-500/12 text-[var(--status-info)] border-sky-500/25",
      });
    }
    if (m.supportsVision) {
      caps.push({
        key: "vision",
        label: "Vision",
        icon: Eye,
        tone: "bg-emerald-500/12 text-[var(--status-success)] border-emerald-500/25",
      });
    }
    if (m.supportsImageGen) {
      caps.push({
        key: "imageGen",
        label: "Image Gen",
        icon: ImageIcon,
        tone: "bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--border-strong)]",
      });
    }
    if (m.supportsTools) {
      caps.push({
        key: "tools",
        label: "Tools",
        icon: Wrench,
        tone: "bg-amber-500/12 text-[var(--status-warning)] border-amber-500/25",
      });
    }
    return caps;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">Models</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Only enabled models belonging to verified providers are available to workspace users.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          disabled={providers.length === 0}
          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-xs font-medium transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Add model
        </button>
      </div>

      {/* Role Filter Bar (Chat vs Image Generation) */}
      {!loading && models.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            {(
              [
                { id: "all", label: "All models", count: counts.all },
                { id: "chat", label: "Chat", count: counts.chat },
                { id: "image", label: "Image Generation", count: counts.imageGen },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5",
                  roleFilter === tab.id
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {tab.label}
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-main)] text-[var(--text-secondary)]">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {counts.chat} chat · {counts.imageGen} image generation
          </p>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <AsterLoadingSpinner size={24} />
        </div>
      ) : models.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] py-14 px-6 text-center space-y-2">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No models configured
          </p>
          <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
            Add a model manually or test an OpenAI/Ollama provider in the Providers tab to import discovered models in one click.
          </p>
        </div>
      ) : filteredModels.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] py-12 px-6 text-center space-y-1.5">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No {roleFilter === "image" ? "image generation" : "chat"} models configured
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            {roleFilter === "image"
              ? "Add a model with Image Gen enabled (e.g. gpt-image-1 or dall-e-3) to power Image Studio."
              : "Add or import a chat model from a verified provider."}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-visible">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="py-3.5 px-5 font-medium">Model</th>
                  <th className="py-3.5 px-4 font-medium">Mode</th>
                  <th className="py-3.5 px-4 font-medium">Status</th>
                  <th className="py-3.5 px-4 font-medium">Provider</th>
                  <th className="py-3.5 px-4 font-medium">Capabilities</th>
                  <th className="py-3.5 px-4 font-medium text-right">Usage</th>
                  <th className="py-3.5 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {filteredModels.map((m) => {
                  const providerEnabled = m.provider?.isEnabled ?? m.providerEnabled ?? false;
                  const providerVerified = m.provider?.isVerified ?? m.providerVerified ?? false;
                  const providerReady = m.isAvailable ?? (m.isEnabled && providerEnabled && providerVerified);
                  const providerName = m.provider?.name || m.providerName || "—";

                  const statusLabel = !m.isEnabled
                    ? "Disabled"
                    : providerReady
                      ? "Active"
                      : "Provider unverified";
                  const caps = getCapabilities(m);

                  return (
                    <tr key={m.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-[var(--text-primary)]">
                            {m.displayName}
                          </span>
                          {m.isDefault && (
                            <span className="px-1.5 py-0.5 rounded-md bg-[var(--accent-muted)] text-[var(--accent)] text-[10px] font-medium">
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">
                          {m.modelKey}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {m.supportsImageGen ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-muted)] text-[var(--accent)] border border-[var(--border-strong)]/60 text-[11px] font-medium">
                            <ImageIcon className="w-3 h-3" />
                            Image Gen
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-[11px] font-medium">
                            <MessageSquare className="w-3 h-3 text-[var(--accent)]" />
                            Chat
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium",
                            statusLabel === "Active"
                              ? "bg-emerald-500/15 text-[var(--status-success)]"
                              : statusLabel === "Disabled"
                                ? "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                                : "bg-amber-500/15 text-[var(--status-warning)]"
                          )}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--text-secondary)] whitespace-nowrap">
                        {providerName}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {caps.length === 0 ? (
                            <span className="text-[11px] text-[var(--text-muted)]">—</span>
                          ) : (
                            caps.map((cap) => {
                              const CapIcon = cap.icon;
                              return (
                                <span
                                  key={cap.key}
                                  className={cn(
                                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium",
                                    cap.tone
                                  )}
                                >
                                  <CapIcon className="w-2.5 h-2.5" />
                                  {cap.label}
                                </span>
                              );
                            })
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-[var(--text-secondary)] whitespace-nowrap">
                        {m.usageCount !== undefined
                          ? `${m.usageCount} req`
                          : m.totalTokens !== undefined
                            ? `${m.totalTokens.toLocaleString()} tok`
                            : "0 req"}
                      </td>
                      <td className="py-3.5 px-5 text-right relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(openMenuId === m.id ? null : m.id);
                          }}
                          className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                          aria-label={`Actions for ${m.displayName}`}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                        {openMenuId === m.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-5 mt-1 w-44 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1.5 z-30 text-left"
                          >
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="w-full px-3 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                              Edit model
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handlePatch(
                                  m.id,
                                  { isEnabled: !m.isEnabled },
                                  m.isEnabled ? "Model disabled" : "Model enabled"
                                )
                              }
                              className="w-full px-3 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                            >
                              <Power className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                              {m.isEnabled ? "Disable" : "Enable"}
                            </button>
                            {!m.isDefault && (
                              <button
                                type="button"
                                onClick={() =>
                                  handlePatch(
                                    m.id,
                                    { isDefault: true },
                                    `${m.displayName} set as default`
                                  )
                                }
                                className="w-full px-3 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                              >
                                <Star className="w-3.5 h-3.5 text-[var(--accent)]" />
                                Set as default
                              </button>
                            )}
                            <div className="my-1 border-t border-[var(--border-subtle)]" />
                            <button
                              type="button"
                              onClick={() => handleDelete(m)}
                              className="w-full px-3 py-2 text-xs text-[var(--status-error)] hover:bg-red-500/10 flex items-center gap-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete model
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Model Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)]">
              <h3 className="text-base font-medium text-[var(--text-primary)]">
                {editing ? "Edit model" : "Add model"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Provider
                </label>
                <select
                  value={providerId}
                  onChange={(e) => setProviderId(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.type})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Model key
                  </label>
                  <input
                    type="text"
                    value={modelKey}
                    onChange={(e) => setModelKey(e.target.value)}
                    placeholder="e.g. gpt-4o"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Display name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. GPT-4o"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Description
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Fast multimodal flagship model"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Context window
                  </label>
                  <input
                    type="number"
                    min={1024}
                    step={1024}
                    value={contextWindow}
                    onChange={(e) => setContextWindow(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Capabilities &amp; routing mode
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {[
                    { label: "Streaming", value: supportsStreaming, set: setSupportsStreaming },
                    { label: "Reasoning", value: supportsReasoning, set: setSupportsReasoning },
                    { label: "Vision", value: supportsVision, set: setSupportsVision },
                    { label: "Image Gen", value: supportsImageGen, set: setSupportsImageGen },
                    { label: "Tools", value: supportsTools, set: setSupportsTools },
                    { label: "Default model", value: isDefault, set: setIsDefault },
                  ].map((item) => (
                    <label
                      key={item.label}
                      className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] cursor-pointer text-xs text-[var(--text-primary)] transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={item.value}
                        onChange={(e) => item.set(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      {item.label}
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Models with <span className="text-[var(--text-primary)] font-medium">Image Gen</span> checked power Image Studio; all other enabled models power Chat.
                </p>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                Enabled for workspace users
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[38px] px-4 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {saving ? "Saving..." : editing ? "Save changes" : "Add model"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
