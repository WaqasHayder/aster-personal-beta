"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  AIModelDTO,
  ArtifactDTO,
  ConversationDTO,
  ProjectDTO,
  UserDTO,
  UserPreferenceDTO,
} from "@/types/aster";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useToast } from "@/components/providers/ToastProvider";

export interface WorkspaceCapabilities {
  webResearch: boolean;
  imageGen: boolean;
}

interface WorkspaceContextValue {
  user: UserDTO | null;
  preferences: UserPreferenceDTO | null;
  loading: boolean;

  conversations: ConversationDTO[];
  projects: ProjectDTO[];
  models: AIModelDTO[];
  capabilities: WorkspaceCapabilities;
  hasConfiguredModels: boolean;

  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;

  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;

  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;

  isTemporaryChat: boolean;
  setIsTemporaryChat: (temp: boolean) => void;

  selectedModelId: string;
  setSelectedModelId: (id: string) => void;

  activeArtifacts: ArtifactDTO[];
  setActiveArtifacts: React.Dispatch<React.SetStateAction<ArtifactDTO[]>>;
  selectedArtifactId: string | null;
  setSelectedArtifactId: (id: string | null) => void;
  canvasOpen: boolean;
  setCanvasOpen: (open: boolean) => void;
  openCodeInCanvas: (opts: {
    title: string;
    kind: string;
    language: string;
    content: string;
    conversationId?: string | null;
  }) => void;

  refreshConversations: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshModels: () => Promise<void>;
  refreshUser: () => Promise<void>;

  upsertConversation: (conv: ConversationDTO) => void;
  removeConversation: (id: string) => void;
  signOut: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { setTheme, setFontSize, setReducedMotion } = useTheme();
  const { toast } = useToast();

  const [user, setUser] = useState<UserDTO | null>(null);
  const [preferences, setPreferences] = useState<UserPreferenceDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [models, setModels] = useState<AIModelDTO[]>([]);
  const [capabilities, setCapabilities] = useState<WorkspaceCapabilities>({
    webResearch: false,
    imageGen: false,
  });
  const [hasConfiguredModels, setHasConfiguredModels] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [isTemporaryChat, setIsTemporaryChat] = useState(false);
  const [selectedModelId, setSelectedModelId] = useState<string>("auto");

