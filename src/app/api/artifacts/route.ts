import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createArtifactSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(160),
  kind: z
    .enum(["html", "react", "code", "markdown", "svg", "document"])
    .default("html"),
  language: z.string().trim().min(1).max(40).default("html"),
  content: z.string().min(1, "Content is required.").max(500_000),
  summary: z.string().trim().max(300).optional(),
  conversationId: z.string().trim().min(1).nullable().optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = req.nextUrl;
    const conversationId = searchParams.get("conversationId")?.trim() || "";
    const projectId = searchParams.get("projectId")?.trim() || "";
    const kind = searchParams.get("kind")?.trim() || "";
    const q = searchParams.get("q")?.trim() || "";

    const where: Record<string, unknown> = {
      userId: auth.user.id,
    };
    if (conversationId) where.conversationId = conversationId;
    if (projectId) where.projectId = projectId;
    if (kind) where.kind = kind;
    if (q) where.title = { contains: q };

    const artifacts = await prisma.artifact.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        versions: {
          orderBy: { version: "desc" },
        },
      },
    });

    return NextResponse.json({
      artifacts: artifacts.map((a) => ({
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
    console.error("[artifacts] GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch artifacts." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createArtifactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid artifact data." },
        { status: 400 }
      );
    }

    const { title, kind, language, content, summary, conversationId, projectId } =
      parsed.data;

    if (conversationId) {
      const conv = await prisma.conversation.findFirst({
        where: { id: conversationId, userId: auth.user.id },
      });
      if (!conv) {
        return NextResponse.json(
          { error: "Conversation not found." },
          { status: 404 }
        );
      }
    }
    if (projectId) {
      const proj = await prisma.project.findFirst({
        where: { id: projectId, userId: auth.user.id },
      });
      if (!proj) {
        return NextResponse.json(
          { error: "Project not found." },
          { status: 404 }
        );
      }
    }

    const artifact = await prisma.artifact.create({
      data: {
        userId: auth.user.id,
        conversationId: conversationId ?? null,
        projectId: projectId ?? null,
        title,
        kind,
        language,
        currentVersion: 1,
        versions: {
          create: {
            version: 1,
            content,
            summary: summary || "Initial version",
          },
        },
      },
      include: {
        versions: { orderBy: { version: "desc" } },
      },
    });

    return NextResponse.json(
      {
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
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[artifacts] POST error:", err);
    return NextResponse.json(
      { error: "Failed to create artifact." },
      { status: 500 }
    );
  }
}
