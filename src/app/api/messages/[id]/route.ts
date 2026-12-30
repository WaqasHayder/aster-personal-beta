import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateMessageSchema = z.object({
  content: z.string().trim().min(1).max(100_000).optional(),
  feedback: z.enum(["up", "down"]).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const message = await prisma.message.findUnique({
      where: { id },
      include: { conversation: { select: { userId: true } } },
    });

    if (!message || message.conversation.userId !== auth.user.id) {
      return NextResponse.json(
        { error: "Message not found." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const parsed = updateMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const updated = await prisma.message.update({
      where: { id: message.id },
      data: {
        ...(parsed.data.content !== undefined ? { content: parsed.data.content } : {}),
        ...(parsed.data.feedback !== undefined ? { feedback: parsed.data.feedback } : {}),
      },
    });

    return NextResponse.json({
      message: {
        id: updated.id,
        conversationId: updated.conversationId,
        role: updated.role,
        content: updated.content,
        feedback: updated.feedback,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[messages/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update message." },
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
    const message = await prisma.message.findUnique({
      where: { id },
      include: { conversation: { select: { userId: true } } },
    });

    if (!message || message.conversation.userId !== auth.user.id) {
      return NextResponse.json(
        { error: "Message not found." },
        { status: 404 }
      );
    }

    await prisma.message.delete({ where: { id: message.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[messages/[id]] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete message." },
      { status: 500 }
    );
  }
}
