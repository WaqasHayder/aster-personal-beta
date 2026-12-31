import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { readStoredFile } from "@/lib/storage";
import { chatStream, runWebResearch } from "@/lib/ai/providers";
import { redactAsterV3Secrets } from "@/lib/ai/aster-v3-colab";
import {
  buildSystemPrompt,
  extractArtifactsFromContent,
  resolveVerifiedModel,
} from "@/lib/ai/router";
import type { ChatImagePart, ChatInputMessage, WebSearchResult } from "@/lib/ai/types";
import type { AttachmentItem, ToolCallItem } from "@/types/aster";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const chatStreamSchema = z
  .object({
    conversationId: z.string().trim().min(1).nullable().optional(),
    projectId: z.string().trim().min(1).nullable().optional(),
    content: z.string().trim().max(100_000).default(""),
    modelId: z.string().trim().min(1).nullable().optional(),
    attachmentIds: z.array(z.string().trim().min(1)).max(10).optional(),
    webResearch: z.boolean().optional(),
    deepReasoning: z.boolean().optional(),
    isTemporary: z.boolean().optional(),
  })
  .refine(
    (d) => d.content.length > 0 || (d.attachmentIds?.length ?? 0) > 0,
    { message: "Message cannot be empty." }
  );

function deriveTitle(content: string): string {
  const cleaned = content.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 60) return cleaned || "New conversation";
  return `${cleaned.slice(0, 57).trim()}...`;
}

function isImageFileMeta(f: {
  kind?: string | null;
  mimeType?: string | null;
  name?: string | null;
}): boolean {
  const kind = (f.kind || "").toLowerCase();
  const mime = (f.mimeType || "").toLowerCase();
  const name = (f.name || "").toLowerCase();
  return (
    kind === "image" ||
    kind === "generated_image" ||
    mime.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(name)
  );
}

function normalizeImageMimeType(mimeType: string, name: string): string {
  const cleanMime = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (cleanMime.startsWith("image/")) return cleanMime;
  const lower = (name || "").toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".bmp")) return "image/bmp";
  return "image/png";
}

