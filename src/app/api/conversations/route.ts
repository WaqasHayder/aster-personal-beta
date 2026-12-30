import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
  modelId: z.string().trim().min(1).nullable().optional(),
  isTemporary: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = req.nextUrl;
    const q = searchParams.get("q")?.trim() || "";
    const projectId = searchParams.get("projectId")?.trim() || "";
    const archivedParam = searchParams.get("archived");
    const isArchived = archivedParam === "true";

    const where: Record<string, unknown> = {
      userId: auth.user.id,
      isArchived,
    };

    if (projectId) {
      where.projectId = projectId;
    }
    if (q) {
      where.title = { contains: q };
    }

    const conversations = await prisma.conversation.findMany({
      where,
      orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
      take: 100,
      include: {
        _count: {
          select: { messages: true },
        },
      },
    });

    return NextResponse.json({
      conversations: conversations.map((c) => ({
        id: c.id,
        title: c.title,
        projectId: c.projectId,
        modelId: c.modelId,
        isPinned: c.isPinned,
        isArchived: c.isArchived,
        isTemporary: c.isTemporary,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        _count: c._count,
      })),
    });
  } catch (err) {
    console.error("[conversations] GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch conversations." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = createConversationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const { title, projectId, modelId, isTemporary } = parsed.data;

    if (projectId) {
      const project = await prisma.project.findFirst({
        where: { id: projectId, userId: auth.user.id },
      });
      if (!project) {
        return NextResponse.json(
          { error: "Project not found." },
          { status: 404 }
        );
      }
    }

    const conversation = await prisma.conversation.create({
      data: {
        userId: auth.user.id,
        title: title || "New conversation",
        projectId: projectId ?? null,
        modelId: modelId ?? null,
        isTemporary: isTemporary ?? false,
      },
      include: {
        _count: { select: { messages: true } },
      },
    });

    return NextResponse.json(
      {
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
          _count: conversation._count,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[conversations] POST error:", err);
    return NextResponse.json(
      { error: "Failed to create conversation." },
      { status: 500 }
    );
  }
}
