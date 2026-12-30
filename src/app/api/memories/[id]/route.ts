import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateMemorySchema = z.object({
  content: z.string().trim().min(2).max(1000).optional(),
  category: z
    .enum(["general", "work", "preference", "technical", "goal"])
    .optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const existing = await prisma.memory.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Memory not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateMemorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const updated = await prisma.memory.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.content !== undefined
          ? { content: parsed.data.content }
          : {}),
        ...(parsed.data.category !== undefined
          ? { category: parsed.data.category }
          : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
      },
    });

    return NextResponse.json({
      memory: {
        id: updated.id,
        content: updated.content,
        category: updated.category,
        source: updated.source,
        isActive: updated.isActive,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[memories/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update memory." },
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
    const existing = await prisma.memory.findFirst({
      where: { id, userId: auth.user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Memory not found." }, { status: 404 });
    }

    await prisma.memory.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[memories/[id]] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete memory." },
      { status: 500 }
    );
  }
}
