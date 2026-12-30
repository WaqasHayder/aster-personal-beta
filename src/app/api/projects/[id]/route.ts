import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  instructions: z.string().trim().max(10_000).optional(),
  coverStyle: z
    .enum(["emerald-aurora", "alpine-mist", "obsidian-glass", "forest-canopy"])
    .optional(),
  isArchived: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const project = await prisma.project.findFirst({
      where: { id, userId: auth.user.id },
      include: {
        conversations: {
          where: { isArchived: false },
          orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
          include: { _count: { select: { messages: true } } },
        },
        files: {
          orderBy: { createdAt: "desc" },
        },
        artifacts: {
          orderBy: { updatedAt: "desc" },
          include: { versions: { orderBy: { version: "desc" }, take: 5 } },
        },
        _count: {
          select: { conversations: true, files: true, artifacts: true },
        },
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      project: {
        id: project.id,
        name: project.name,
        description: project.description,
        instructions: project.instructions,
        coverStyle: project.coverStyle,
        isArchived: project.isArchived,
        createdAt: project.createdAt.toISOString(),
        updatedAt: project.updatedAt.toISOString(),
        _count: project._count,
      },
      conversations: project.conversations.map((c) => ({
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
      files: project.files.map((f) => ({
        id: f.id,
        name: f.name,
        originalName: f.originalName,
        mimeType: f.mimeType,
        size: f.size,
        kind: f.kind,
        projectId: f.projectId,
        url: `/api/files/${f.id}`,
        createdAt: f.createdAt.toISOString(),
        updatedAt: f.updatedAt.toISOString(),
      })),
      artifacts: project.artifacts.map((a) => ({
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
    console.error("[projects/[id]] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load project." },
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
    const existing = await prisma.project.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const parsed = updateProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const updated = await prisma.project.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description }
          : {}),
        ...(parsed.data.instructions !== undefined
          ? { instructions: parsed.data.instructions }
          : {}),
        ...(parsed.data.coverStyle !== undefined
          ? { coverStyle: parsed.data.coverStyle }
          : {}),
        ...(parsed.data.isArchived !== undefined
          ? { isArchived: parsed.data.isArchived }
          : {}),
      },
      include: {
        _count: {
          select: { conversations: true, files: true, artifacts: true },
        },
      },
    });

    return NextResponse.json({
      project: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        instructions: updated.instructions,
        coverStyle: updated.coverStyle,
        isArchived: updated.isArchived,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
        _count: updated._count,
      },
    });
  } catch (err) {
    console.error("[projects/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update project." },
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
    const existing = await prisma.project.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    await prisma.project.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[projects/[id]] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete project." },
      { status: 500 }
    );
  }
}
