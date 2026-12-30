import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto";
import {
  validateAsterV3Origin,
  validateAsterV3SecretPath,
} from "@/lib/ai/aster-v3-colab";

const updateProviderSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: z
    .enum([
      "openai",
      "openai_compatible",
      "anthropic",
      "gemini",
      "deepseek",
      "ollama",
      "image_openai",
      "aster_v3_colab",
    ])
    .optional(),
  baseUrl: z.string().trim().max(500).optional(),
  apiKey: z.string().trim().max(500).nullable().optional(),
  isEnabled: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const existing = await prisma.aIProvider.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Provider not found." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const parsed = updateProviderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid provider update." },
        { status: 400 }
      );
    }

    const effectiveType = parsed.data.type ?? existing.type;
    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name;
    if (parsed.data.type !== undefined) {
      data.type = parsed.data.type;
      data.isVerified = false;
    }
    if (parsed.data.baseUrl !== undefined) {
      if (effectiveType === "aster_v3_colab") {
        const originCheck = validateAsterV3Origin(parsed.data.baseUrl);
        if (!originCheck.ok) {
          return NextResponse.json({ error: originCheck.error }, { status: 400 });
        }
        data.baseUrl = originCheck.value;
        if (originCheck.value !== existing.baseUrl) {
          data.isVerified = false;
        }
      } else {
        data.baseUrl = parsed.data.baseUrl;
        if (parsed.data.baseUrl !== existing.baseUrl) {
          data.isVerified = false;
        }
      }
    }
    if (parsed.data.isEnabled !== undefined) {
      data.isEnabled = parsed.data.isEnabled;
    }
    if (parsed.data.apiKey !== undefined) {
      if (parsed.data.apiKey === null || parsed.data.apiKey === "") {
        if (effectiveType === "aster_v3_colab") {
          return NextResponse.json(
            { error: "Secret path token is required for Aster V3 (Colab)." },
            { status: 400 }
          );
        }
        data.apiKeyEncrypted = null;
      } else if (effectiveType === "aster_v3_colab") {
        const secretCheck = validateAsterV3SecretPath(parsed.data.apiKey);
        if (!secretCheck.ok) {
          return NextResponse.json({ error: secretCheck.error }, { status: 400 });
        }
        data.apiKeyEncrypted = encryptSecret(secretCheck.value);
      } else {
        data.apiKeyEncrypted = encryptSecret(parsed.data.apiKey);
      }
      data.isVerified = false;
    }

    const updated = await prisma.aIProvider.update({
      where: { id: existing.id },
      data,
      include: { _count: { select: { models: true } } },
    });

    return NextResponse.json({
      provider: {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
        type: updated.type,
        baseUrl: updated.baseUrl,
        hasApiKey: Boolean(updated.apiKeyEncrypted),
        isEnabled: updated.isEnabled,
        isVerified: updated.isVerified,
        lastCheckedAt: updated.lastCheckedAt?.toISOString() ?? null,
        lastError: updated.lastError,
        modelCount: updated._count.models,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[admin/providers/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update provider." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const existing = await prisma.aIProvider.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Provider not found." },
        { status: 404 }
      );
    }

    await prisma.aIProvider.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/providers/[id]] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete provider." },
      { status: 500 }
    );
  }
}
