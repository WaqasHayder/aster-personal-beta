import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateModelSchema = z.object({
  displayName: z.string().trim().min(1).max(160).optional(),
  modelKey: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(500).optional(),
  contextWindow: z.number().int().min(1024).max(10_000_000).optional(),
  supportsStreaming: z.boolean().optional(),
  supportsReasoning: z.boolean().optional(),
  supportsVision: z.boolean().optional(),
  supportsImageGen: z.boolean().optional(),
  supportsTools: z.boolean().optional(),
  isEnabled: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  costPer1kInput: z.number().min(0).optional(),
  costPer1kOutput: z.number().min(0).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const existing = await prisma.aIModel.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Model not found." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateModelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid model update." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (d.isDefault) {
      const targetIsImage = d.supportsImageGen ?? existing.supportsImageGen;
      await prisma.aIModel.updateMany({
        where: {
          isDefault: true,
          supportsImageGen: targetIsImage,
          id: { not: existing.id },
        },
        data: { isDefault: false },
      });
    }

    const updated = await prisma.aIModel.update({
      where: { id: existing.id },
      data: {
        ...(d.displayName !== undefined ? { displayName: d.displayName } : {}),
        ...(d.modelKey !== undefined ? { modelKey: d.modelKey } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.contextWindow !== undefined ? { contextWindow: d.contextWindow } : {}),
        ...(d.supportsStreaming !== undefined
          ? { supportsStreaming: d.supportsStreaming }
          : {}),
        ...(d.supportsReasoning !== undefined
          ? { supportsReasoning: d.supportsReasoning }
          : {}),
        ...(d.supportsVision !== undefined
          ? { supportsVision: d.supportsVision }
          : {}),
        ...(d.supportsImageGen !== undefined
          ? { supportsImageGen: d.supportsImageGen }
          : {}),
        ...(d.supportsTools !== undefined ? { supportsTools: d.supportsTools } : {}),
        ...(d.isEnabled !== undefined ? { isEnabled: d.isEnabled } : {}),
        ...(d.isDefault !== undefined ? { isDefault: d.isDefault } : {}),
        ...(d.costPer1kInput !== undefined
          ? { costPer1kInput: d.costPer1kInput }
          : {}),
        ...(d.costPer1kOutput !== undefined
          ? { costPer1kOutput: d.costPer1kOutput }
          : {}),
      },
      include: {
        provider: {
          select: {
            id: true,
            name: true,
            slug: true,
            type: true,
            isEnabled: true,
            isVerified: true,
          },
        },
      },
    });

    return NextResponse.json({
      model: {
        id: updated.id,
        providerId: updated.providerId,
        providerName: updated.provider.name,
        providerSlug: updated.provider.slug,
        providerType: updated.provider.type,
        providerEnabled: updated.provider.isEnabled,
        providerVerified: updated.provider.isVerified,
        modelKey: updated.modelKey,
        displayName: updated.displayName,
        description: updated.description,
        contextWindow: updated.contextWindow,
        supportsStreaming: updated.supportsStreaming,
        supportsReasoning: updated.supportsReasoning,
        supportsVision: updated.supportsVision,
        supportsImageGen: updated.supportsImageGen,
        supportsTools: updated.supportsTools,
        isEnabled: updated.isEnabled,
        isDefault: updated.isDefault,
        isAvailable:
          updated.isEnabled &&
          updated.provider.isEnabled &&
          updated.provider.isVerified,
        costPer1kInput: updated.costPer1kInput,
        costPer1kOutput: updated.costPer1kOutput,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (err) {
    console.error("[admin/models/[id]] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update model." },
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
    const existing = await prisma.aIModel.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Model not found." }, { status: 404 });
    }

    await prisma.aIModel.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/models/[id]] DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete model." },
      { status: 500 }
    );
  }
}
