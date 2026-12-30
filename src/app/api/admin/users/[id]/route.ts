import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateUserSchema = z.object({
  role: z.enum(["USER", "ADMIN"]).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    // Prevent admin from locking themselves out
    if (existing.id === auth.user.id) {
      if (parsed.data.isActive === false) {
        return NextResponse.json(
          { error: "You cannot deactivate your own admin account." },
          { status: 400 }
        );
      }
      if (parsed.data.role === "USER") {
        return NextResponse.json(
          { error: "You cannot remove your own administrator role." },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.user.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        firstName: true,
        role: true,
        isActive: true,
        emailVerified: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (parsed.data.isActive === false) {
      await prisma.session.deleteMany({ where: { userId: existing.id } });
    }

    return NextResponse.json({
      user: {
        ...updated,
        emailVerified: updated.emailVerified?.toISOString() ?? null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[admin/users/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update user." },
      { status: 500 }
    );
  }
}
