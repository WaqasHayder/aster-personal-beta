import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  modelId: z.string().trim().min(1).nullable().optional(),
});

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const conversation = await prisma.conversation.findFirst({
      where: { id, userId: auth.user.id },
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
        },
        artifacts: {
          orderBy: { updatedAt: "desc" },
          include: {
            versions: {
              orderBy: { version: "desc" },
            },
          },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      conversation: {
        id: conversation.id,
        title: conversation.title,
        projectId: conversation.projectId,
        modelId: conversation.modelId,
        isPinned: conversation.isPinned,
        isArchived: conversation.isArchived,
        isTemporary: conversation.isTemporary,
        createdAt: conversation.createdAt.toISOString(),
        updatedAt: conversation.updatedAt.toISOString(),
      },
      messages: conversation.messages.map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        role: m.role,
        content: m.content,
        reasoning: m.reasoning,
        modelId: m.modelId,
        modelName: m.modelName,
        attachments: safeParseJson(m.attachments, []),
        toolCalls: safeParseJson(m.toolCalls, []),
        generatedImages: safeParseJson(m.generatedImages, []),
        feedback: m.feedback,
        createdAt: m.createdAt.toISOString(),
      })),
      artifacts: conversation.artifacts.map((a) => ({
        id: a.id,
        conversationId: a.conversationId,
        projectId: a.projectId,
        title: a.title,
        kind: a.kind,
        language: a.language,
        currentVersion: a.currentVersion,
        versions: a.versions.map((v) => ({
          id: v.id,
          version: v.version,
          content: v.content,
          summary: v.summary,
          createdAt: v.createdAt.toISOString(),
        })),
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("[conversations/[id]] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load conversation." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const existing = await prisma.conversation.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const parsed = updateConversationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    if (parsed.data.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: parsed.data.projectId, userId: auth.user.id },
      });
      if (!project) {
        return NextResponse.json(
          { error: "Project not found." },
          { status: 404 }
        );
      }
    }

    const updated = await prisma.conversation.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.isPinned !== undefined ? { isPinned: parsed.data.isPinned } : {}),
        ...(parsed.data.isArchived !== undefined ? { isArchived: parsed.data.isArchived } : {}),
        ...(parsed.data.projectId !== undefined ? { projectId: parsed.data.projectId } : {}),
        ...(parsed.data.modelId !== undefined ? { modelId: parsed.data.modelId } : {}),
      },
    });

    return NextResponse.json({
      conversation: {
        id: updated.id,
        title: updated.title,
        projectId: updated.projectId,
        modelId: updated.modelId,
        isPinned: updated.isPinned,
        isArchived: updated.isArchived,
        isTemporary: updated.isTemporary,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[conversations/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update conversation." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const existing = await prisma.conversation.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 }
      );
    }

    await prisma.conversation.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[conversations/[id]] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete conversation." },
      { status: 500 }
    );
  }
}
