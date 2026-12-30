import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  assertUserOwnsStoragePath,
  classifyFileKind,
  DEFAULT_MAX_FILE_SIZE,
  deleteStoredFile,
  extractTextFromBuffer,
  readStoredFile,
  sanitizeFileName,
  validateFileUpload,
  verifyStoredObjectMetadata,
} from "@/lib/storage";

const completeSchema = z.object({
  storagePath: z.string().trim().min(1).max(400),
  originalName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(120).optional().default("application/octet-stream"),
  projectId: z.string().trim().min(1).nullable().optional(),
  conversationId: z.string().trim().min(1).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`files:complete:${auth.user.id}`, 30, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  try {
    const body = await req.json();
    const parsed = completeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid file completion payload." },
        { status: 400 }
      );
    }

    const ownedPath = assertUserOwnsStoragePath(auth.user.id, parsed.data.storagePath);
    const meta = await verifyStoredObjectMetadata(auth.user.id, ownedPath);
    if (!meta.exists) {
      return NextResponse.json(
        { error: "Uploaded object not found in private storage." },
        { status: 404 }
      );
    }

    const safeName = sanitizeFileName(parsed.data.originalName);
    const effectiveMime = meta.contentType || parsed.data.mimeType;
    const validation = validateFileUpload(
      safeName,
      effectiveMime,
      meta.size,
      DEFAULT_MAX_FILE_SIZE
    );
    if (!validation.valid) {
      await deleteStoredFile(ownedPath).catch(() => {});
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    let validProjectId: string | null = null;
    if (parsed.data.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: parsed.data.projectId, userId: auth.user.id },
      });
      if (project) validProjectId = project.id;
    }

    let validConversationId: string | null = null;
    if (parsed.data.conversationId) {
      const conv = await prisma.conversation.findFirst({
        where: { id: parsed.data.conversationId, userId: auth.user.id },
      });
      if (conv) validConversationId = conv.id;
    }

    const kind = classifyFileKind(safeName, effectiveMime, false);
    let extractedText: string | null = null;
    if (kind !== "image" && kind !== "generated_image" && meta.size <= 1_000_000) {
      try {
        const buf = await readStoredFile(ownedPath);
        extractedText = extractTextFromBuffer(buf, safeName, effectiveMime);
      } catch {
        // non-fatal text extraction skip
      }
    }

    const stored = await prisma.storedFile.create({
      data: {
        userId: auth.user.id,
        projectId: validProjectId,
        conversationId: validConversationId,
        name: safeName,
        originalName: parsed.data.originalName,
        mimeType: effectiveMime,
        size: meta.size,
        kind,
        storagePath: ownedPath,
        extractedText,
      },
    });

    return NextResponse.json(
      {
        file: {
          id: stored.id,
          name: stored.name,
          originalName: stored.originalName,
          mimeType: stored.mimeType,
          size: stored.size,
          kind: stored.kind,
          projectId: stored.projectId,
          url: `/api/files/${stored.id}`,
          createdAt: stored.createdAt.toISOString(),
          updatedAt: stored.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to finalize uploaded file.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
