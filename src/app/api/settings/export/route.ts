import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const [user, preferences, projects, conversations, memories, artifacts, files] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: auth.user.id },
          select: {
            id: true,
            email: true,
            name: true,
            firstName: true,
            role: true,
            emailVerified: true,
            createdAt: true,
          },
        }),
        prisma.userPreference.findUnique({ where: { userId: auth.user.id } }),
        prisma.project.findMany({ where: { userId: auth.user.id } }),
        prisma.conversation.findMany({
          where: { userId: auth.user.id },
          include: { messages: { orderBy: { createdAt: "asc" } } },
        }),
        prisma.memory.findMany({ where: { userId: auth.user.id } }),
        prisma.artifact.findMany({
          where: { userId: auth.user.id },
          include: { versions: { orderBy: { version: "asc" } } },
        }),
        prisma.storedFile.findMany({
          where: { userId: auth.user.id },
          select: {
            id: true,
            name: true,
            originalName: true,
            mimeType: true,
            size: true,
            kind: true,
            projectId: true,
            createdAt: true,
          },
        }),
      ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      user,
      preferences,
      projects,
      conversations,
      memories,
      artifacts,
      files,
    };

    const json = JSON.stringify(payload, null, 2);
    return new Response(json, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="aster-export-${auth.user.id}.json"`,
      },
    });
  } catch (err) {
    console.error("[settings/export] GET error:", err);
    return NextResponse.json(
      { error: "Failed to export account data." },
      { status: 500 }
    );
  }
}
