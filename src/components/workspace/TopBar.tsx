"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  EyeOff,
  PanelRight,
  Settings,
  LogOut,
  Shield,
  Sun,
  Moon,
  Sparkles,
  FolderKanban,
} from "lucide-react";
import { useWorkspace } from "./WorkspaceProvider";
import { useTheme } from "@/components/providers/ThemeProvider";
import { AsterStar } from "@/components/brand/AsterLogo";
import { cn } from "@/lib/utils";

export function TopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    models,
    hasConfiguredModels,
    projects,
    selectedModelId,
    activeProjectId,
    isTemporaryChat,
    setIsTemporaryChat,
    activeArtifacts,
    canvasOpen,
    setCanvasOpen,
    setMobileMenuOpen,
    signOut,
  } = useWorkspace();

  const { resolvedTheme, setTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [tempTipOpen, setTempTipOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const isChatRoute = pathname === "/chat" || pathname.startsWith("/chat/");
  const activeModel =
    selectedModelId === "auto"
      ? null
      : models.find((m) => m.id === selectedModelId) || null;
  const activeProject = activeProjectId
    ? projects.find((p) => p.id === activeProjectId) || null
    : null;

  const initials = (user?.firstName || user?.name || "A")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const toggleThemeQuick = () => {
    const next = resolvedTheme === "dark" ? "light" : "dark";
    setTheme(next);
    fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: next }),
    }).catch(() => {});
  };

  return (
    <header className="h-14 shrink-0 flex items-center justify-between px-3 sm:px-5 border-b border-[var(--border-subtle)]/70 bg-[var(--bg-main)]/80 backdrop-blur-md z-20">
      {/* Left: Mobile menu + Aster AI context pill */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="md:hidden p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm min-w-0">
          <AsterStar size={16} className="shrink-0" />
          <span className="font-medium text-[var(--text-primary)] tracking-[-0.01em] shrink-0">
            Aster AI
          </span>
          {isChatRoute && (
            <>
              <span className="text-[var(--border-default)]">·</span>
              {!hasConfiguredModels ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--status-warning)] truncate max-w-[140px] sm:max-w-[200px]">
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {user?.role === "ADMIN" ? "Setup required" : "No models"}
                  </span>
                </span>
              ) : (
                <span className="text-xs text-[var(--text-secondary)] truncate max-w-[140px] sm:max-w-[200px]">
                  {activeModel ? activeModel.displayName : "Auto"}
                </span>
              )}
            </>
          )}
        </div>

        {isChatRoute && activeProject && (
          <Link
            href={`/projects/${activeProject.id}`}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-muted)] text-[var(--accent)] text-xs font-medium hover:opacity-90 transition-opacity truncate max-w-[180px]"
          >
            <FolderKanban className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{activeProject.name}</span>
          </Link>
        )}
      </div>

      {/* Right: Temporary chat toggle, Canvas toggle, User dropdown */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {isChatRoute && (
          <div className="relative">
            <button
              onClick={() => {
                if (pathname !== "/chat") {
                  setIsTemporaryChat(!isTemporaryChat);
                  router.push("/chat");
                } else {
                  setIsTemporaryChat(!isTemporaryChat);
                }
              }}
              onMouseEnter={() => setTempTipOpen(true)}
              onMouseLeave={() => setTempTipOpen(false)}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border",
                isTemporaryChat
                  ? "bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--border-strong)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border-transparent"
              )}
              aria-pressed={isTemporaryChat}
              title="Temporary chat — won't update or use saved memory"
            >
              <EyeOff className="w-4 h-4" />
              <span className="hidden sm:inline">
                {isTemporaryChat ? "Temporary" : "Temp"}
              </span>
            </button>

            {tempTipOpen && (
              <div className="hidden sm:block absolute right-0 top-full mt-2 w-64 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] text-xs text-[var(--text-secondary)] leading-relaxed z-40 pointer-events-none">
                <div className="font-medium text-[var(--text-primary)] mb-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Temporary chat
                </div>
                Temporary chats don&apos;t use your saved memories and won&apos;t update Aster&apos;s memory.
              </div>
            )}
          </div>
        )}

        {activeArtifacts.length > 0 && isChatRoute && (
          <button
            onClick={() => setCanvasOpen(!canvasOpen)}
            className={cn(
              "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border",
              canvasOpen
                ? "bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--border-strong)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border-[var(--border-subtle)]"
            )}
            title="Toggle interactive Canvas"
          >
            <PanelRight className="w-4 h-4" />
            <span className="hidden sm:inline">Canvas</span>
            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--bg-elevated)] text-[10px] text-[var(--text-primary)]">
              {activeArtifacts.length}
            </span>
          </button>
        )}

        {/* User Avatar Dropdown */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-2 p-1 rounded-full hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--border-strong)]"
            aria-label="Account menu"
            aria-expanded={menuOpen}
          >
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="w-8 h-8 rounded-full object-cover border border-[var(--border-default)]"
              />
            ) : (
              <span className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center text-xs font-medium text-[var(--accent)]">
                {initials}
              </span>
            )}
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-full mt-2 w-60 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-elevated)] py-1.5 z-50">
              <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)]">
                <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {user?.name || "Aster User"}
                </div>
                <div className="text-xs text-[var(--text-muted)] truncate">
                  {user?.email || ""}
                </div>
              </div>

              <div className="py-1">
                <button
                  onClick={() => {
                    toggleThemeQuick();
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="w-4 h-4" />
                  ) : (
                    <Moon className="w-4 h-4" />
                  )}
                  <span>{resolvedTheme === "dark" ? "Light theme" : "Dark theme"}</span>
                </button>

                <Link
                  href="/settings"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </Link>

                {user?.role === "ADMIN" && (
                  <Link
                    href="/admin"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <Shield className="w-4 h-4 text-[var(--accent)]" />
                    <span>Management</span>
                  </Link>
                )}
              </div>

              <div className="pt-1 border-t border-[var(--border-subtle)]">
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    signOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-[var(--status-error)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
