"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Brain,
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  Briefcase,
  Sliders,
  Code2,
  Target,
  Sparkles,
  X,
} from "lucide-react";
import type { MemoryDTO, UserPreferenceDTO } from "@/types/aster";
import { cn, formatRelativeDate } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";

interface MemoryTabProps {
  preferences: UserPreferenceDTO;
  onUpdatePreferences: (patch: Partial<UserPreferenceDTO>) => Promise<void>;
}

const CATEGORIES = [
  { id: "general", label: "General", icon: Sparkles },
  { id: "work", label: "Work", icon: Briefcase },
  { id: "preference", label: "Preference", icon: Sliders },
  { id: "technical", label: "Technical", icon: Code2 },
  { id: "goal", label: "Goal", icon: Target },
] as const;

export function MemoryTab({ preferences, onUpdatePreferences }: MemoryTabProps) {
  const { toast } = useToast();
  const [memories, setMemories] = useState<MemoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryDTO | null>(null);
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("general");
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const loadMemories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/memories");
      if (res.ok) {
        const data = await res.json();
        setMemories(Array.isArray(data) ? data : data.memories ?? []);
      }
    } catch {
      toast("Failed to load memories", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  useEffect(() => {
    const close = () => setOpenMenuId(null);
    if (openMenuId) {
      window.addEventListener("click", close);
      return () => window.removeEventListener("click", close);
    }
  }, [openMenuId]);

  const handleToggleMemory = async () => {
    const next = !preferences.memoryEnabled;
    await onUpdatePreferences({ memoryEnabled: next });
    toast(next ? "Memory enabled" : "Memory paused", "info");
  };

  const openAddModal = () => {
    setEditingMemory(null);
    setContent("");
    setCategory("general");
    setModalOpen(true);
  };

  const openEditModal = (mem: MemoryDTO) => {
    setOpenMenuId(null);
    setEditingMemory(mem);
    setContent(mem.content);
    setCategory(mem.category || "general");
    setModalOpen(true);
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSaving(true);
    try {
      if (editingMemory) {
        const res = await fetch(`/api/memories/${editingMemory.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: content.trim(), category }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error);
        const updated: MemoryDTO = data.memory ?? {
          ...editingMemory,
          content: content.trim(),
          category,
        };
        setMemories((prev) =>
          prev.map((m) => (m.id === editingMemory.id ? updated : m))
        );
        toast("Memory updated", "success");
      } else {
        const res = await fetch("/api/memories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: content.trim(), category }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error);
        const created: MemoryDTO = data.memory ?? data;
        setMemories((prev) => [created, ...prev]);
        toast("Memory saved", "success");
      }
      setModalOpen(false);
    } catch {
      toast("Could not save memory", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    setOpenMenuId(null);
    try {
      const res = await fetch(`/api/memories/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setMemories((prev) => prev.filter((m) => m.id !== id));
      toast("Memory deleted", "success");
    } catch {
      toast("Could not delete memory", "error");
    }
  };

  const handleClearAll = async () => {
    try {
      const res = await fetch("/api/memories", { method: "DELETE" });
      if (!res.ok) throw new Error();
      setMemories([]);
      setConfirmClear(false);
      toast("All memories cleared", "success");
    } catch {
      toast("Could not clear memories", "error");
    }
  };

  const getCategoryIcon = (cat: string) => {
    const found = CATEGORIES.find((c) => c.id === cat) ?? CATEGORIES[0];
    const Icon = found.icon;
    return <Icon className="w-4 h-4 text-[var(--accent)]" />;
  };

  return (
    <div className="space-y-6">
      {/* Top Toggle Card */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-colors p-4 sm:p-6 flex items-start justify-between gap-4 sm:gap-5">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-muted)] text-[var(--accent)] flex items-center justify-center shrink-0 mt-0.5">
            <Brain className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2 className="text-[15px] font-medium text-[var(--text-primary)]">
              Memory
            </h2>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-xl">
              Let Aster remember helpful information across your chats to personalize responses. Temporary chats never read or save memories.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-label="Toggle Memory"
          aria-checked={preferences.memoryEnabled}
          onClick={handleToggleMemory}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors mt-1",
            preferences.memoryEnabled
              ? "bg-[var(--accent)]"
              : "bg-[var(--bg-elevated)] border border-[var(--border-default)]"
          )}
        >
          <span
            className={cn(
              "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transform transition-transform mt-0.5",
              preferences.memoryEnabled ? "translate-x-5" : "translate-x-0.5"
            )}
          />
        </button>
      </div>

      {/* Saved Memories Section */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-[var(--text-primary)]">
              Saved memories
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {memories.length} {memories.length === 1 ? "item" : "items"} stored
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {memories.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs text-[var(--status-error)] hover:bg-red-500/10 border border-red-500/25 transition-colors"
              >
                Clear all memories
              </button>
            )}
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] text-xs font-medium transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add memory
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-14 flex items-center justify-center">
            <AsterLoadingSpinner size={22} />
          </div>
        ) : memories.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No saved memories yet
            </p>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
              Add facts, preferences, or context you want Aster to keep in mind across conversations.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {memories.map((mem) => (
              <div
                key={mem.id}
                className="px-4 sm:px-6 py-4 flex items-start justify-between gap-3 sm:gap-4 hover:bg-[var(--bg-hover)] transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[var(--bg-elevated)] flex items-center justify-center shrink-0 mt-0.5">
                    {getCategoryIcon(mem.category)}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm text-[var(--text-primary)] leading-relaxed break-words">
                      {mem.content}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="capitalize text-[var(--text-secondary)]">
                        {mem.category}
                      </span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-muted)]">
                        {formatRelativeDate(mem.updatedAt || mem.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuId(openMenuId === mem.id ? null : mem.id);
                    }}
                    className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                    aria-label="Memory actions"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {openMenuId === mem.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 mt-1 w-36 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1.5 z-30"
                    >
                      <button
                        type="button"
                        onClick={() => openEditModal(mem)}
                        className="w-full px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteMemory(mem.id)}
                        className="w-full px-3 py-2 text-left text-xs text-[var(--status-error)] hover:bg-red-500/10 flex items-center gap-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Memory Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSaveMemory}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-elevated)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-medium text-[var(--text-primary)]">
                {editingMemory ? "Edit memory" : "Add memory"}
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

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Category
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={cn(
                      "min-h-[32px] px-3 py-1 rounded-lg text-xs border transition-colors",
                      category === c.id
                        ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Memory details
              </label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={3}
                autoFocus
                placeholder="e.g. Prefers TypeScript examples with strict null checks."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[38px] px-3.5 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !content.trim()}
                className="min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {saving ? "Saving..." : editingMemory ? "Update" : "Save memory"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clear All Confirmation Modal */}
      {confirmClear && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setConfirmClear(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 sm:p-6 space-y-4 shadow-[var(--shadow-elevated)]"
          >
            <h3 className="text-base font-medium text-[var(--text-primary)]">
              Clear all saved memories?
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This will permanently remove all {memories.length} saved memories from your account. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[38px] px-3.5 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium bg-red-500/90 hover:bg-red-500 text-white"
              >
                Clear all memories
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
