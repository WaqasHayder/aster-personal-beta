import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateArtifactSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().min(1).max(500_000).optional(),
  summary: z.string().trim().max(300).optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const artifact = await prisma.artifact.findFirst({
      where: { id, userId: auth.user.id },
      include: {
        versions: { orderBy: { version: "desc" } },
      },
    });

    if (!artifact) {
      return NextResponse.json(
        { error: "Artifact not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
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
  } catch (err) {
    console.error("[artifacts/[id]] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load artifact." },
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
    const existing = await prisma.artifact.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Artifact not found." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const parsed = updateArtifactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    if (parsed.data.projectId) {
      const proj = await prisma.project.findFirst({
        where: { id: parsed.data.projectId, userId: auth.user.id },
      });
      if (!proj) {
        return NextResponse.json(
          { error: "Project not found." },
          { status: 404 }
        );
      }
    }

    const nextVersion = parsed.data.content
      ? existing.currentVersion + 1
      : existing.currentVersion;

    const updated = await prisma.artifact.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.projectId !== undefined
          ? { projectId: parsed.data.projectId }
          : {}),
        ...(parsed.data.content
          ? {
              currentVersion: nextVersion,
              versions: {
                create: {
                  version: nextVersion,
                  content: parsed.data.content,
                  summary: parsed.data.summary || `Revision v${nextVersion}`,
                },
              },
            }
          : {}),
      },
      include: {
        versions: { orderBy: { version: "desc" } },
      },
    });

    return NextResponse.json({
      artifact: {
        id: updated.id,
        conversationId: updated.conversationId,
        projectId: updated.projectId,
        title: updated.title,
        kind: updated.kind,
        language: updated.language,
        currentVersion: updated.currentVersion,
        versions: updated.versions.map((v) => ({
          id: v.id,
          version: v.version,
          content: v.content,
          summary: v.summary,
          createdAt: v.createdAt.toISOString(),
        })),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[artifacts/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update artifact." },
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
    const existing = await prisma.artifact.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Artifact not found." },
        { status: 404 }
      );
    }

    await prisma.artifact.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[artifacts/[id]] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete artifact." },
      { status: 500 }
    );
  }
}
