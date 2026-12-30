"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  MoreHorizontal,
  MessageSquare,
  FileText,
  Archive,
  ArchiveRestore,
  Pencil,
  Trash2,
  FolderKanban,
  Download,
  Image as ImageIcon,
  FileCode2,
  File as FileIcon,
} from "lucide-react";
import type { ProjectDTO, StoredFileDTO } from "@/types/aster";
import { cn, formatBytes, formatRelativeDate } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import { ProjectCover } from "@/components/projects/ProjectCover";
import { ProjectModal } from "@/components/projects/ProjectModal";

export default function ProjectsPage() {
  const { toast } = useToast();
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [recentFiles, setRecentFiles] = useState<StoredFileDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"active" | "archived">("active");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectDTO | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deletingProject, setDeletingProject] = useState<ProjectDTO | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, filesRes] = await Promise.all([
        fetch("/api/projects?includeArchived=true"),
        fetch("/api/files?limit=12"),
      ]);
      if (projRes.ok) {
        const pData = await projRes.json();
        setProjects(Array.isArray(pData) ? pData : pData.projects ?? []);
      }
      if (filesRes.ok) {
        const fData = await filesRes.json();
        setRecentFiles(Array.isArray(fData) ? fData : fData.files ?? []);
      }
    } catch {
      toast("Failed to load projects", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const closeMenu = () => setOpenMenuId(null);
    if (openMenuId) {
      window.addEventListener("click", closeMenu);
      return () => window.removeEventListener("click", closeMenu);
    }
  }, [openMenuId]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesTab = filter === "archived" ? p.isArchived : !p.isArchived;
      if (!matchesTab) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q)
      );
    });
  }, [projects, search, filter]);

  const handleToggleArchive = async (project: ProjectDTO) => {
    setOpenMenuId(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: !project.isArchived }),
      });
      if (!res.ok) throw new Error();
      setProjects((prev) =>
        prev.map((p) =>
          p.id === project.id ? { ...p, isArchived: !project.isArchived } : p
        )
      );
      toast(
        project.isArchived ? "Project restored to Active" : "Project archived",
        "success"
      );
    } catch {
      toast("Could not update project", "error");
    }
  };

  const handleDelete = async (project: ProjectDTO) => {
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
      setDeletingProject(null);
      toast("Project deleted", "success");
    } catch {
      toast("Could not delete project", "error");
    }
  };

  const getFileIcon = (kind: string, mimeType: string) => {
    if (kind === "image" || kind === "generated_image" || mimeType.startsWith("image/")) {
      return <ImageIcon className="w-4 h-4 text-[var(--accent)] shrink-0" />;
    }
    if (kind === "code") {
      return <FileCode2 className="w-4 h-4 text-[var(--status-info)] shrink-0" />;
    }
    if (kind === "document") {
      return <FileText className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />;
    }
    return <FileIcon className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />;
  };

  return (
    <div
      tabIndex={0}
      className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden focus:outline-none"
      data-scroll-container="projects"
    >
      <div className="w-full px-4 py-6 sm:px-6 md:px-10 md:py-10 max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl md:text-[28px] font-medium tracking-[-0.02em] text-[var(--text-primary)]">
            Projects
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Organize your work, keep context, and move ideas forward.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingProject(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] text-sm font-medium transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
          New project
        </button>
      </div>

      {/* Controls: Search + Active/Archived */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="w-full min-h-[42px] pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
          />
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start">
          {(["active", "archived"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={cn(
                "min-h-[34px] px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors",
                filter === tab
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Projects Grid */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-secondary)]">
          <AsterLoadingSpinner size={26} />
          <span>Loading projects...</span>
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] py-14 px-6 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent-muted)] text-[var(--accent)] mx-auto flex items-center justify-center">
            <FolderKanban className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {search
                ? "No matching projects"
                : filter === "archived"
                  ? "No archived projects"
                  : "Create your first project"}
            </p>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
              {search
                ? "Try a different search term or switch between Active and Archived."
                : "Group related conversations, instructions, files, and artifacts in one dedicated workspace."}
            </p>
          </div>
          {!search && filter === "active" && (
            <button
              type="button"
              onClick={() => {
                setEditingProject(null);
                setModalOpen(true);
              }}
              className="mt-2 inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] text-xs font-medium transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New project
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProjects.map((project) => (
            <div
              key={project.id}
              className="group relative rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] hover:shadow-[var(--shadow-subtle)] transition-all overflow-hidden flex flex-col"
            >
              <Link href={`/projects/${project.id}`} className="block">
                <ProjectCover style={project.coverStyle} className="h-28 w-full">
                  <div className="h-full w-full p-4 flex items-end justify-between">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-black/45 backdrop-blur-md text-white border border-white/15">
                      {project.isArchived ? "Archived" : "Active"}
                    </span>
                  </div>
                </ProjectCover>
              </Link>

              {/* Context menu trigger */}
              <div className="absolute top-3 right-3 z-20">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpenMenuId(openMenuId === project.id ? null : project.id);
                  }}
                  className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg bg-black/45 backdrop-blur-md text-white/90 hover:text-white hover:bg-black/65 transition-colors border border-white/15"
                  aria-label="Project options"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>

                {openMenuId === project.id && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 mt-1.5 w-44 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1.5 z-30"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        setEditingProject(project);
                        setModalOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                      Rename &amp; edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleArchive(project)}
                      className="w-full px-3.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                    >
                      {project.isArchived ? (
                        <>
                          <ArchiveRestore className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          Unarchive
                        </>
                      ) : (
                        <>
                          <Archive className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          Archive
                        </>
                      )}
                    </button>
                    <div className="my-1 border-t border-[var(--border-subtle)]" />
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        setDeletingProject(project);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs text-[var(--status-error)] hover:bg-red-500/10 flex items-center gap-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete project
                    </button>
                  </div>
                )}
              </div>

              <Link
                href={`/projects/${project.id}`}
                className="flex-1 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <h3 className="text-[15px] font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors line-clamp-1">
                    {project.name}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                    {project.description || "No description added yet."}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] pt-3 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-3.5">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      {project._count?.conversations ?? 0}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                      {project._count?.files ?? 0}
                    </span>
                  </div>
                  <span className="text-[var(--text-muted)]">
                    {formatRelativeDate(project.updatedAt)}
                  </span>
                </div>
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* Recent Files Table */}
      <section className="space-y-3.5 pt-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-[var(--text-primary)]">
            Recent files
          </h2>
          <Link
            href="/library"
            className="text-xs text-[var(--accent)] hover:underline underline-offset-4"
          >
            View all in Library
          </Link>
        </div>

        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
          {recentFiles.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-[var(--text-secondary)]">
              No files uploaded yet. Upload files inside a project or in your Library.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                    <th className="py-3 px-5 font-medium">Name</th>
                    <th className="py-3 px-4 font-medium">Project</th>
                    <th className="py-3 px-4 font-medium">Size</th>
                    <th className="py-3 px-4 font-medium">Updated</th>
                    <th className="py-3 px-5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                  {recentFiles.slice(0, 8).map((file) => (
                    <tr
                      key={file.id}
                      className="hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {getFileIcon(file.kind, file.mimeType)}
                          <span className="text-[13px] text-[var(--text-primary)] truncate max-w-[260px]">
                            {file.name || file.originalName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {file.projectId ? (
                          <Link
                            href={`/projects/${file.projectId}`}
                            className="inline-flex items-center px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] hover:text-[var(--accent)] transition-colors"
                          >
                            {file.projectName || "Project"}
                          </Link>
                        ) : (
                          <span className="text-[var(--text-secondary)]">Personal</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {formatBytes(file.size)}
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-muted)] whitespace-nowrap">
                        {formatRelativeDate(file.updatedAt)}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <a
                          href={`/api/files/${file.id}?download=1`}
                          className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Create / Edit Modal */}
      <ProjectModal
        open={modalOpen}
        project={editingProject}
        onClose={() => setModalOpen(false)}
        onSaved={(saved) => {
          setProjects((prev) => {
            const exists = prev.some((p) => p.id === saved.id);
            return exists
              ? prev.map((p) => (p.id === saved.id ? { ...p, ...saved } : p))
              : [saved, ...prev];
          });
          toast(editingProject ? "Project updated" : "Project created", "success");
        }}
      />

      {/* Delete Confirmation Modal */}
      {deletingProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setDeletingProject(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 space-y-4 shadow-[var(--shadow-elevated)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-medium text-[var(--text-primary)]">
              Delete &ldquo;{deletingProject.name}&rdquo;?
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This removes the project and its instructions. Existing conversations and files will be preserved in your workspace without a project tag.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingProject(null)}
                className="min-h-[38px] px-3.5 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deletingProject)}
                className="min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium bg-red-500/90 hover:bg-red-500 text-white transition-colors"
              >
                Delete project
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
