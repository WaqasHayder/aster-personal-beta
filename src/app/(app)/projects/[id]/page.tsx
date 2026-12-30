"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  MessageSquarePlus,
  MessageSquare,
  FileText,
  Sparkles,
  Upload,
  Save,
  Pencil,
  Trash2,
  Download,
  ExternalLink,
  Code2,
  Image as ImageIcon,
  File as FileIcon,
} from "lucide-react";
import type {
  ArtifactDTO,
  ConversationDTO,
  ProjectDTO,
  StoredFileDTO,
} from "@/types/aster";
import { cn, formatBytes, formatRelativeDate } from "@/lib/utils";
import { useToast } from "@/components/providers/ToastProvider";
import { AsterLoadingSpinner } from "@/components/brand/AsterLogo";
import { ProjectCover } from "@/components/projects/ProjectCover";
import { ProjectModal } from "@/components/projects/ProjectModal";

interface ProjectDetail extends ProjectDTO {
  conversations?: ConversationDTO[];
  files?: StoredFileDTO[];
  artifacts?: ArtifactDTO[];
}

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [files, setFiles] = useState<StoredFileDTO[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [instructions, setInstructions] = useState("");
  const [savingInstructions, setSavingInstructions] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState<"conversations" | "files" | "artifacts">("conversations");
  const [editOpen, setEditOpen] = useState(false);

  const loadProject = useCallback(async () => {
    if (!params?.id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${params.id}`);
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) throw new Error();
      const data = await res.json();
      const proj: ProjectDetail = data.project ?? data;
      setProject(proj);
      setInstructions(proj.instructions ?? "");
      setConversations(data.conversations ?? proj.conversations ?? []);
      setFiles(data.files ?? proj.files ?? []);
      setArtifacts(data.artifacts ?? proj.artifacts ?? []);
    } catch {
      toast("Failed to load project", "error");
    } finally {
      setLoading(false);
    }
  }, [params?.id, toast]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  const instructionsDirty = project !== null && instructions !== (project.instructions ?? "");

  const handleSaveInstructions = async () => {
    if (!project) return;
    setSavingInstructions(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const updated = data.project ?? data;
      setProject((prev) => (prev ? { ...prev, ...updated, instructions } : prev));
      toast("Project instructions saved", "success");
    } catch {
      toast("Could not save instructions", "error");
    } finally {
      setSavingInstructions(false);
    }
  };

  const handleStartConversation = async () => {
    if (!project) return;
    setStartingChat(true);
    try {
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          title: `${project.name} chat`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data?.error || "Could not start conversation", "error");
        return;
      }
      const conv = data.conversation ?? data;
      if (conv?.id) {
        router.push(`/chat/${conv.id}`);
      }
    } catch {
      toast("Network error starting conversation", "error");
    } finally {
      setStartingChat(false);
    }
  };

  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !project) return;
    setUploading(true);
    try {
      for (const f of Array.from(fileList)) {
        const formData = new FormData();
        formData.append("file", f);
        formData.append("projectId", project.id);
        const res = await fetch("/api/files", {
          method: "POST",
          body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast(data?.error || `Failed to upload ${f.name}`, "error");
        } else {
          const uploaded: StoredFileDTO = data.file ?? data;
          setFiles((prev) => [uploaded, ...prev]);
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

  const handleDeleteFile = async (fileId: string) => {
    try {
      const res = await fetch(`/api/files/${fileId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setFiles((prev) => prev.filter((f) => f.id !== fileId));
      toast("File removed", "success");
    } catch {
      toast("Could not delete file", "error");
    }
  };

  if (loading) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-secondary)]">
        <AsterLoadingSpinner size={28} />
        <span>Loading project workspace...</span>
      </div>
    );
  }

  if (notFound || !project) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-4">
          <h1 className="text-xl font-medium text-[var(--text-primary)]">
            Project not found
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            This project may have been deleted or you don&apos;t have access to it.
          </p>
          <Link
            href="/projects"
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-[var(--bg-elevated)] text-sm text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Projects
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden focus:outline-none"
      data-scroll-container="project-detail"
    >
      <div className="w-full px-4 py-6 sm:px-6 md:px-10 md:py-10 max-w-5xl mx-auto space-y-7">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/projects"
          className="inline-flex items-center gap-1.5 min-h-[36px] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All projects
        </Link>
        <button
          type="button"
          onClick={() => setEditOpen(true)}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] transition-colors"
        >
          <Pencil className="w-3.5 h-3.5" />
          Edit project
        </button>
      </div>

      {/* Project Hero Banner */}
      <ProjectCover
        style={project.coverStyle}
        className="rounded-2xl border border-[var(--border-subtle)] shadow-[var(--shadow-subtle)]"
      >
        <div className="p-5 sm:p-6 md:p-8 flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-black/45 backdrop-blur-md text-white border border-white/15">
                {project.isArchived ? "Archived" : "Active workspace"}
              </span>
              <span className="text-xs text-white/85">
                Updated {formatRelativeDate(project.updatedAt)}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-medium tracking-[-0.02em] text-white">
              {project.name}
            </h1>
            {project.description && (
              <p className="text-sm text-white/90 leading-relaxed">
                {project.description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleStartConversation}
            disabled={startingChat}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-sm font-medium transition-colors shrink-0 shadow-lg"
          >
            <MessageSquarePlus className="w-4 h-4" />
            {startingChat ? "Starting..." : "Start conversation in project"}
          </button>
        </div>
      </ProjectCover>

      {/* Editable Project Instructions */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-medium text-[var(--text-primary)]">
              Project instructions
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Automatically included as system context in every conversation inside this project.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveInstructions}
            disabled={!instructionsDirty || savingInstructions}
            className={cn(
              "inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors",
              instructionsDirty
                ? "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] opacity-60 cursor-not-allowed"
            )}
          >
            <Save className="w-3.5 h-3.5" />
            {savingInstructions ? "Saving..." : "Save instructions"}
          </button>
        </div>
        <textarea
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          rows={4}
          placeholder="Add coding conventions, product goals, brand voice, or reference details for Aster..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] transition-colors resize-y"
        />
      </section>

      {/* Tabs: Conversations | Files | Artifacts */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto max-w-full">
            {(
              [
                { id: "conversations", label: "Conversations", count: conversations.length, icon: MessageSquare },
                { id: "files", label: "Files", count: files.length, icon: FileText },
                { id: "artifacts", label: "Artifacts", count: artifacts.length, icon: Sparkles },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={cn(
                    "relative pb-3 text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors shrink-0",
                    active
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                  <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                    {t.count}
                  </span>
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </div>

          {activeTab === "files" && (
            <div className="pb-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploading ? "Uploading..." : "Upload file"}
              </button>
            </div>
          )}
        </div>

        {/* Conversations Tab */}
        {activeTab === "conversations" && (
          <div className="space-y-2.5">
            {conversations.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] py-12 px-6 text-center space-y-2">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No conversations yet
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Start a conversation to chat with Aster using this project&apos;s instructions.
                </p>
              </div>
            ) : (
              conversations.map((conv) => (
                <Link
                  key={conv.id}
                  href={`/chat/${conv.id}`}
                  className="flex items-center justify-between gap-4 px-4 py-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)] transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MessageSquare className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm text-[var(--text-primary)] truncate">
                        {conv.title || "Untitled conversation"}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Updated {formatRelativeDate(conv.updatedAt)}
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                </Link>
              ))
            )}
          </div>
        )}

        {/* Files Tab */}
        {activeTab === "files" && (
          <div className="space-y-2.5">
            {files.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] py-12 px-6 text-center space-y-3">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No project files
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Upload documents, code, or images to reference inside this project.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-medium hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload file
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
                {files.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {file.mimeType.startsWith("image/") ? (
                        <ImageIcon className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      ) : file.kind === "code" ? (
                        <Code2 className="w-4 h-4 text-[var(--status-info)] shrink-0" />
                      ) : (
                        <FileIcon className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm text-[var(--text-primary)] truncate">
                          {file.name || file.originalName}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {formatBytes(file.size)}{" "}
                          <span className="text-[var(--text-muted)]">
                            · {formatRelativeDate(file.updatedAt)}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={`/api/files/${file.id}?download=1`}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
                        title="Download"
                        aria-label={`Download ${file.name || file.originalName}`}
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(file.id)}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--status-error)] hover:bg-red-500/10 transition-colors"
                        title="Delete file"
                        aria-label={`Delete ${file.name || file.originalName}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Artifacts Tab */}
        {activeTab === "artifacts" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {artifacts.length === 0 ? (
              <div className="md:col-span-2 rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] py-12 px-6 text-center space-y-2">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No artifacts yet
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Code, HTML previews, SVGs, and documents created in project chats will appear here.
                </p>
              </div>
            ) : (
              artifacts.map((art) => (
                <div
                  key={art.id}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] transition-colors p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {art.title}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {art.kind.toUpperCase()} · v{art.currentVersion}{" "}
                        <span className="text-[var(--text-muted)]">
                          · {formatRelativeDate(art.updatedAt)}
                        </span>
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-[var(--accent-muted)] text-[var(--accent)] text-[11px] font-medium shrink-0">
                      {art.language || art.kind}
                    </span>
                  </div>
                  {art.conversationId && (
                    <Link
                      href={`/chat/${art.conversationId}`}
                      className="text-xs text-[var(--accent)] hover:underline underline-offset-4 inline-flex items-center gap-1"
                    >
                      Open source conversation
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <ProjectModal
        open={editOpen}
        project={project}
        onClose={() => setEditOpen(false)}
        onSaved={(saved) => {
          setProject((prev) => (prev ? { ...prev, ...saved } : prev));
          setInstructions(saved.instructions ?? "");
          toast("Project updated", "success");
        }}
      />
      </div>
    </div>
  );
}