function parseAttachmentList(raw: string | null | undefined): AttachmentItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AttachmentItem[]) : [];
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`chat:stream:${auth.user.id}`, 30, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  let parsedBody: z.infer<typeof chatStreamSchema>;
  try {
    const body = await req.json();
    const parsed = chatStreamSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid chat request." },
        { status: 400 }
      );
    }
    parsedBody = parsed.data;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const {
    conversationId,
    projectId,
    content,
    modelId,
    attachmentIds = [],
    webResearch = false,
    deepReasoning = false,
    isTemporary = false,
  } = parsedBody;

  // Load user preferences
  const preferences = await prisma.userPreference.findUnique({
    where: { userId: auth.user.id },
  });

  // Load attachments owned by this user
  const storedFiles =
    attachmentIds.length > 0
      ? await prisma.storedFile.findMany({
          where: {
            id: { in: attachmentIds },
            userId: auth.user.id,
          },
        })
      : [];

  const hasImages = storedFiles.some((f) => isImageFileMeta(f));

  const requestedCapability = hasImages
    ? "vision"
    : deepReasoning
    ? "reasoning"
    : "general";

  // Resolve a verified, enabled model BEFORE creating/streaming
  const resolvedModel = await resolveVerifiedModel({
    requestedModelId: modelId,
    preferredModelId: preferences?.preferredModelId,
    capability: requestedCapability,
  });

  if (!resolvedModel) {
    return NextResponse.json(
      {
        error:
          "No verified AI model is configured. An administrator needs to add and verify an AI provider in Management before chat can respond.",
        code: "NO_VERIFIED_MODEL",
      },
      { status: 503 }
    );
  }

  // Load or create conversation
  let conversation = conversationId
    ? await prisma.conversation.findFirst({
        where: { id: conversationId, userId: auth.user.id },
      })
    : null;

  if (conversationId && !conversation) {
    return NextResponse.json(
      { error: "Conversation not found." },
      { status: 404 }
    );
  }

  if (!conversation) {
    let validProjectId: string | null = null;
    if (projectId) {
      const proj = await prisma.project.findFirst({
        where: { id: projectId, userId: auth.user.id },
      });
      if (proj) validProjectId = proj.id;
    }

    conversation = await prisma.conversation.create({
      data: {
        userId: auth.user.id,
        projectId: validProjectId,
        title: deriveTitle(content),
        modelId: resolvedModel.id,
        isTemporary,
      },
    });
  } else {
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        modelId: resolvedModel.id,
        updatedAt: new Date(),
      },
    });
  }

  // Load project instructions if conversation belongs to a project
  const project = conversation.projectId
    ? await prisma.project.findFirst({
        where: { id: conversation.projectId, userId: auth.user.id },
      })
    : null;

  // Load memories ONLY if enabled and conversation is not temporary
  const memories =
    (preferences?.memoryEnabled ?? true) && !conversation.isTemporary
      ? await prisma.memory.findMany({
          where: { userId: auth.user.id, isActive: true },
          orderBy: { updatedAt: "desc" },
          take: 25,
          select: { content: true, category: true },
        })
      : [];

  // Build attachment metadata + content parts
  const attachmentItems: AttachmentItem[] = storedFiles.map((f) => ({
    fileId: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: f.size,
    url: `/api/files/${f.id}`,
    kind: f.kind,
  }));

  const imageParts: ChatImagePart[] = [];
  const extractedFileTexts: string[] = [];
  const imageAttachmentNotes: string[] = [];

  for (const f of storedFiles) {
    if (isImageFileMeta(f)) {
      if (!resolvedModel.supportsVision) {
        console.warn(
          `[chat/stream] Image "${f.name}" skipped: model ${resolvedModel.displayName} has supportsVision=false`
        );
        imageAttachmentNotes.push(
          `[System note: The user attached an image ("${f.name}"), but the currently selected model (${resolvedModel.displayName}) does not support image/vision inputs. Do NOT ask the user to upload the image again—clearly explain that this model cannot view images and suggest switching to a vision-capable model.]`
        );
        continue;
      }
      try {
        const buf = await readStoredFile(f.storagePath);
        if (buf.length === 0) {
          throw new Error("Stored image file is empty.");
        }
        imageParts.push({
          mimeType: normalizeImageMimeType(f.mimeType, f.name),
          base64: buf.toString("base64"),
        });
      } catch (err) {
        console.warn(
          `[chat/stream] Failed to read attached image (${f.id}):`,
          err instanceof Error ? err.message : "unknown error"
        );
        imageAttachmentNotes.push(
          `[System note: The user attached an image ("${f.name}"), but the server could not read the image data from storage. Let the user know the image failed to load and ask them to re-upload it.]`
        );
      }
    } else if (f.extractedText) {
      extractedFileTexts.push(
        `--- Attached file: ${f.name} ---\n${f.extractedText.slice(0, 25_000)}\n--- End of ${f.name} ---`
      );
    }
  }

  if (
    resolvedModel.provider.type === "aster_v3_colab" &&
    imageParts.length > 1
  ) {
    imageAttachmentNotes.push(
      `[System note: The user attached ${imageParts.length} images; this gateway forwarded the first image only.]`
    );
  }

  // Save the user message
  const userMessage = await prisma.message.create({
    data: {
      conversationId: conversation.id,
      role: "user",
      content,
      attachments: JSON.stringify(attachmentItems),
    },
  });

  // Load recent conversation history for context
  const priorMessages = await prisma.message.findMany({
    where: {
      conversationId: conversation.id,
      id: { not: userMessage.id },
    },
    orderBy: { createdAt: "asc" },
    take: 30,
  });

  const activeConversation = conversation;
  const startTime = Date.now();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // stream already closed
        }
      };

      const toolCalls: ToolCallItem[] = [];
      let webResults: WebSearchResult[] = [];
      let fullContent = "";
      let fullReasoning = "";
      let promptTokens = 0;
      let completionTokens = 0;

      try {
        sendEvent({
          type: "meta",
          conversationId: activeConversation.id,
          conversationTitle: activeConversation.title,
          userMessageId: userMessage.id,
          model: {
            id: resolvedModel.id,
            displayName: resolvedModel.displayName,
            modelKey: resolvedModel.modelKey,
            providerName: resolvedModel.provider.name,
          },
        });

        // Optional web research step
        if (webResearch) {
          const toolId = `web_${Date.now()}`;
          sendEvent({
            type: "tool",
            toolCall: {
              id: toolId,
              tool: "web_research",
              status: "running",
              summary: `Searching the web for "${content.slice(0, 80)}"...`,
            },
          });

          const research = await runWebResearch(content, req.signal);
          if (!research.available || research.error) {
            const tc: ToolCallItem = {
              id: toolId,
              tool: "web_research",
              status: "error",
              summary:
                research.error ||
                "Web research is not configured on this server.",
            };
            toolCalls.push(tc);
            sendEvent({ type: "tool", toolCall: tc });
          } else {
            webResults = research.results;
            const tc: ToolCallItem = {
              id: toolId,
              tool: "web_research",
              status: "completed",
              summary: `Found ${research.results.length} sources via ${research.provider}.`,
              sources: research.results,
            };
            toolCalls.push(tc);
            sendEvent({ type: "tool", toolCall: tc });
          }
        }

        const systemPrompt = buildSystemPrompt({
          userName: auth.user.name,
          responseStyle: preferences?.responseStyle,
          customInstructions: preferences?.customInstructions,
          projectName: project?.name,
          projectInstructions: project?.instructions,
          memories,
          webResults,
          deepReasoning,
        });

        const chatMessages: ChatInputMessage[] = [
          { role: "system", content: systemPrompt },
        ];

        let carriedForwardImage: ChatImagePart | null = null;
        if (imageParts.length === 0 && !hasImages && resolvedModel.supportsVision) {
          // Only carry forward an image from a turn that actually received an assistant reply
          // (never re-attach an image from a failed/unanswered turn, which poisons text follow-ups).
          const lastAssistantIdx = priorMessages.map((m) => m.role).lastIndexOf("assistant");
          const answeredPrior = lastAssistantIdx >= 0 ? priorMessages.slice(0, lastAssistantIdx) : [];
          const recentSlice = answeredPrior.slice(-4).reverse();
          for (const pm of recentSlice) {
            if (pm.role !== "user") continue;
            const atts = parseAttachmentList(pm.attachments);
            const imgAtt = atts.find((a) => isImageFileMeta(a) && a.fileId);
            if (imgAtt) {
              try {
                const storedPrev = await prisma.storedFile.findFirst({
                  where: { id: imgAtt.fileId, userId: auth.user.id },
                });
                if (storedPrev) {
                  const buf = await readStoredFile(storedPrev.storagePath);
                  if (buf.length > 0) {
                    carriedForwardImage = {
                      mimeType: normalizeImageMimeType(storedPrev.mimeType, storedPrev.name),
                      base64: buf.toString("base64"),
                    };
                    break;
                  }
                }
              } catch {
                // ignore unreadable historical image
              }
            }
          }
        }

        const effectiveImages: ChatImagePart[] =
          imageParts.length > 0
            ? imageParts
            : carriedForwardImage
            ? [carriedForwardImage]
            : [];

        for (const m of priorMessages) {
          if (m.role === "user" || m.role === "assistant") {
            let msgContent = m.content;
            if (m.role === "user") {
              const atts = parseAttachmentList(m.attachments);
              const imgNames = atts.filter((a) => isImageFileMeta(a)).map((a) => a.name);
              if (imgNames.length > 0) {
                msgContent = `${msgContent}\n[Attached image${imgNames.length > 1 ? "s" : ""}: ${imgNames.join(", ")}]`;
              }
            }
            chatMessages.push({
              role: m.role,
              content: msgContent,
            });
          }
        }

        const effectiveContent =
          content.length > 0
            ? content
            : hasImages
            ? "Please analyze the attached image(s)."
            : "Please review the attached file(s).";
        const contextBlocks = [...imageAttachmentNotes, ...extractedFileTexts];
        const enrichedUserContent =
          contextBlocks.length > 0
            ? `${effectiveContent}\n\n${contextBlocks.join("\n\n")}`
            : effectiveContent;

        chatMessages.push({
          role: "user",
          content: enrichedUserContent,
          images: effectiveImages.length > 0 ? effectiveImages : undefined,
        });

        for await (const chunk of chatStream({
          provider: resolvedModel.provider,
          modelKey: resolvedModel.modelKey,
          messages: chatMessages,
          memory: memories.map((m) => m.content),
          web: webResearch,
          image: effectiveImages[0]?.base64,
          signal: req.signal,
        })) {
          if (req.signal.aborted) break;
          if (chunk.type === "reasoning") {
            fullReasoning += chunk.text;
            sendEvent({ type: "reasoning", text: chunk.text });
          } else if (chunk.type === "delta") {
            fullContent += chunk.text;
            sendEvent({ type: "delta", text: chunk.text });
          } else if (chunk.type === "links") {
            const tc: ToolCallItem = {
              id: `links_${Date.now()}`,
              tool: "web_research",
              status: "completed",
              summary: `Referenced ${chunk.links.length} source${
                chunk.links.length === 1 ? "" : "s"
              }.`,
              sources: chunk.links,
            };
            toolCalls.push(tc);
            sendEvent({ type: "tool", toolCall: tc });
          } else if (chunk.type === "usage") {
            promptTokens = chunk.promptTokens;
            completionTokens = chunk.completionTokens;
          }
        }

        const latencyMs = Date.now() - startTime;

        // Estimate tokens only if provider omitted usage metadata
        if (promptTokens === 0) {
          promptTokens = Math.ceil(
            chatMessages.reduce((acc, m) => acc + m.content.length, 0) / 4
          );
        }
        if (completionTokens === 0 && fullContent.length > 0) {
          completionTokens = Math.ceil(fullContent.length / 4);
        }

        // Save assistant message if we got any content (or partial before abort)
        let assistantMessageId: string | null = null;
        if (fullContent.trim() || fullReasoning.trim()) {
          const assistantMessage = await prisma.message.create({
            data: {
              conversationId: activeConversation.id,
              role: "assistant",
              content: fullContent,
              reasoning: fullReasoning || null,
              modelId: resolvedModel.id,
              modelName: resolvedModel.displayName,
              toolCalls: JSON.stringify(toolCalls),
              tokenPrompt: promptTokens,
              tokenCompletion: completionTokens,
              latencyMs,
            },
          });
          assistantMessageId = assistantMessage.id;

          // Extract and persist artifacts
          const extracted = extractArtifactsFromContent(fullContent);
          for (const item of extracted) {
            const artifact = await prisma.artifact.create({
              data: {
                userId: auth.user.id,
                conversationId: activeConversation.id,
                projectId: activeConversation.projectId,
                title: item.title,
                kind: item.kind,
                language: item.language,
                currentVersion: 1,
                versions: {
                  create: {
                    version: 1,
                    content: item.content,
                    summary: "Generated in conversation",
                  },
                },
              },
              include: {
                versions: { orderBy: { version: "desc" } },
              },
            });

            sendEvent({
              type: "artifact",
              artifact: {
                id: artifact.id,
                conversationId: artifact.conversationId,
                projectId: artifact.projectId,
                title: artifact.title,
                kind: artifact.kind,
                language: artifact.language,
                currentVersion: artifact.currentVersion,
                versions: artifact.versions.map((v) => ({
                  id: v.id,
                  version: v.version,
                  content: v.content,
                  summary: v.summary,
                  createdAt: v.createdAt.toISOString(),
                })),
                createdAt: artifact.createdAt.toISOString(),
                updatedAt: artifact.updatedAt.toISOString(),
              },
            });
          }

          await prisma.conversation.update({
            where: { id: activeConversation.id },
            data: { updatedAt: new Date() },
          });
        }

        await prisma.usageRecord.create({
          data: {
            userId: auth.user.id,
            modelId: resolvedModel.id,
            modelName: resolvedModel.displayName,
            providerSlug: resolvedModel.provider.slug,
            requestType:
              imageParts.length > 0
                ? "vision"
                : webResearch
                ? "research"
                : "chat",
            promptTokens,
            completionTokens,
            totalTokens: promptTokens + completionTokens,
            latencyMs,
            success: true,
          },
        });

        sendEvent({
          type: "done",
          conversationId: activeConversation.id,
          messageId: assistantMessageId,
          aborted: req.signal.aborted,
          usage: {
            promptTokens,
            completionTokens,
            totalTokens: promptTokens + completionTokens,
            latencyMs,
          },
        });
      } catch (err: unknown) {
        const latencyMs = Date.now() - startTime;
        const isAbort =
          req.signal.aborted ||
          (err instanceof Error && err.name === "AbortError");
        const rawMessage =
          err instanceof Error ? err.message : "Streaming error occurred.";
        const message = redactAsterV3Secrets(
          rawMessage,
          resolvedModel.provider.apiKey
        );

        if (!isAbort) {
          await prisma.usageRecord
            .create({
              data: {
                userId: auth.user.id,
                modelId: resolvedModel.id,
                modelName: resolvedModel.displayName,
                providerSlug: resolvedModel.provider.slug,
                requestType: "chat",
                latencyMs,
                success: false,
                errorMessage: message.slice(0, 500),
              },
            })
            .catch(() => {});

          sendEvent({ type: "error", error: message });
        } else {
          sendEvent({
            type: "done",
            conversationId: activeConversation.id,
            aborted: true,
          });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
