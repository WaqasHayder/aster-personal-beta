"use client";

import React, { useEffect, useState } from "react";
import { X, Check } from "lucide-react";
import type { ProjectDTO } from "@/types/aster";
import { COVER_STYLES, getCoverGradient } from "./ProjectCover";
import { cn } from "@/lib/utils";

interface ProjectModalProps {
  open: boolean;
  project?: ProjectDTO | null;
  onClose: () => void;
  onSaved: (project: ProjectDTO) => void;
}

export function ProjectModal({ open, project, onClose, onSaved }: ProjectModalProps) {
  const isEditing = Boolean(project);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [coverStyle, setCoverStyle] = useState<string>("emerald-aurora");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(project?.name ?? "");
      setDescription(project?.description ?? "");
      setInstructions(project?.instructions ?? "");
      setCoverStyle(project?.coverStyle ?? "emerald-aurora");
      setError(null);
    }
  }, [open, project]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Project name is required.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const url = isEditing ? `/api/projects/${project!.id}` : "/api/projects";
      const method = isEditing ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          description: description.trim(),
          instructions: instructions.trim(),
          coverStyle,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to save project.");
        return;
      }
      const saved: ProjectDTO = data.project ?? data;
      onSaved(saved);
      onClose();
    } catch {
      setError("Network error while saving project.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-base font-medium text-[var(--text-primary)]">
            {isEditing ? "Edit project" : "New project"}
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-[var(--status-error)]">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Project name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Q3 Product Strategy"
              maxLength={100}
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of goals and scope"
              maxLength={240}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Project instructions <span className="text-[var(--text-muted)] font-normal">(optional)</span>
            </label>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={3}
              placeholder="Context, tone, or rules Aster should follow in every conversation inside this project..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] transition-colors resize-none"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Cover atmosphere
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {COVER_STYLES.map((cs) => {
                const selected = coverStyle === cs.id;
                return (
                  <button
                    type="button"
                    key={cs.id}
                    onClick={() => setCoverStyle(cs.id)}
                    className={cn(
                      "group relative rounded-xl overflow-hidden border text-left transition-all",
                      selected
                        ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                        : "border-[var(--border-subtle)] hover:border-[var(--border-default)]"
                    )}
                  >
                    <div className="h-12 w-full" style={getCoverGradient(cs.id)} />
                    <div className="px-2.5 py-1.5 bg-[var(--bg-elevated)] flex items-center justify-between gap-1">
                      <span className="text-[11px] text-[var(--text-primary)] truncate">
                        {cs.label}
                      </span>
                      {selected && <Check className="w-3 h-3 text-[var(--accent)] shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
            >
              {saving ? "Saving..." : isEditing ? "Save changes" : "Create project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
