"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Copy,
  Check,
  RotateCcw,
  ThumbsUp,
  ThumbsDown,
  Volume2,
  VolumeX,
  ArrowDown,
  Brain,
  ChevronDown,
  ChevronRight,
  Globe,
  ExternalLink,
  Pencil,
  X,
  FileText,
  Download,
  Sparkles,
  Image as ImageIcon,
  Code2,
  Search,
  FileSearch,
  ListChecks,
  Lightbulb,
  AlertCircle,
  Play,
  EyeOff,
  Loader2,
  PanelRightOpen,
} from "lucide-react";
import { useWorkspace } from "./WorkspaceProvider";
import { MessageComposer, type ComposerSubmitPayload } from "./MessageComposer";
import { MarkdownRenderer } from "./MarkdownRenderer";
import {
  AsterOrbitalStar,
  AsterStar,
  AsterLoadingSpinner,
} from "@/components/brand/AsterLogo";
import { useToast } from "@/components/providers/ToastProvider";
import type {
  ArtifactDTO,
  ConversationDTO,
  GeneratedImageItem,
  MessageDTO,
  ToolCallItem,
} from "@/types/aster";
import { cn, formatBytes, getTimeGreeting } from "@/lib/utils";

// Module-level scroll position memory per conversation ID
const conversationScrollMap = new Map<string, number>();

interface ChatViewProps {
  conversationId?: string;
}