  const [activeArtifacts, setActiveArtifacts] = useState<ArtifactDTO[]>([]);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null);
  const [canvasOpen, setCanvasOpen] = useState(false);

  const initializedRef = useRef(false);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/auth/sign-in");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data.user) {
        setUser(data.user);
      }
      if (data.preferences) {
        const prefs = data.preferences as UserPreferenceDTO;
        setPreferences(prefs);
        if (prefs.theme) setTheme(prefs.theme);
        if (prefs.fontSize) setFontSize(prefs.fontSize);
        if (typeof prefs.reducedMotion === "boolean") setReducedMotion(prefs.reducedMotion);
        if (typeof prefs.sidebarCollapsed === "boolean") {
          setSidebarCollapsed(prefs.sidebarCollapsed);
        }
        if (prefs.preferredModelId) {
          setSelectedModelId(prefs.preferredModelId);
        }
      }
    } catch {
      // Network error handled silently on background refresh
    }
  }, [router, setFontSize, setReducedMotion, setTheme]);

  const refreshConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/conversations", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/auth/sign-in");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.conversations)) {
        setConversations(data.conversations);
      }
    } catch {
      // ignore
    }
  }, [router]);

  const refreshProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.projects)) {
        setProjects(data.projects);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshModels = useCallback(async () => {
    try {
      const res = await fetch("/api/models", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.models)) {
        setModels(data.models);
      }
      if (data.capabilities) {
        setCapabilities({
          webResearch: Boolean(data.capabilities.webResearch),
          imageGen: Boolean(data.capabilities.imageGen),
        });
      }
      if (typeof data.hasConfiguredModels === "boolean") {
        setHasConfiguredModels(data.hasConfiguredModels);
      } else if (Array.isArray(data.models)) {
        setHasConfiguredModels(data.models.length > 0);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    let active = true;
    (async () => {
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (meRes.status === 401) {
          router.replace("/auth/sign-in");
          return;
        }
        if (meRes.ok && active) {
          const data = await meRes.json();
          if (data.user) setUser(data.user);
          if (data.preferences) {
            const prefs = data.preferences as UserPreferenceDTO;
            setPreferences(prefs);
            if (prefs.theme) setTheme(prefs.theme);
            if (prefs.fontSize) setFontSize(prefs.fontSize);
            if (typeof prefs.reducedMotion === "boolean") setReducedMotion(prefs.reducedMotion);
            if (typeof prefs.sidebarCollapsed === "boolean") {
              setSidebarCollapsed(prefs.sidebarCollapsed);
            }
            if (prefs.preferredModelId) {
              setSelectedModelId(prefs.preferredModelId);
            }
          }
        }
        await Promise.all([refreshConversations(), refreshProjects(), refreshModels()]);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [refreshConversations, refreshModels, refreshProjects, router, setFontSize, setReducedMotion, setTheme]);

  // Global Cmd+K / Ctrl+K shortcut for SearchModal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sidebarCollapsed: next }),
      }).catch(() => {});
      return next;
    });
  }, []);

  const upsertConversation = useCallback((conv: ConversationDTO) => {
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === conv.id);
      if (idx === -1) return [conv, ...prev];
      const next = [...prev];
      next[idx] = { ...next[idx], ...conv };
      return next.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    });
  }, []);

  const removeConversation = useCallback((id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const openCodeInCanvas = useCallback(
    (opts: {
      title: string;
      kind: string;
      language: string;
      content: string;
      conversationId?: string | null;
    }) => {
      const now = new Date().toISOString();
      const tempId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const localArtifact: ArtifactDTO = {
        id: tempId,
        conversationId: opts.conversationId ?? activeConversationId ?? null,
        projectId: null,
        title: opts.title,
        kind: opts.kind,
        language: opts.language,
        currentVersion: 1,
        versions: [
          {
            id: `${tempId}-v1`,
            version: 1,
            content: opts.content,
            summary: "Opened from conversation",
            createdAt: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      setActiveArtifacts((prev) => {
        // Reuse existing artifact if identical content & language already open
        const existing = prev.find((a) => {
          const latest = a.versions[a.versions.length - 1];
          return latest?.content === opts.content && a.language === opts.language;
        });
        if (existing) {
          setSelectedArtifactId(existing.id);
          return prev;
        }
        setSelectedArtifactId(localArtifact.id);
        return [...prev, localArtifact];
      });
      setCanvasOpen(true);
    },
    [activeConversationId]
  );

  const signOut = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      toast("Signed out of Aster", "info");
    } catch {
      // still redirect
    }
    router.replace("/auth/sign-in");
  }, [router, toast]);

  return (
    <WorkspaceContext.Provider
      value={{
        user,
        preferences,
        loading,
        conversations,
        projects,
        models,
        capabilities,
        hasConfiguredModels,
        sidebarCollapsed,
        toggleSidebar,
        mobileMenuOpen,
        setMobileMenuOpen,
        searchOpen,
        setSearchOpen,
        activeConversationId,
        setActiveConversationId,
        activeProjectId,
        setActiveProjectId,
        isTemporaryChat,
        setIsTemporaryChat,
        selectedModelId,
        setSelectedModelId,
        activeArtifacts,
        setActiveArtifacts,
        selectedArtifactId,
        setSelectedArtifactId,
        canvasOpen,
        setCanvasOpen,
        openCodeInCanvas,
        refreshConversations,
        refreshProjects,
        refreshModels,
        refreshUser,
        upsertConversation,
        removeConversation,
        signOut,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return ctx;
}
