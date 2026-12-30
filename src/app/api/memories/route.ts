import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createMemorySchema = z.object({
  content: z.string().trim().min(2, "Memory content is required.").max(1000),
  category: z
    .enum(["general", "work", "preference", "technical", "goal"])
    .default("general"),
  source: z.enum(["user", "assistant"]).default("user"),
});

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const memories = await prisma.memory.findMany({
      where: { userId: auth.user.id },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({
      memories: memories.map((m) => ({
        id: m.id,
        content: m.content,
        category: m.category,
        source: m.source,
        isActive: m.isActive,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("[memories] GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch memories." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createMemorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid memory." },
        { status: 400 }
      );
    }

    const memory = await prisma.memory.create({
      data: {
        userId: auth.user.id,
        content: parsed.data.content,
        category: parsed.data.category,
        source: parsed.data.source,
        isActive: true,
      },
    });

    return NextResponse.json(
      {
        memory: {
          id: memory.id,
          content: memory.content,
          category: memory.category,
          source: memory.source,
          isActive: memory.isActive,
          createdAt: memory.createdAt.toISOString(),
          updatedAt: memory.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[memories] POST error:", err);
    return NextResponse.json(
      { error: "Failed to create memory." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const result = await prisma.memory.deleteMany({
      where: { userId: auth.user.id },
    });
    return NextResponse.json({ ok: true, deletedCount: result.count });
  } catch (err) {
    console.error("[memories] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to clear memories." },
      { status: 500 }
    );
  }
}