export function ChatView({ conversationId: initialConvId }: ChatViewProps) {
  const {
    user,
    capabilities,
    hasConfiguredModels,
    isTemporaryChat,
    setIsTemporaryChat,
    setActiveConversationId,
    setActiveProjectId,
    activeArtifacts,
    setActiveArtifacts,
    setSelectedArtifactId,
    setCanvasOpen,
    openCodeInCanvas,
    upsertConversation,
    refreshConversations,
  } = useWorkspace();
  const { toast } = useToast();

  const [conversationId, setConversationId] = useState<string | null>(initialConvId ?? null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(Boolean(initialConvId));
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [lastPayload, setLastPayload] = useState<ComposerSubmitPayload | null>(null);

  const [externalPrompt, setExternalPrompt] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [expandedReasoning, setExpandedReasoning] = useState<Record<string, boolean>>({});
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [lightboxImage, setLightboxImage] = useState<GeneratedImageItem | null>(null);
  const [regeneratingImageUrl, setRegeneratingImageUrl] = useState<string | null>(null);

  // Intelligent scroll state
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const justCreatedIdRef = useRef<string | null>(null);

  // Sync prop conversationId -> internal state
  useEffect(() => {
    const nextId = initialConvId ?? null;
    setConversationId(nextId);
    setActiveConversationId(nextId);
    if (!nextId) {
      setMessages([]);
      setActiveArtifacts([]);
      setCanvasOpen(false);
      setActiveProjectId(null);
      setLoadError(null);
      setStreamError(null);
      setLoadingConversation(false);
    }
  }, [initialConvId, setActiveArtifacts, setActiveConversationId, setActiveProjectId, setCanvasOpen]);

  // Handle explicit "New chat" click immediately — even when the current chat was
  // created via history.replaceState (where Next.js router already thinks pathname is /chat).
  useEffect(() => {
    const onNewChat = () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      justCreatedIdRef.current = null;
      setIsStreaming(false);
      setConversationId(null);
      setActiveConversationId(null);
      setActiveProjectId(null);
      setMessages([]);
      setActiveArtifacts([]);
      setSelectedArtifactId(null);
      setCanvasOpen(false);
      setLoadError(null);
      setStreamError(null);
      setLastPayload(null);
      setLoadingConversation(false);
    };
    window.addEventListener("aster:new-chat", onNewChat);
    return () => window.removeEventListener("aster:new-chat", onNewChat);
  }, [setActiveArtifacts, setActiveConversationId, setActiveProjectId, setCanvasOpen, setSelectedArtifactId]);

  // Fetch conversation history when navigating to /chat/[id]
  useEffect(() => {
    if (!initialConvId) return;
    if (justCreatedIdRef.current === initialConvId) {
      justCreatedIdRef.current = null;
      return;
    }

    let cancelled = false;
    setLoadingConversation(true);
    setLoadError(null);
    setStreamError(null);

    (async () => {
      try {
        const res = await fetch(`/api/conversations/${initialConvId}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Conversation not found");
        }
        const data = await res.json();
        if (cancelled) return;

        const conv = data.conversation as
          | (ConversationDTO & { messages?: MessageDTO[]; artifacts?: ArtifactDTO[] })
          | undefined;
        const msgs = (
          Array.isArray(data.messages)
            ? data.messages
            : Array.isArray(conv?.messages)
            ? conv.messages
            : []
        ) as MessageDTO[];
        const arts = (
          Array.isArray(data.artifacts)
            ? data.artifacts
            : Array.isArray(conv?.artifacts)
            ? conv.artifacts
            : []
        ) as ArtifactDTO[];

        setMessages(msgs);
        setActiveArtifacts(arts);
        setSelectedArtifactId(arts.length ? arts[arts.length - 1].id : null);
        setActiveProjectId(conv?.projectId ?? null);
        if (conv) {
          setIsTemporaryChat(Boolean(conv.isTemporary));
        }

        // Restore saved scroll position or scroll to bottom
        requestAnimationFrame(() => {
          const el = scrollContainerRef.current;
          if (!el) return;
          const savedPos = conversationScrollMap.get(initialConvId);
          if (typeof savedPos === "number") {
            el.scrollTop = savedPos;
            const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            isNearBottomRef.current = near;
            setShowJumpToLatest(!near);
          } else {
            el.scrollTop = el.scrollHeight;
            isNearBottomRef.current = true;
            setShowJumpToLatest(false);
          }
        });
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load conversation");
        }
      } finally {
        if (!cancelled) setLoadingConversation(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialConvId, setActiveArtifacts, setActiveProjectId, setIsTemporaryChat, setSelectedArtifactId]);

  // Cancel any active speech synthesis on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Scroll handler — tracks isNearBottom (< 80px) & preserves per-conversation scrollTop
  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (conversationId) {
      conversationScrollMap.set(conversationId, el.scrollTop);
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    isNearBottomRef.current = nearBottom;
    setShowJumpToLatest(!nearBottom);
  }, [conversationId]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = scrollContainerRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    setShowJumpToLatest(false);
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  // Auto-scroll ONLY when isNearBottom is true during streaming
  useEffect(() => {
    if (!isStreaming) return;
    if (!isNearBottomRef.current) return;
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isStreaming]);

  const stopGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
  }, []);

  const streamChat = useCallback(
    async (
      payload: ComposerSubmitPayload,
      options?: {
        skipOptimisticUser?: boolean;
        overrideConversationId?: string | null;
      }
    ) => {
      if (isStreaming) return;
      setStreamError(null);
      setLastPayload(payload);

      const targetConvId =
        options?.overrideConversationId !== undefined
          ? options.overrideConversationId
          : conversationId;

      const now = new Date().toISOString();
      const tempUserId = `temp-user-${Date.now()}`;
      const tempAssistantId = `temp-asst-${Date.now()}`;

      const optimisticUser: MessageDTO = {
        id: tempUserId,
        conversationId: targetConvId || "pending",
        role: "user",
        content: payload.content,
        attachments: payload.attachments,
        toolCalls: [],
        generatedImages: [],
        createdAt: now,
      };

      const optimisticAssistant: MessageDTO = {
        id: tempAssistantId,
        conversationId: targetConvId || "pending",
        role: "assistant",
        content: "",
        reasoning: "",
        attachments: [],
        toolCalls: [],
        generatedImages: [],
        createdAt: now,
      };

      setMessages((prev) =>
        options?.skipOptimisticUser
          ? [...prev, optimisticAssistant]
          : [...prev, optimisticUser, optimisticAssistant]
      );

      // Snap to bottom when user sends a new prompt
      isNearBottomRef.current = true;
      setShowJumpToLatest(false);
      requestAnimationFrame(() => {
        const el = scrollContainerRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      });

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);

      let activeConvId = targetConvId;

      try {
        const res = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: targetConvId || undefined,
            content: payload.content,
            attachmentIds: payload.attachments.map((a) => a.fileId),
            modelId: payload.modelId === "auto" ? undefined : payload.modelId,
            deepReasoning: payload.reasoning,
            webResearch: payload.webResearch,
            isTemporary: isTemporaryChat,
          }),
        });

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(
            errBody.error ||
              errBody.message ||
              `Request failed with status ${res.status}`
          );
        }

        if (!res.body) {
          throw new Error("Streaming response body was empty");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || !line.startsWith("data:")) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr || jsonStr === "[DONE]") continue;

            let event: Record<string, unknown>;
            try {
              event = JSON.parse(jsonStr);
            } catch {
              continue;
            }

            const type = String(event.type || "");

            if (type === "meta") {
              const newConvId =
                typeof event.conversationId === "string" ? event.conversationId : null;
              const modelName =
                typeof event.modelName === "string" ? event.modelName : undefined;
              const userMessageId =
                typeof event.userMessageId === "string" ? event.userMessageId : null;
              const assistantMessageId =
                typeof event.assistantMessageId === "string"
                  ? event.assistantMessageId
                  : null;
              const title =
                typeof event.title === "string"
                  ? event.title
                  : payload.content.slice(0, 60) || "New conversation";

              if (newConvId && !activeConvId) {
                activeConvId = newConvId;
                justCreatedIdRef.current = newConvId;
                setConversationId(newConvId);
                setActiveConversationId(newConvId);
                window.history.replaceState(null, "", `/chat/${newConvId}`);
                if (!isTemporaryChat) {
                  upsertConversation({
                    id: newConvId,
                    title,
                    projectId: null,
                    modelId: payload.modelId === "auto" ? null : payload.modelId,
                    isPinned: false,
                    isArchived: false,
                    isTemporary: isTemporaryChat,
                    createdAt: now,
                    updatedAt: now,
                  });
                }
              }

              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id === tempUserId && userMessageId) {
                    return {
                      ...m,
                      id: userMessageId,
                      conversationId: activeConvId || m.conversationId,
                    };
                  }
                  if (m.id === tempAssistantId) {
                    return {
                      ...m,
                      id: assistantMessageId || m.id,
                      modelName: modelName || m.modelName,
                      conversationId: activeConvId || m.conversationId,
                    };
                  }
                  return m;
                })
              );
            } else if (type === "tool") {
              const rawTc = (event.toolCall as Record<string, unknown> | undefined) ?? event;
              const toolItem: ToolCallItem = {
                id: String(rawTc.id || `tool-${Date.now()}`),
                tool: String(rawTc.tool || "web_research"),
                status:
                  rawTc.status === "completed" || rawTc.status === "error"
                    ? rawTc.status
                    : "running",
                summary: typeof rawTc.summary === "string" ? rawTc.summary : undefined,
                sources: Array.isArray(rawTc.sources)
                  ? (rawTc.sources as ToolCallItem["sources"])
                  : undefined,
              };
              setMessages((prev) => {
                const next = [...prev];
                const last = next[next.length - 1];
                if (last && last.role === "assistant") {
                  const existingIdx = last.toolCalls.findIndex(
                    (t) => t.id === toolItem.id || t.tool === toolItem.tool
                  );
                  const updatedTools =
                    existingIdx >= 0
                      ? last.toolCalls.map((t, idx) =>
                          idx === existingIdx ? { ...t, ...toolItem } : t
                        )
                      : [...last.toolCalls, toolItem];
                  next[next.length - 1] = { ...last, toolCalls: updatedTools };
                }
                return next;
              });
            } else if (type === "reasoning") {
              const chunk = String(event.delta ?? event.content ?? event.text ?? "");
              if (chunk) {
                setMessages((prev) => {
                  const next = [...prev];
                  const last = next[next.length - 1];
                  if (last && last.role === "assistant") {
                    next[next.length - 1] = {
                      ...last,
                      reasoning: (last.reasoning || "") + chunk,
                    };
                  }
                  return next;
                });
              }
            } else if (type === "delta") {
              const chunk = String(event.delta ?? event.content ?? event.text ?? "");
              if (chunk) {
                setMessages((prev) => {
                  const next = [...prev];
                  const last = next[next.length - 1];
                  if (last && last.role === "assistant") {
                    next[next.length - 1] = {
                      ...last,
                      content: last.content + chunk,
                    };
                  }
                  return next;
                });
              }
            } else if (type === "artifact" && event.artifact) {
              const art = event.artifact as ArtifactDTO;
              setActiveArtifacts((prev) => {
                const idx = prev.findIndex((a) => a.id === art.id);
                if (idx >= 0) {
                  const copy = [...prev];
                  copy[idx] = art;
                  return copy;
                }
                return [...prev, art];
              });
              setSelectedArtifactId(art.id);
              setCanvasOpen(true);
            } else if (type === "done") {
              const finalMsg = event.message as MessageDTO | undefined;
              const finalMsgId =
                typeof event.messageId === "string"
                  ? event.messageId
                  : finalMsg?.id;
              const finalImages = Array.isArray(finalMsg?.generatedImages)
                ? finalMsg.generatedImages
                : undefined;

              setMessages((prev) => {
                const next = [...prev];
                const last = next[next.length - 1];
                if (last && last.role === "assistant") {
                  next[next.length - 1] = {
                    ...last,
                    id: finalMsgId || last.id,
                    modelName: finalMsg?.modelName || last.modelName,
                    generatedImages: finalImages ?? last.generatedImages,
                  };
                }
                return next;
              });

              if (!isTemporaryChat) {
                refreshConversations();
              }
            } else if (type === "error") {
              const errMsg = String(
                event.error ?? event.message ?? "Generation failed"
              );
              setStreamError(errMsg);
            }
          }
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          toast("Generation stopped", "info");
        } else {
          const msg = err instanceof Error ? err.message : "Failed to stream response";
          setStreamError(msg);
          // Remove empty placeholder assistant message on immediate failure
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === "assistant" && !last.content && !last.reasoning) {
              return prev.slice(0, -1);
            }
            return prev;
          });
        }
      } finally {
        abortControllerRef.current = null;
        setIsStreaming(false);
      }
    },
    [
      conversationId,
      isStreaming,
      isTemporaryChat,
      refreshConversations,
      setActiveArtifacts,
      setActiveConversationId,
      setCanvasOpen,
      setSelectedArtifactId,
      toast,
      upsertConversation,
    ]
  );

  const handleCopyMessage = async (msg: MessageDTO) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast("Failed to copy message", "error");
    }
  };

  const handleFeedback = async (msg: MessageDTO, feedback: "up" | "down") => {
    const nextFeedback = msg.feedback === feedback ? null : feedback;
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, feedback: nextFeedback } : m))
    );
    if (msg.id.startsWith("temp-")) return;
    try {
      const res = await fetch(`/api/messages/${msg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedback: nextFeedback }),
      });
      if (!res.ok) throw new Error();
    } catch {
      toast("Could not save feedback", "error");
    }
  };

  const handleReadAloud = (msg: MessageDTO) => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      toast("Text-to-speech is not supported in this browser", "info");
      return;
    }
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(msg.content);
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utterance);
  };

  const handleRegenerate = (msgIndex: number) => {
    if (isStreaming) return;
    // Find the nearest preceding user message
    let userMsg: MessageDTO | null = null;
    for (let i = msgIndex - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        userMsg = messages[i];
        break;
      }
    }
    if (!userMsg) return;

    streamChat(
      {
        content: userMsg.content,
        attachments: userMsg.attachments || [],
        modelId: lastPayload?.modelId || "auto",
        reasoning: lastPayload?.reasoning || false,
        webResearch: lastPayload?.webResearch || false,
      },
      { skipOptimisticUser: true }
    );
  };

  const handleContinue = () => {
    if (isStreaming) return;
    streamChat({
      content: "Continue from where you left off.",
      attachments: [],
      modelId: lastPayload?.modelId || "auto",
      reasoning: lastPayload?.reasoning || false,
      webResearch: false,
    });
  };

  const handleSaveEdit = async (msg: MessageDTO) => {
    const trimmed = editingContent.trim();
    setEditingMsgId(null);
    if (!trimmed || trimmed === msg.content) return;

    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, content: trimmed } : m))
    );

    if (!msg.id.startsWith("temp-")) {
      try {
        const res = await fetch(`/api/messages/${msg.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: trimmed }),
        });
        if (!res.ok) throw new Error();
        toast("Message updated", "success");
      } catch {
        toast("Failed to save edit", "error");
      }
    }
  };

  const handleRegenerateImage = async (img: GeneratedImageItem, msgId: string) => {
    if (regeneratingImageUrl) return;
    setRegeneratingImageUrl(img.url);
    try {
      const res = await fetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: img.prompt,
          size: "1024x1024",
          conversationId: conversationId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const newImages: GeneratedImageItem[] = Array.isArray(data.images)
        ? data.images
        : data.image
        ? [data.image]
        : [];
      if (!res.ok || newImages.length === 0) {
        throw new Error(data.error || "Image regeneration failed");
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, generatedImages: [...m.generatedImages, ...newImages] }
            : m
        )
      );
      toast("Generated new variation", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Image regeneration failed", "error");
    } finally {
      setRegeneratingImageUrl(null);
    }
  };

  const greetingName = (() => {
    const fullName = user?.name?.trim() || "";
    const words = fullName ? fullName.split(/\s+/) : [];
    const customFirst = user?.firstName?.trim() || "";

    if (customFirst && words.length > 0 && customFirst !== words[0]) {
      return customFirst;
    }
    if (words.length >= 1 && words.length <= 2) {
      return words[0];
    }
    if (words.length >= 3) {
      return fullName;
    }
    return customFirst || "there";
  })();
  const greeting = `${getTimeGreeting()}, ${greetingName}.`;

  const quickActions = [
    ...(capabilities.imageGen
      ? [
          {
            label: "Create an image",
            icon: ImageIcon,
            prompt: "Create a detailed visual concept of ",
          },
        ]
      : []),
    {
      label: "Write code",
      icon: Code2,
      prompt: "Write a clean, well-structured ",
    },
    ...(capabilities.webResearch
      ? [
          {
            label: "Research a topic",
            icon: Search,
            prompt: "Give me a clear, structured deep dive on ",
          },
        ]
      : []),
    {
      label: "Analyze a document",
      icon: FileSearch,
      prompt: "Analyze the key insights, risks, and action items from ",
    },
    {
      label: "Plan a project",
      icon: ListChecks,
      prompt: "Help me plan a project with milestones and deliverables for ",
    },
    {
      label: "Brainstorm ideas",
      icon: Lightbulb,
      prompt: "Brainstorm creative, practical ideas for ",
    },
  ];

  // Loading state for existing conversation
  if (loadingConversation) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-sm text-[var(--text-muted)]">
        <AsterLoadingSpinner size={28} />
        <span>Loading conversation...</span>
      </div>
    );
  }

  // Error state for missing conversation
  if (loadError) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-4">
        <div className="w-11 h-11 rounded-full bg-[var(--status-error)]/10 border border-[var(--status-error)]/30 flex items-center justify-center text-[var(--status-error)]">
          <AlertCircle className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-medium text-[var(--text-primary)]">
            Unable to load conversation
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1">{loadError}</p>
        </div>
        <Link
          href="/chat"
          className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium hover:bg-[var(--accent-hover)] transition-colors"
        >
          Start a new chat
        </Link>
      </div>
    );
  }

  // =========================================================================
  // WELCOME STATE (No messages yet)
  // =========================================================================
  if (messages.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pb-12 overflow-y-auto aster-atmosphere">
        <div className="w-full max-w-[740px] flex flex-col items-center">
          <AsterOrbitalStar size={96} className="mb-5" />

          {isTemporaryChat && (
            <div className="mb-4 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--accent-muted)] border border-[var(--border-strong)] text-xs text-[var(--accent)]">
              <EyeOff className="w-3.5 h-3.5" />
              <span>Temporary chat — memory won&apos;t be used or updated</span>
            </div>
          )}

          <h1 className="text-2xl sm:text-[32px] font-medium tracking-[-0.02em] text-[var(--text-primary)] text-center">
            {greeting}
          </h1>
          <p className="mt-2 mb-8 text-[15px] text-[var(--text-secondary)] text-center">
            What would you like to create today?
          </p>

          <MessageComposer
            conversationId={null}
            isStreaming={isStreaming}
            externalPrompt={externalPrompt}
            onExternalPromptConsumed={() => setExternalPrompt(null)}
            onSubmit={(payload) => streamChat(payload)}
            onStop={stopGeneration}
          />

          {/* Capability-Aware Quick Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {quickActions.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.label}
                  type="button"
                  onClick={() => setExternalPrompt(act.prompt)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--bg-surface)]/80 hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-default)] text-xs sm:text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all"
                >
                  <Icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>{act.label}</span>
                </button>
              );
            })}
          </div>

          {!hasConfiguredModels && (
            <div className="mt-6 w-full max-w-[540px] flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--status-warning)]/30 text-xs text-[var(--text-secondary)]">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0" />
                <span>
                  {user?.role === "ADMIN"
                    ? "Connect an AI provider in Management to start chatting."
                    : "No AI provider configured yet. Ask your administrator to connect one."}
                </span>
              </div>
              {user?.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className="shrink-0 px-3 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-medium hover:bg-[var(--accent-hover)] transition-colors"
                >
                  Configure
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // ACTIVE CONVERSATION STATE
  // =========================================================================
  return (
    <div className="flex-1 flex flex-col min-h-0 relative overflow-hidden">
      {/* Scrollable Message List */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 sm:px-6 pt-6 pb-8"
      >
        <div className="max-w-[820px] mx-auto space-y-7">
          {isTemporaryChat && (
            <div className="flex justify-center">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                <EyeOff className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Temporary chat · Memory disabled</span>
              </div>
            </div>
          )}

          {messages.map((msg, idx) => {
            const isUser = msg.role === "user";
            const isLastAssistant = !isUser && idx === messages.length - 1;
            const isThisStreaming = isLastAssistant && isStreaming;

            if (isUser) {
              const isEditing = editingMsgId === msg.id;
              return (
                <div key={msg.id} className="flex flex-col items-end group">
                  {/* Attachments */}
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="flex flex-wrap justify-end gap-2 mb-2 max-w-[85%]">
                      {msg.attachments.map((att) => {
                        const isImg = att.mimeType.startsWith("image/");
                        return isImg ? (
                          <a
                            key={att.fileId}
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block rounded-xl overflow-hidden border border-[var(--border-default)] hover:border-[var(--border-strong)] transition-colors"
                          >
                            <img
                              src={att.url}
                              alt={att.name}
                              className="max-h-48 max-w-[240px] object-cover"
                            />
                          </a>
                        ) : (
                          <a
                            key={att.fileId}
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                            <span className="truncate max-w-[180px]">{att.name}</span>
                            <span className="text-[var(--text-muted)]">
                              {formatBytes(att.size)}
                            </span>
                          </a>
                        );
                      })}
                    </div>
                  )}

                  {/* User Message Bubble */}
                  {isEditing ? (
                    <div className="w-full max-w-[680px] rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-3 space-y-2.5">
                      <textarea
                        autoFocus
                        rows={3}
                        value={editingContent}
                        onChange={(e) => setEditingContent(e.target.value)}
                        className="w-full bg-transparent text-[15px] leading-relaxed text-[var(--text-primary)] resize-none focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingMsgId(null)}
                          className="px-3 py-1 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(msg)}
                          className="px-3 py-1 rounded-lg text-xs font-medium bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="max-w-[85%] sm:max-w-[78%] rounded-2xl rounded-tr-sm px-4 py-3 bg-[var(--bg-user-bubble)] border border-[var(--border-subtle)] text-[var(--chat-body-size,16px)] font-normal leading-[1.62] text-[var(--text-primary)] whitespace-pre-wrap break-words">
                      {msg.content}
                    </div>
                  )}

                  {/* User hover actions */}
                  {!isEditing && (
                    <div className="flex items-center gap-1 mt-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg)}
                        className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                        title="Copy message"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-[var(--status-success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsgId(msg.id);
                          setEditingContent(msg.content);
                        }}
                        className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                        title="Edit message"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            // Assistant Message
            const reasoningOpen = Boolean(expandedReasoning[msg.id]);
            const hasReasoning = Boolean(msg.reasoning && msg.reasoning.trim().length > 0);
            const hasTools = Boolean(msg.toolCalls && msg.toolCalls.length > 0);
            const hasImages = Boolean(msg.generatedImages && msg.generatedImages.length > 0);

            return (
              <div key={msg.id} className="group">
                {/* Assistant Header */}
                <div className="flex items-center gap-2 mb-2">
                  <AsterStar size={20} animated={isThisStreaming} />
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    Aster
                  </span>
                  {msg.modelName && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                      {msg.modelName}
                    </span>
                  )}
                </div>

                <div className="pl-7 space-y-3">
                  {/* Tool Calls / Sources */}
                  {hasTools && (
                    <div className="space-y-2">
                      {msg.toolCalls.map((tc) => (
                        <div
                          key={tc.id}
                          className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                            {tc.status === "running" ? (
                              <Loader2 className="w-3.5 h-3.5 text-[var(--accent)] animate-spin shrink-0" />
                            ) : (
                              <Globe className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                            )}
                            <span className="font-medium text-[var(--text-primary)] capitalize">
                              {tc.tool.replace(/_/g, " ")}
                            </span>
                            {tc.summary && (
                              <span className="text-[var(--text-muted)] truncate">
                                · {tc.summary}
                              </span>
                            )}
                          </div>

                          {tc.sources && tc.sources.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {tc.sources.map((src, sIdx) => (
                                <a
                                  key={`${tc.id}-src-${sIdx}`}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] max-w-[240px] transition-colors"
                                >
                                  <span className="truncate">{src.title || src.url}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Collapsible Reasoning Trace */}
                  {hasReasoning && (
                    <div className="rounded-xl bg-[var(--bg-surface)]/70 border border-[var(--border-subtle)] overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReasoning((prev) => ({
                            ...prev,
                            [msg.id]: !prev[msg.id],
                          }))
                        }
                        className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <Brain
                          className={cn(
                            "w-3.5 h-3.5 text-[var(--accent)]",
                            isThisStreaming && !msg.content && "animate-pulse"
                          )}
                        />
                        <span className="font-medium">
                          {isThisStreaming && !msg.content ? "Thinking..." : "Reasoning"}
                        </span>
                        {reasoningOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 ml-auto text-[var(--text-muted)]" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 ml-auto text-[var(--text-muted)]" />
                        )}
                      </button>
                      {reasoningOpen && (
                        <div className="px-3.5 pb-3 pt-1 border-t border-[var(--border-subtle)] text-xs leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap font-mono">
                          {msg.reasoning}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Assistant Body Content */}
                  {msg.content ? (
                    <MarkdownRenderer
                      content={msg.content}
                      onOpenInCanvas={(opts) =>
                        openCodeInCanvas({ ...opts, conversationId })
                      }
                    />
                  ) : isThisStreaming ? (
                    <div className="flex items-center gap-2 py-1 text-sm text-[var(--text-muted)]">
                      <span className="inline-block w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
                      <span>Aster is thinking...</span>
                    </div>
                  ) : null}

                  {/* Generated Images Gallery */}
                  {hasImages && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {msg.generatedImages.map((img, iIdx) => (
                        <div
                          key={`${img.fileId || img.url}-${iIdx}`}
                          className="group/img relative rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)]"
                        >
                          <img
                            src={img.url}
                            alt={img.prompt || "Generated image"}
                            onClick={() => setLightboxImage(img)}
                            className="w-full h-auto max-h-[380px] object-cover cursor-zoom-in"
                          />
                          <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between gap-2 opacity-0 group-hover/img:opacity-100 transition-opacity">
                            <span className="text-[11px] text-white/90 truncate">
                              {img.prompt}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={img.url}
                                download={`aster-image-${iIdx + 1}.png`}
                                className="p-1.5 rounded-lg bg-black/50 hover:bg-black/75 text-white"
                                title="Download image"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                disabled={regeneratingImageUrl === img.url}
                                onClick={() => handleRegenerateImage(img, msg.id)}
                                className="p-1.5 rounded-lg bg-black/50 hover:bg-black/75 text-white"
                                title="Regenerate variation"
                              >
                                <RotateCcw
                                  className={cn(
                                    "w-3.5 h-3.5",
                                    regeneratingImageUrl === img.url && "animate-spin"
                                  )}
                                />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Artifacts chip shortcut on the last message if artifacts exist */}
                  {isLastAssistant && activeArtifacts.length > 0 && !isThisStreaming && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {activeArtifacts.map((art) => (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() => {
                            setSelectedArtifactId(art.id);
                            setCanvasOpen(true);
                          }}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs text-[var(--text-primary)] transition-all"
                        >
                          <PanelRightOpen className="w-3.5 h-3.5 text-[var(--accent)]" />
                          <span className="font-medium">{art.title}</span>
                          <span className="text-[var(--text-muted)]">v{art.currentVersion}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Subtle Assistant Action Bar */}
                  {!isThisStreaming && msg.content && (
                    <div className="flex items-center gap-1 pt-0.5 text-[var(--text-muted)]">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg)}
                        className="p-1.5 rounded-lg hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                        title="Copy response"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-[var(--status-success)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRegenerate(idx)}
                        className="p-1.5 rounded-lg hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                        title="Regenerate response"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleFeedback(msg, "up")}
                        className={cn(
                          "p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors",
                          msg.feedback === "up"
                            ? "text-[var(--accent)]"
                            : "hover:text-[var(--text-primary)]"
                        )}
                        title="Good response"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleFeedback(msg, "down")}
                        className={cn(
                          "p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors",
                          msg.feedback === "down"
                            ? "text-[var(--status-error)]"
                            : "hover:text-[var(--text-primary)]"
                        )}
                        title="Needs improvement"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>

                      {isLastAssistant && (
                        <button
                          type="button"
                          onClick={handleContinue}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                          title="Continue generating"
                        >
                          <Play className="w-3 h-3" />
                          <span>Continue</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleReadAloud(msg)}
                        className={cn(
                          "p-1.5 rounded-lg hover:bg-[var(--bg-hover)] transition-colors",
                          speakingId === msg.id
                            ? "text-[var(--accent)]"
                            : "hover:text-[var(--text-primary)]"
                        )}
                        title={speakingId === msg.id ? "Stop reading" : "Read aloud"}
                      >
                        {speakingId === msg.id ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Stream Error Banner with Retry */}
          {streamError && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[var(--status-error)]/10 border border-[var(--status-error)]/30 text-sm text-[var(--status-error)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{streamError}</span>
              </div>
              {lastPayload && (
                <button
                  type="button"
                  onClick={() => streamChat(lastPayload, { skipOptimisticUser: true })}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--status-error)]/20 hover:bg-[var(--status-error)]/30 text-xs font-medium transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Floating "Jump to latest" pill button */}
      {showJumpToLatest && (
        <div className="pointer-events-none absolute bottom-[124px] inset-x-0 flex justify-center z-20">
          <button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full aster-glass border border-[var(--border-default)] hover:border-[var(--border-strong)] shadow-[var(--shadow-elevated)] text-xs font-medium text-[var(--text-primary)] transition-all"
          >
            <ArrowDown className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Jump to latest</span>
          </button>
        </div>
      )}

      {/* Docked Bottom Composer */}
      <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2 bg-gradient-to-t from-[var(--bg-main)] via-[var(--bg-main)]/95 to-transparent">
        <div className="max-w-[820px] mx-auto space-y-2">
          {!hasConfiguredModels && !streamError && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--status-warning)]/30 text-xs text-[var(--text-secondary)]">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0" />
                <span className="truncate">
                  {user?.role === "ADMIN"
                    ? "Connect an AI provider in Management to continue chatting."
                    : "No AI provider configured yet. Ask your administrator to connect one."}
                </span>
              </div>
              {user?.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-medium hover:bg-[var(--accent-hover)] transition-colors"
                >
                  Configure
                </Link>
              )}
            </div>
          )}
          <MessageComposer
            conversationId={conversationId}
            isStreaming={isStreaming}
            onSubmit={(payload) => streamChat(payload)}
            onStop={stopGeneration}
          />
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-8"
          onClick={() => setLightboxImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-4xl w-full flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute -top-2 -right-2 p-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.prompt}
              className="max-h-[76vh] w-auto rounded-2xl border border-[var(--border-default)] shadow-2xl"
            />
            <div className="w-full max-w-2xl flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] text-xs">
              <span className="text-[var(--text-secondary)] truncate">
                {lightboxImage.prompt}
              </span>
              <a
                href={lightboxImage.url}
                download="aster-generated.png"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-medium hover:bg-[var(--accent-hover)] shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
