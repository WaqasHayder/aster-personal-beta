import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { DEFAULT_MAX_FILE_SIZE, saveUploadedFile } from "@/lib/storage";

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = req.nextUrl;
    const q = searchParams.get("q")?.trim() || "";
    const kind = searchParams.get("kind")?.trim() || "";
    const projectId = searchParams.get("projectId")?.trim() || "";

    const where: Record<string, unknown> = {
      userId: auth.user.id,
    };
    if (q) where.name = { contains: q };
    if (kind && kind !== "all") where.kind = kind;
    if (projectId) where.projectId = projectId;

    const files = await prisma.storedFile.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        project: { select: { name: true } },
      },
    });

    return NextResponse.json({
      files: files.map((f) => {
        let metadata: Record<string, unknown> = {};
        try {
          metadata = JSON.parse(f.metadata || "{}");
        } catch {
          metadata = {};
        }
        return {
          id: f.id,
          name: f.name,
          originalName: f.originalName,
          mimeType: f.mimeType,
          size: f.size,
          kind: f.kind,
          projectId: f.projectId,
          projectName: f.project?.name ?? null,
          url: `/api/files/${f.id}`,
          metadata,
          createdAt: f.createdAt.toISOString(),
          updatedAt: f.updatedAt.toISOString(),
        };
      }),
    });
  } catch (err) {
    console.error("[files] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load files." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`files:upload:${auth.user.id}`, 30, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const projectIdRaw = formData.get("projectId");
    const conversationIdRaw = formData.get("conversationId");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "No file was provided in the upload." },
        { status: 400 }
      );
    }

    const projectId =
      typeof projectIdRaw === "string" && projectIdRaw.trim()
        ? projectIdRaw.trim()
        : null;
    const conversationId =
      typeof conversationIdRaw === "string" && conversationIdRaw.trim()
        ? conversationIdRaw.trim()
        : null;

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

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mimeType = file.type || "application/octet-stream";

    const saved = await saveUploadedFile({
      userId: auth.user.id,
      originalName: file.name,
      mimeType,
      buffer,
      maxBytes: DEFAULT_MAX_FILE_SIZE,
    });

    const record = await prisma.storedFile.create({
      data: {
        userId: auth.user.id,
        projectId,
        conversationId,
        name: saved.safeName,
        originalName: file.name,
        mimeType,
        size: buffer.length,
        kind: saved.kind,
        storagePath: saved.storagePath,
        extractedText: saved.extractedText,
      },
    });

    return NextResponse.json(
      {
        file: {
          id: record.id,
          name: record.name,
          originalName: record.originalName,
          mimeType: record.mimeType,
          size: record.size,
          kind: record.kind,
          projectId: record.projectId,
          url: `/api/files/${record.id}`,
          hasExtractedText: Boolean(record.extractedText),
          createdAt: record.createdAt.toISOString(),
          updatedAt: record.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to upload file.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
