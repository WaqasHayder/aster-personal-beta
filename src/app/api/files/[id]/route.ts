import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteStoredFile, readStoredFile } from "@/lib/storage";

const updateFileSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const file = await prisma.storedFile.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!file) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    const buffer = await readStoredFile(file.storagePath);
    const download = req.nextUrl.searchParams.get("download") === "1";
    const disposition = download ? "attachment" : "inline";
    const safeDispositionName = file.name.replace(/["\\\r\n]/g, "_");

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": file.mimeType || "application/octet-stream",
        "Content-Length": String(buffer.length),
        "Content-Disposition": `${disposition}; filename="${safeDispositionName}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[files/[id]] GET error:", err);
    return NextResponse.json(
      { error: "Unable to read file." },
      { status: 404 }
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
    const existing = await prisma.storedFile.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateFileSchema.safeParse(body);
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

    const updated = await prisma.storedFile.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.projectId !== undefined
          ? { projectId: parsed.data.projectId }
          : {}),
      },
    });

    return NextResponse.json({
      file: {
        id: updated.id,
        name: updated.name,
        originalName: updated.originalName,
        mimeType: updated.mimeType,
        size: updated.size,
        kind: updated.kind,
        projectId: updated.projectId,
        url: `/api/files/${updated.id}`,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[files/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update file." },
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
    const existing = await prisma.storedFile.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    await deleteStoredFile(existing.storagePath);
    await prisma.storedFile.delete({ where: { id: existing.id } });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[files/[id]] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete file." },
      { status: 500 }
    );
  }
}
