"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  MessageSquare,
  Plus,
  FolderKanban,
  Library,
  Image as ImageIcon,
  Settings,
  Shield,
  Pin,
  X,
  CornerDownLeft,
} from "lucide-react";
import { useWorkspace } from "./WorkspaceProvider";
import { cn, formatRelativeDate } from "@/lib/utils";

interface SearchResultItem {
  id: string;
  label: string;
  sublabel?: string;
  type: "action" | "conversation";
  icon: React.ReactNode;
  pinned?: boolean;
  onSelect: () => void;
}

export function SearchModal() {
  const router = useRouter();
  const {
    searchOpen,
    setSearchOpen,
    conversations,
    user,
    setIsTemporaryChat,
    setCanvasOpen,
    setActiveArtifacts,
  } = useWorkspace();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isMac, setIsMac] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const platform = navigator.platform || "";
    const ua = navigator.userAgent || "";
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(platform) || /Mac|iPhone|iPad|iPod/i.test(ua));
  }, []);

  const shortcutLabel = isMac ? "⌘K" : "Ctrl K";

  useEffect(() => {
    if (searchOpen) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [searchOpen]);

  const items = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();

    const quickActions: SearchResultItem[] = [
      {
        id: "action-new-chat",
        label: "New chat",
        sublabel: "Start a fresh conversation with Aster",
        type: "action",
        icon: <Plus className="w-4 h-4 text-[var(--accent)]" />,
        onSelect: () => {
          setIsTemporaryChat(false);
          setCanvasOpen(false);
          setActiveArtifacts([]);
          router.push("/chat");
        },
      },
      {
        id: "action-projects",
        label: "Projects",
        sublabel: "Organize conversations, files, and instructions",
        type: "action",
        icon: <FolderKanban className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => router.push("/projects"),
      },
      {
        id: "action-library",
        label: "Library",
        sublabel: "Browse uploaded files, images, and artifacts",
        type: "action",
        icon: <Library className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => router.push("/library"),
      },
      {
        id: "action-images",
        label: "Images",
        sublabel: "Open the Aster image generation studio",
        type: "action",
        icon: <ImageIcon className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => router.push("/images"),
      },
      {
        id: "action-settings",
        label: "Settings",
        sublabel: "Appearance, memory, personalization & account",
        type: "action",
        icon: <Settings className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => router.push("/settings"),
      },
    ];

    if (user?.role === "ADMIN") {
      quickActions.push({
        id: "action-admin",
        label: "Management",
        sublabel: "Configure AI providers, models, users & system",
        type: "action",
        icon: <Shield className="w-4 h-4 text-[var(--accent)]" />,
        onSelect: () => router.push("/admin"),
      });
    }

    const filteredActions = q
      ? quickActions.filter(
          (a) =>
            a.label.toLowerCase().includes(q) ||
            (a.sublabel && a.sublabel.toLowerCase().includes(q))
        )
      : quickActions.slice(0, 4);

    const filteredConversations: SearchResultItem[] = conversations
      .filter((c) => !c.isArchived && (!q || c.title.toLowerCase().includes(q)))
      .slice(0, q ? 14 : 8)
      .map((conv) => ({
        id: `conv-${conv.id}`,
        label: conv.title || "Untitled conversation",
        sublabel: formatRelativeDate(conv.updatedAt),
        type: "conversation",
        pinned: conv.isPinned,
        icon: conv.isPinned ? (
          <Pin className="w-3.5 h-3.5 text-[var(--accent)]" />
        ) : (
          <MessageSquare className="w-3.5 h-3.5 text-[var(--text-muted)]" />
        ),
        onSelect: () => router.push(`/chat/${conv.id}`),
      }));

    return [...filteredConversations, ...filteredActions];
  }, [conversations, query, router, setActiveArtifacts, setCanvasOpen, setIsTemporaryChat, user?.role]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!searchOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSearchOpen(false);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === "Enter" && items[selectedIndex]) {
        e.preventDefault();
        items[selectedIndex].onSelect();
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [items, searchOpen, selectedIndex, setSearchOpen]);

  if (!searchOpen) return null;

  const convItems = items.filter((i) => i.type === "conversation");
  const actionItems = items.filter((i) => i.type === "action");

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-sm"
      onClick={() => setSearchOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Search workspace"
    >
      <div
        className="w-full max-w-[580px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)]">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations or jump to a section..."
            className="flex-1 bg-transparent text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono text-[var(--text-muted)] bg-[var(--bg-elevated)] rounded border border-[var(--border-subtle)]">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[55vh] overflow-y-auto py-2">
          {items.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--text-muted)]">
              No matching conversations or commands.
            </div>
          ) : (
            <>
              {convItems.length > 0 && (
                <div className="mb-1">
                  <div className="px-4 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Conversations
                  </div>
                  {convItems.map((item) => {
                    const idx = items.indexOf(item);
                    const active = idx === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => {
                          item.onSelect();
                          setSearchOpen(false);
                        }}
                        className={cn(
                          "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors",
                          active ? "bg-[var(--bg-active)]" : "hover:bg-[var(--bg-hover)]"
                        )}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        <span className="flex-1 truncate text-sm text-[var(--text-primary)]">
                          {item.label}
                        </span>
                        {item.sublabel && (
                          <span className="text-xs text-[var(--text-muted)] shrink-0">
                            {item.sublabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {actionItems.length > 0 && (
                <div>
                  <div className="px-4 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Quick navigation
                  </div>
                  {actionItems.map((item) => {
                    const idx = items.indexOf(item);
                    const active = idx === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => {
                          item.onSelect();
                          setSearchOpen(false);
                        }}
                        className={cn(
                          "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors",
                          active ? "bg-[var(--bg-active)]" : "hover:bg-[var(--bg-hover)]"
                        )}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm text-[var(--text-primary)] truncate">
                            {item.label}
                          </div>
                          {item.sublabel && (
                            <div className="text-xs text-[var(--text-muted)] truncate">
                              {item.sublabel}
                            </div>
                          )}
                        </div>
                        {active && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer hint */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/60 text-[11px] text-[var(--text-muted)]">
          <span>Use ↑↓ to navigate, Enter to open</span>
          <span>{shortcutLabel} to toggle</span>
        </div>
      </div>
    </div>
  );
}
