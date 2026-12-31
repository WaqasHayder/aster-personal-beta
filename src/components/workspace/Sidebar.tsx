"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronsLeft,
  ChevronsRight,
  Plus,
  Search,
  FolderKanban,
  Library,
  Image as ImageIcon,
  Mic,
  Shield,
  Settings,
  LogOut,
  MoreHorizontal,
  Pin,
  Pencil,
  Archive,
  Trash2,
  FolderInput,
  Check,
  X,
} from "lucide-react";
import { useWorkspace } from "./WorkspaceProvider";
import { AsterStar, AsterWordmark } from "@/components/brand/AsterLogo";
import { useToast } from "@/components/providers/ToastProvider";
import type { ConversationDTO } from "@/types/aster";
import { cn } from "@/lib/utils";

type GroupKey = "Pinned" | "Today" | "Yesterday" | "Previous 7 days" | "Older";

function groupConversations(list: ConversationDTO[]): Array<{ label: GroupKey; items: ConversationDTO[] }> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOf7Days = startOfToday - 7 * 86400000;

  const buckets: Record<GroupKey, ConversationDTO[]> = {
    Pinned: [],
    Today: [],
    Yesterday: [],
    "Previous 7 days": [],
    Older: [],
  };

  for (const conv of list) {
    if (conv.isArchived) continue;
    if (conv.isPinned) {
      buckets.Pinned.push(conv);
      continue;
    }
    const ts = new Date(conv.updatedAt).getTime();
    if (ts >= startOfToday) {
      buckets.Today.push(conv);
    } else if (ts >= startOfYesterday) {
      buckets.Yesterday.push(conv);
    } else if (ts >= startOf7Days) {
      buckets["Previous 7 days"].push(conv);
    } else {
      buckets.Older.push(conv);
    }
  }

  const order: GroupKey[] = ["Pinned", "Today", "Yesterday", "Previous 7 days", "Older"];
  return order
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();

  const {
    user,
    conversations,
    projects,
    sidebarCollapsed,
    toggleSidebar,
    mobileMenuOpen,
    setMobileMenuOpen,
    setSearchOpen,
    setActiveConversationId,
    setActiveProjectId,
    setIsTemporaryChat,
    setCanvasOpen,
    setActiveArtifacts,
    upsertConversation,
    removeConversation,
    signOut,
  } = useWorkspace();

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [moveMenuId, setMoveMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isMac, setIsMac] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const platform = navigator.platform || "";
    const ua = navigator.userAgent || "";
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(platform) || /Mac|iPhone|iPad|iPod/i.test(ua));
  }, []);

  const shortcutLabel = isMac ? "⌘K" : "Ctrl K";

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
        setMoveMenuId(null);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  const grouped = useMemo(() => groupConversations(conversations), [conversations]);

  const handleNewChat = () => {
    setActiveConversationId(null);
    setActiveProjectId(null);
    setIsTemporaryChat(false);
    setCanvasOpen(false);
    setActiveArtifacts([]);
    setMobileMenuOpen(false);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("aster:new-chat"));
      if (window.location.pathname.startsWith("/chat/")) {
        window.history.pushState(null, "", "/chat");
      }
    }
    if (pathname !== "/chat") {
      router.push("/chat");
    }
  };

  const handleRenameSubmit = async (conv: ConversationDTO) => {
    const trimmed = renameValue.trim();
    setRenamingId(null);
    if (!trimmed || trimmed === conv.title) return;

    upsertConversation({ ...conv, title: trimmed });
    try {
      const res = await fetch(`/api/conversations/${conv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      if (!res.ok) throw new Error();
      toast("Conversation renamed", "success");
    } catch {
      upsertConversation(conv);
      toast("Failed to rename conversation", "error");
    }
  };

  const handleTogglePin = async (conv: ConversationDTO) => {
    setOpenMenuId(null);
    const nextPinned = !conv.isPinned;
    upsertConversation({ ...conv, isPinned: nextPinned });
    try {
      const res = await fetch(`/api/conversations/${conv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPinned: nextPinned }),
      });
      if (!res.ok) throw new Error();
      toast(nextPinned ? "Pinned conversation" : "Unpinned conversation", "info");
    } catch {
      upsertConversation(conv);
      toast("Failed to update pin status", "error");
    }
  };

  const handleMoveToProject = async (conv: ConversationDTO, projectId: string | null) => {
    setOpenMenuId(null);
    setMoveMenuId(null);
    upsertConversation({ ...conv, projectId });
    try {
      const res = await fetch(`/api/conversations/${conv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId }),
      });
      if (!res.ok) throw new Error();
      toast(projectId ? "Moved to project" : "Removed from project", "success");
    } catch {
      upsertConversation(conv);
      toast("Failed to move conversation", "error");
    }
  };

  const handleArchive = async (conv: ConversationDTO) => {
    setOpenMenuId(null);
    upsertConversation({ ...conv, isArchived: true });
    try {
      const res = await fetch(`/api/conversations/${conv.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: true }),
      });
      if (!res.ok) throw new Error();
      toast("Conversation archived", "info");
      if (pathname === `/chat/${conv.id}`) {
        router.push("/chat");
      }
    } catch {
      upsertConversation(conv);
      toast("Failed to archive conversation", "error");
    }
  };

  const handleDelete = async (conv: ConversationDTO) => {
    setOpenMenuId(null);
    removeConversation(conv.id);
    try {
      const res = await fetch(`/api/conversations/${conv.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast("Conversation deleted", "info");
      if (pathname === `/chat/${conv.id}`) {
        router.push("/chat");
      }
    } catch {
      upsertConversation(conv);
      toast("Failed to delete conversation", "error");
    }
  };

  const navItems = [
    {
      label: "Projects",
      href: "/projects",
      icon: FolderKanban,
      active: pathname.startsWith("/projects"),
    },
    {
      label: "Library",
      href: "/library",
      icon: Library,
      active: pathname.startsWith("/library"),
    },
    {
      label: "Images",
      href: "/images",
      icon: ImageIcon,
      active: pathname.startsWith("/images"),
    },
    {
      label: "Voice Studio",
      href: "/voice",
      icon: Mic,
      active: pathname.startsWith("/voice"),
    },
    ...(user?.role === "ADMIN"
      ? [
          {
            label: "Management",
            href: "/admin",
            icon: Shield,
            active: pathname.startsWith("/admin"),
          },
        ]
      : []),
  ];

  const initials = (user?.firstName || user?.name || "A")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const renderSidebarInner = (collapsed: boolean, isMobileDrawer = false) => (
    <div className="flex flex-col h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] select-none">
      {/* Top: Brand + Collapse toggle */}
      <div
        className={cn(
          "h-14 flex items-center shrink-0 px-3",
          collapsed ? "justify-center" : "justify-between px-4"
        )}
      >
        {!collapsed ? (
          <Link
            href="/chat"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center hover:opacity-90 transition-opacity"
          >
            <AsterWordmark size={22} />
          </Link>
        ) : (
          <button
            onClick={toggleSidebar}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <AsterStar size={22} />
          </button>
        )}

        {!collapsed && (
          <button
            onClick={() => {
              if (isMobileDrawer || mobileMenuOpen) setMobileMenuOpen(false);
              else toggleSidebar();
            }}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            title={isMobileDrawer || mobileMenuOpen ? "Close navigation menu" : "Collapse sidebar"}
            aria-label={isMobileDrawer || mobileMenuOpen ? "Close navigation menu" : "Collapse sidebar"}
          >
            <ChevronsLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* New Chat Button */}
      <div className={cn("px-3 pb-3", collapsed && "flex justify-center")}>
        <button
          onClick={handleNewChat}
          className={cn(
            "flex items-center justify-center gap-2 rounded-full border border-[var(--border-default)] hover:border-[var(--border-strong)] bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-sm font-medium transition-all",
            collapsed ? "w-10 h-10 p-0" : "w-full h-10 px-4"
          )}
          title="New chat"
        >
          <Plus className="w-4 h-4 text-[var(--accent)] shrink-0" />
          {!collapsed && <span>New chat</span>}
        </button>
      </div>

      {/* Primary Nav */}
      <nav className="px-2.5 space-y-0.5 shrink-0" aria-label="Primary navigation">
        <button
          onClick={() => {
            setMobileMenuOpen(false);
            setSearchOpen(true);
          }}
          className={cn(
            "w-full flex items-center rounded-lg text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors",
            collapsed ? "justify-center h-10" : "justify-between px-2.5 h-9"
          )}
          title={`Search (${shortcutLabel})`}
        >
          <span className="flex items-center gap-2.5">
            <Search className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Search</span>}
          </span>
          {!collapsed && (
            <kbd className="text-[11px] font-mono text-[var(--text-muted)] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              {shortcutLabel}
            </kbd>
          )}
        </button>

        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                "flex items-center rounded-lg text-sm transition-colors",
                collapsed ? "justify-center h-10" : "gap-2.5 px-2.5 h-9",
                item.active
                  ? "bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              )}
              title={item.label}
            >
              <Icon
                className={cn(
                  "w-4 h-4 shrink-0",
                  item.active && "text-[var(--accent)]"
                )}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Expand button in collapsed icon rail */}
      {collapsed && (
        <div className="mt-2 flex justify-center">
          <button
            onClick={toggleSidebar}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <ChevronsRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Recent Conversations */}
      {!collapsed ? (
        <div
          ref={menuContainerRef}
          className="flex-1 overflow-y-auto px-2.5 mt-4 pb-3 space-y-4"
        >
          {grouped.length === 0 ? (
            <div className="px-2.5 py-4 text-xs text-[var(--text-muted)]">
              Your recent conversations will appear here.
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 mb-1 text-[11px] font-medium text-[var(--text-muted)] tracking-wide">
                  {group.label}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((conv) => {
                    const isActive = pathname === `/chat/${conv.id}`;
                    const isRenaming = renamingId === conv.id;
                    const menuOpen = openMenuId === conv.id;

                    return (
                      <div key={conv.id} className="relative group">
                        {isRenaming ? (
                          <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)]">
                            <input
                              autoFocus
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleRenameSubmit(conv);
                                if (e.key === "Escape") setRenamingId(null);
                              }}
                              className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
                            />
                            <button
                              onClick={() => handleRenameSubmit(conv)}
                              className="p-0.5 text-[var(--accent)] hover:opacity-80"
                              aria-label="Save name"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setRenamingId(null)}
                              className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                              aria-label="Cancel rename"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div
                            className={cn(
                              "flex items-center rounded-lg transition-colors",
                              isActive
                                ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            )}
                          >
                            <Link
                              href={`/chat/${conv.id}`}
                              prefetch={false}
                              onClick={() => setMobileMenuOpen(false)}
                              className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-[13.5px] leading-snug"
                            >
                              {conv.isPinned && (
                                <Pin className="w-3 h-3 text-[var(--accent)] shrink-0" />
                              )}
                              <span className="truncate">
                                {conv.title || "Untitled conversation"}
                              </span>
                            </Link>

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setMoveMenuId(null);
                                setOpenMenuId(menuOpen ? null : conv.id);
                              }}
                              className={cn(
                                "p-1.5 mr-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-opacity",
                                menuOpen
                                  ? "opacity-100"
                                  : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                              )}
                              aria-label="Conversation options"
                            >
                              <MoreHorizontal className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {menuOpen && (
                          <div className="absolute right-1 top-full mt-1 w-48 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1 z-50">
                            <button
                              onClick={() => {
                                setOpenMenuId(null);
                                setRenamingId(conv.id);
                                setRenameValue(conv.title || "");
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Rename</span>
                            </button>

                            <button
                              onClick={() => handleTogglePin(conv)}
                              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            >
                              <Pin className="w-3.5 h-3.5" />
                              <span>{conv.isPinned ? "Unpin" : "Pin"}</span>
                            </button>

                            <button
                              onClick={() =>
                                setMoveMenuId(moveMenuId === conv.id ? null : conv.id)
                              }
                              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            >
                              <FolderInput className="w-3.5 h-3.5" />
                              <span>Move to project</span>
                            </button>

                            {moveMenuId === conv.id && (
                              <div className="mx-1.5 my-1 p-1 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] max-h-36 overflow-y-auto">
                                <button
                                  onClick={() => handleMoveToProject(conv, null)}
                                  className={cn(
                                    "w-full text-left px-2 py-1 rounded text-[11px] truncate hover:bg-[var(--bg-hover)]",
                                    !conv.projectId
                                      ? "text-[var(--accent)]"
                                      : "text-[var(--text-secondary)]"
                                  )}
                                >
                                  No project
                                </button>
                                {projects
                                  .filter((p) => !p.isArchived)
                                  .map((proj) => (
                                    <button
                                      key={proj.id}
                                      onClick={() => handleMoveToProject(conv, proj.id)}
                                      className={cn(
                                        "w-full text-left px-2 py-1 rounded text-[11px] truncate hover:bg-[var(--bg-hover)]",
                                        conv.projectId === proj.id
                                          ? "text-[var(--accent)]"
                                          : "text-[var(--text-secondary)]"
                                      )}
                                    >
                                      {proj.name}
                                    </button>
                                  ))}
                              </div>
                            )}

                            <button
                              onClick={() => handleArchive(conv)}
                              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              <span>Archive</span>
                            </button>

                            <div className="my-1 border-t border-[var(--border-subtle)]" />

                            <button
                              onClick={() => handleDelete(conv)}
                              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-[var(--status-error)] hover:bg-[var(--bg-hover)]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Bottom: User Profile + Settings + Sign Out */}
      <div className="shrink-0 p-2.5 border-t border-[var(--border-subtle)]">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <Link
              href="/settings"
              className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </Link>
            <button
              onClick={signOut}
              className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--status-error)] hover:bg-[var(--bg-hover)] transition-colors"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-[var(--bg-hover)] transition-colors">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="w-8 h-8 rounded-full object-cover border border-[var(--border-default)] shrink-0"
              />
            ) : (
              <span className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center text-xs font-medium text-[var(--accent)] shrink-0">
                {initials}
              </span>
            )}
            <div className="flex-1 min-w-0">
              <div className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                {user?.name || "Aster User"}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                {user?.role === "ADMIN" ? "Administrator" : user?.email || ""}
              </div>
            </div>
            <Link
              href="/settings"
              onClick={() => setMobileMenuOpen(false)}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </Link>
            <button
              onClick={signOut}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--status-error)] hover:bg-[var(--bg-surface)] transition-colors"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden md:block shrink-0 h-dvh transition-[width] duration-200 ease-out",
          sidebarCollapsed ? "w-[64px]" : "w-[256px]"
        )}
      >
        {renderSidebarInner(sidebarCollapsed)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation drawer"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-[272px] max-w-[82vw] h-full shadow-2xl">
            {renderSidebarInner(false, true)}
          </div>
        </div>
      )}
    </>
  );
}
