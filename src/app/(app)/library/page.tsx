"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Upload,
  LayoutGrid,
  List,
  MoreHorizontal,
  Eye,
  Download,
  Pencil,
  FolderInput,
  Trash2,
  Image as ImageIcon,
  FileText,
  FileCode2,
  Sparkles,
  File as FileIcon,
  X,
} from "lucide-react";
import type { ArtifactDTO, ProjectDTO, StoredFileDTO } from "@/types/aster";
import { cn, formatBytes, formatRelativeDate } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import {
  FilePreviewModal,
  type PreviewItem,
} from "@/components/library/FilePreviewModal";

type FilterKind = "all" | "images" | "documents" | "code" | "artifacts";

type LibraryEntry =
  | { entryType: "file"; id: string; title: string; updatedAt: string; file: StoredFileDTO }
  | { entryType: "artifact"; id: string; title: string; updatedAt: string; artifact: ArtifactDTO };

export default function LibraryPage() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<StoredFileDTO[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKind>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewItem | null>(null);

  // Rename & Move modals
  const [renamingFile, setRenamingFile] = useState<StoredFileDTO | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [movingFile, setMovingFile] = useState<StoredFileDTO | null>(null);
  const [moveProjectId, setMoveProjectId] = useState<string>("");

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const [filesRes, artRes, projRes] = await Promise.all([
        fetch("/api/files"),
        fetch("/api/artifacts"),
        fetch("/api/projects"),
      ]);
      if (filesRes.ok) {
        const fData = await filesRes.json();
        setFiles(Array.isArray(fData) ? fData : fData.files ?? []);
      }
      if (artRes.ok) {
        const aData = await artRes.json();
        setArtifacts(Array.isArray(aData) ? aData : aData.artifacts ?? []);
      }
      if (projRes.ok) {
        const pData = await projRes.json();
        setProjects(Array.isArray(pData) ? pData : pData.projects ?? []);
      }
    } catch {
      toast("Failed to load library", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  useEffect(() => {
    const close = () => setOpenMenuId(null);
    if (openMenuId) {
      window.addEventListener("click", close);
      return () => window.removeEventListener("click", close);
    }
  }, [openMenuId]);

  const entries: LibraryEntry[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: LibraryEntry[] = [];

    if (filter !== "artifacts") {
      for (const file of files) {
        const isImg =
          file.kind === "image" ||
          file.kind === "generated_image" ||
          file.mimeType.startsWith("image/");
        const isCode = file.kind === "code";
        const isDoc = !isImg && !isCode;

        if (filter === "images" && !isImg) continue;
        if (filter === "code" && !isCode) continue;
        if (filter === "documents" && !isDoc) continue;

        const title = file.name || file.originalName;
        if (q && !title.toLowerCase().includes(q) && !file.mimeType.toLowerCase().includes(q)) {
          continue;
        }
        list.push({
          entryType: "file",
          id: `file-${file.id}`,
          title,
          updatedAt: file.updatedAt,
          file,
        });
      }
    }

    if (filter === "all" || filter === "artifacts") {
      for (const artifact of artifacts) {
        if (
          q &&
          !artifact.title.toLowerCase().includes(q) &&
          !artifact.kind.toLowerCase().includes(q) &&
          !artifact.language.toLowerCase().includes(q)
        ) {
          continue;
        }
        list.push({
          entryType: "artifact",
          id: `art-${artifact.id}`,
          title: artifact.title,
          updatedAt: artifact.updatedAt,
          artifact,
        });
      }
    }

    list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return list;
  }, [files, artifacts, filter, search]);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      for (const f of Array.from(fileList)) {
        const fd = new FormData();
        fd.append("file", f);
        const res = await fetch("/api/files", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast(data?.error || `Failed to upload ${f.name}`, "error");
        } else {
          const created: StoredFileDTO = data.file ?? data;
          setFiles((prev) => [created, ...prev]);
          toast(`Uploaded ${f.name}`, "success");
        }
      }
    } catch {
      toast("Upload failed", "error");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFile || !renameValue.trim()) return;
    try {
      const res = await fetch(`/api/files/${renamingFile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: renameValue.trim() }),
      });
      if (!res.ok) throw new Error();
      setFiles((prev) =>
        prev.map((f) =>
          f.id === renamingFile.id ? { ...f, name: renameValue.trim() } : f
        )
      );
      setRenamingFile(null);
      toast("File renamed", "success");
    } catch {
      toast("Could not rename file", "error");
    }
  };

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingFile) return;
    try {
      const targetId = moveProjectId || null;
      const res = await fetch(`/api/files/${movingFile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: targetId }),
      });
      if (!res.ok) throw new Error();
      const projName = projects.find((p) => p.id === targetId)?.name ?? null;
      setFiles((prev) =>
        prev.map((f) =>
          f.id === movingFile.id
            ? { ...f, projectId: targetId, projectName: projName }
            : f
        )
      );
      setMovingFile(null);
      toast(targetId ? `Moved to ${projName}` : "Removed from project", "success");
    } catch {
      toast("Could not move file", "error");
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    setOpenMenuId(null);
    try {
      const res = await fetch(`/api/files/${fileId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setFiles((prev) => prev.filter((f) => f.id !== fileId));
      toast("File deleted", "success");
    } catch {
      toast("Could not delete file", "error");
    }
  };

  const handleDeleteArtifact = async (artifactId: string) => {
    setOpenMenuId(null);
    try {
      const res = await fetch(`/api/artifacts/${artifactId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setArtifacts((prev) => prev.filter((a) => a.id !== artifactId));
      toast("Artifact deleted", "success");
    } catch {
      toast("Could not delete artifact", "error");
    }
  };

  const filterPills: Array<{ id: FilterKind; label: string }> = [
    { id: "all", label: "All" },
    { id: "images", label: "Images" },
    { id: "documents", label: "Documents" },
    { id: "code", label: "Code" },
    { id: "artifacts", label: "Artifacts" },
  ];

  const getFileBadgeIcon = (file: StoredFileDTO) => {
    if (file.kind === "image" || file.kind === "generated_image" || file.mimeType.startsWith("image/")) {
      return <ImageIcon className="w-4 h-4 text-[var(--accent)] shrink-0" />;
    }
    if (file.kind === "code") {
      return <FileCode2 className="w-4 h-4 text-[var(--status-info)] shrink-0" />;
    }
    if (file.kind === "document") {
      return <FileText className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />;
    }
    return <FileIcon className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />;
  };

  return (
    <div
      tabIndex={0}
      className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden focus:outline-none"
      data-scroll-container="library"
    >
      <div className="w-full px-4 py-6 sm:px-6 md:px-10 md:py-10 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl md:text-[28px] font-medium tracking-[-0.02em] text-[var(--text-primary)]">
            Library
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Your files, images, and code in one place.
          </p>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-sm font-medium transition-colors"
          >
            <Upload className="w-4 h-4" />
            {uploading ? "Uploading..." : "Upload file"}
          </button>
        </div>
      </div>

      {/* Full-width Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search library..."
          className="w-full min-h-[44px] pl-11 pr-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
        />
      </div>

      {/* Filter Pills + Grid/List Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {filterPills.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={cn(
                "min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors",
                filter === pill.id
                  ? "bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--border-strong)]"
                  : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-default)] hover:text-[var(--text-primary)]"
              )}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className={cn(
              "min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg transition-colors",
              viewMode === "grid"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
            aria-label="Grid view"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={cn(
              "min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg transition-colors",
              viewMode === "list"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
            aria-label="List view"
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-secondary)]">
          <AsterLoadingSpinner size={26} />
          <span>Loading library...</span>
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] py-16 px-6 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--bg-elevated)] text-[var(--accent)] mx-auto flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {search ? "No matching items" : "Your library is empty"}
            </p>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
              {search
                ? "Try adjusting your search query or switching category filters."
                : "Upload images, documents, or code files, or generate artifacts in chat."}
            </p>
          </div>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {entries.map((entry) => {
            if (entry.entryType === "artifact") {
              const art = entry.artifact;
              const latest = art.versions?.[art.versions.length - 1];
              return (
                <div
                  key={entry.id}
                  className="group relative rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] hover:shadow-[var(--shadow-subtle)] transition-all overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setPreview({ type: "artifact", item: art })}
                    className="h-36 w-full bg-[var(--bg-main)] border-b border-[var(--border-subtle)] p-4 text-left overflow-hidden relative"
                  >
                    <pre className="text-[11px] leading-relaxed font-mono text-[var(--text-secondary)] line-clamp-6 whitespace-pre-wrap break-all">
                      {latest?.content || `${art.kind} artifact`}
                    </pre>
                    <span className="absolute bottom-2.5 left-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--accent-muted)] text-[var(--accent)] text-[10px] font-medium">
                      <Sparkles className="w-3 h-3" />
                      {art.language || art.kind}
                    </span>
                  </button>

                  <div className="p-3.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setPreview({ type: "artifact", item: art })}
                        className="text-left text-[13px] font-medium text-[var(--text-primary)] hover:text-[var(--accent)] truncate block w-full"
                      >
                        {art.title}
                      </button>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                        Artifact · v{art.currentVersion}{" "}
                        <span className="text-[var(--text-muted)]">
                          · {formatRelativeDate(art.updatedAt)}
                        </span>
                      </p>
                    </div>

                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(openMenuId === entry.id ? null : entry.id);
                        }}
                        className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                        aria-label={`Actions for ${art.title}`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                      {openMenuId === entry.id && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 bottom-9 w-40 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1.5 z-30"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setPreview({ type: "artifact", item: art });
                            }}
                            className="w-full px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                          >
                            <Eye className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteArtifact(art.id)}
                            className="w-full px-3 py-2 text-left text-xs text-[var(--status-error)] hover:bg-red-500/10 flex items-center gap-2"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            }

            const file = entry.file;
            const isImg =
              file.kind === "image" ||
              file.kind === "generated_image" ||
              file.mimeType.startsWith("image/");

            return (
              <div
                key={entry.id}
                className="group relative rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] hover:shadow-[var(--shadow-subtle)] transition-all overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setPreview({ type: "file", item: file })}
                  className="h-36 w-full bg-[var(--bg-main)] border-b border-[var(--border-subtle)] flex items-center justify-center overflow-hidden relative"
                >
                  {isImg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/files/${file.id}`}
                      alt={file.name || file.originalName}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-[var(--text-secondary)]">
                      <div className="w-11 h-11 rounded-2xl bg-[var(--bg-elevated)] flex items-center justify-center">
                        {getFileBadgeIcon(file)}
                      </div>
                      <span className="text-[11px] uppercase tracking-wider font-medium">
                        {file.name.split(".").pop()?.slice(0, 6) || file.kind}
                      </span>
                    </div>
                  )}
                </button>

                <div className="p-3.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setPreview({ type: "file", item: file })}
                      className="text-left text-[13px] font-medium text-[var(--text-primary)] hover:text-[var(--accent)] truncate block w-full"
                    >
                      {file.name || file.originalName}
                    </button>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                      {formatBytes(file.size)}{" "}
                      <span className="text-[var(--text-muted)]">
                        · {formatRelativeDate(file.updatedAt)}
                      </span>
                      {file.projectName ? ` · ${file.projectName}` : ""}
                    </p>
                  </div>

                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuId(openMenuId === entry.id ? null : entry.id);
                      }}
                      className="min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                      aria-label={`Actions for ${file.name || file.originalName}`}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {openMenuId === entry.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-0 bottom-9 w-44 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1.5 z-30"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setPreview({ type: "file", item: file });
                          }}
                          className="w-full px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                        >
                          <Eye className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          Preview
                        </button>
                        <a
                          href={`/api/files/${file.id}?download=1`}
                          onClick={() => setOpenMenuId(null)}
                          className="w-full px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                        >
                          <Download className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          Download
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setRenamingFile(file);
                            setRenameValue(file.name || file.originalName);
                          }}
                          className="w-full px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            setMovingFile(file);
                            setMoveProjectId(file.projectId || "");
                          }}
                          className="w-full px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2"
                        >
                          <FolderInput className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                          Move to project
                        </button>
                        <div className="my-1 border-t border-[var(--border-subtle)]" />
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(file.id)}
                          className="w-full px-3 py-2 text-left text-xs text-[var(--status-error)] hover:bg-red-500/10 flex items-center gap-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* List View */
        <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
          <div className="divide-y divide-[var(--border-subtle)]">
            {entries.map((entry) => {
              const isArt = entry.entryType === "artifact";
              return (
                <div
                  key={entry.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() =>
                      isArt
                        ? setPreview({ type: "artifact", item: entry.artifact })
                        : setPreview({ type: "file", item: entry.file })
                    }
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    {isArt ? (
                      <Sparkles className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    ) : (
                      getFileBadgeIcon(entry.file)
                    )}
                    <div className="min-w-0">
                      <p className="text-sm text-[var(--text-primary)] truncate">
                        {entry.title}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {isArt
                          ? `Artifact · ${entry.artifact.language || entry.artifact.kind} · v${entry.artifact.currentVersion}`
                          : `${formatBytes(entry.file.size)} · ${entry.file.mimeType}`}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span className="text-xs text-[var(--text-muted)]">
                      {formatRelativeDate(entry.updatedAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          isArt
                            ? setPreview({ type: "artifact", item: entry.artifact })
                            : setPreview({ type: "file", item: entry.file })
                        }
                        className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                        title="Preview"
                        aria-label={`Preview ${entry.title}`}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {!isArt && (
                        <>
                          <a
                            href={`/api/files/${entry.file.id}?download=1`}
                            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                            title="Download"
                            aria-label={`Download ${entry.title}`}
                          >
                            <Download className="w-4 h-4" />
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFile(entry.file);
                              setRenameValue(entry.file.name || entry.file.originalName);
                            }}
                            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                            title="Rename"
                            aria-label={`Rename ${entry.title}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMovingFile(entry.file);
                              setMoveProjectId(entry.file.projectId || "");
                            }}
                            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                            title="Move to project"
                            aria-label={`Move ${entry.title} to project`}
                          >
                            <FolderInput className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          isArt
                            ? handleDeleteArtifact(entry.artifact.id)
                            : handleDeleteFile(entry.file.id)
                        }
                        className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:bg-red-500/10 transition-colors"
                        title="Delete"
                        aria-label={`Delete ${entry.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Preview Modal */}
      <FilePreviewModal preview={preview} onClose={() => setPreview(null)} />

      {/* Rename Modal */}
      {renamingFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setRenamingFile(null)}
        >
          <form
            onSubmit={handleRenameSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 space-y-4 shadow-[var(--shadow-elevated)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-medium text-[var(--text-primary)]">Rename file</h3>
              <button
                type="button"
                onClick={() => setRenamingFile(null)}
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenamingFile(null)}
                className="min-h-[38px] px-3.5 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                Save name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Move to Project Modal */}
      {movingFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setMovingFile(null)}
        >
          <form
            onSubmit={handleMoveSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 space-y-4 shadow-[var(--shadow-elevated)]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-medium text-[var(--text-primary)]">
                Move to project
              </h3>
              <button
                type="button"
                onClick={() => setMovingFile(null)}
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Assign &ldquo;{movingFile.name || movingFile.originalName}&rdquo; to a project workspace.
            </p>
            <select
              value={moveProjectId}
              onChange={(e) => setMoveProjectId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-strong)]"
            >
              <option value="">Personal library (no project)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMovingFile(null)}
                className="min-h-[38px] px-3.5 py-2 rounded-xl text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-4 py-2 rounded-xl text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                Move file
              </button>
            </div>
          </form>
        </div>
      )}
      </div>
    </div>
  );
}
