import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createProjectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required.").max(120),
  description: z.string().trim().max(1000).optional(),
  instructions: z.string().trim().max(10_000).optional(),
  coverStyle: z
    .enum(["emerald-aurora", "alpine-mist", "obsidian-glass", "forest-canopy"])
    .optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const archived = req.nextUrl.searchParams.get("archived") === "true";

    const projects = await prisma.project.findMany({
      where: {
        userId: auth.user.id,
        isArchived: archived,
      },
      orderBy: { updatedAt: "desc" },
      include: {
        _count: {
          select: {
            conversations: true,
            files: true,
            artifacts: true,
          },
        },
      },
    });

    return NextResponse.json({
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        instructions: p.instructions,
        coverStyle: p.coverStyle,
        isArchived: p.isArchived,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        _count: p._count,
      })),
    });
  } catch (err) {
    console.error("[projects] GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch projects." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid project data." },
        { status: 400 }
      );
    }

    const project = await prisma.project.create({
      data: {
        userId: auth.user.id,
        name: parsed.data.name,
        description: parsed.data.description ?? "",
        instructions: parsed.data.instructions ?? "",
        coverStyle: parsed.data.coverStyle ?? "emerald-aurora",
      },
      include: {
        _count: {
          select: { conversations: true, files: true, artifacts: true },
        },
      },
    });

    return NextResponse.json(
      {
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
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[projects] POST error:", err);
    return NextResponse.json(
      { error: "Failed to create project." },
      { status: 500 }
    );
  }
}
