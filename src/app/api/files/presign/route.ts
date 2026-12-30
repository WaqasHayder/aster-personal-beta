import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  createSignedDirectUpload,
  DEFAULT_MAX_FILE_SIZE,
  getStorageBackend,
} from "@/lib/storage";

const presignSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(120).optional().default("application/octet-stream"),
  size: z.number().int().positive(),
  projectId: z.string().trim().min(1).nullable().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`files:presign:${auth.user.id}`, 30, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  if (getStorageBackend() !== "supabase") {
    return NextResponse.json(
      {
        directUploadAvailable: false,
        error: "Direct signed uploads are only used when Supabase Storage is active.",
      },
      { status: 400 }
    );
  }

  try {
    const body = await req.json();
    const parsed = presignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid upload request." },
        { status: 400 }
      );
    }

    if (parsed.data.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: parsed.data.projectId, userId: auth.user.id },
      });
      if (!project) {
        return NextResponse.json({ error: "Project not found." }, { status: 404 });
      }
    }

    const signed = await createSignedDirectUpload({
      userId: auth.user.id,
      originalName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      size: parsed.data.size,
      maxBytes: DEFAULT_MAX_FILE_SIZE,
    });

    return NextResponse.json({
      directUploadAvailable: true,
      ...signed,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to prepare signed upload.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
