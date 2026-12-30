import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createModelSchema = z.object({
  providerId: z.string().trim().min(1, "Provider is required."),
  modelKey: z.string().trim().min(1, "Model ID / key is required.").max(160),
  displayName: z.string().trim().min(1, "Display name is required.").max(160),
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

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const models = await prisma.aIModel.findMany({
      orderBy: [{ isDefault: "desc" }, { displayName: "asc" }],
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
      models: models.map((m) => ({
        id: m.id,
        providerId: m.providerId,
        providerName: m.provider.name,
        providerSlug: m.provider.slug,
        providerType: m.provider.type,
        providerEnabled: m.provider.isEnabled,
        providerVerified: m.provider.isVerified,
        modelKey: m.modelKey,
        displayName: m.displayName,
        description: m.description,
        contextWindow: m.contextWindow,
        supportsStreaming: m.supportsStreaming,
        supportsReasoning: m.supportsReasoning,
        supportsVision: m.supportsVision,
        supportsImageGen: m.supportsImageGen,
        supportsTools: m.supportsTools,
        isEnabled: m.isEnabled,
        isDefault: m.isDefault,
        isAvailable: m.isEnabled && m.provider.isEnabled && m.provider.isVerified,
        costPer1kInput: m.costPer1kInput,
        costPer1kOutput: m.costPer1kOutput,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("[admin/models] GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch models." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createModelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid model data." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const provider = await prisma.aIProvider.findUnique({
      where: { id: d.providerId },
    });
    if (!provider) {
      return NextResponse.json(
        { error: "Selected provider does not exist." },
        { status: 404 }
      );
    }

    const duplicate = await prisma.aIModel.findUnique({
      where: {
        providerId_modelKey: {
          providerId: d.providerId,
          modelKey: d.modelKey,
        },
      },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: `Model "${d.modelKey}" already exists for this provider.` },
        { status: 409 }
      );
    }

    if (d.isDefault) {
      await prisma.aIModel.updateMany({
        where: { isDefault: true, supportsImageGen: d.supportsImageGen ?? false },
        data: { isDefault: false },
      });
    }

    const model = await prisma.aIModel.create({
      data: {
        providerId: d.providerId,
        modelKey: d.modelKey,
        displayName: d.displayName,
        description: d.description ?? "",
        contextWindow: d.contextWindow ?? 128000,
        supportsStreaming: d.supportsStreaming ?? true,
        supportsReasoning: d.supportsReasoning ?? false,
        supportsVision: d.supportsVision ?? false,
        supportsImageGen: d.supportsImageGen ?? false,
        supportsTools: d.supportsTools ?? false,
        isEnabled: d.isEnabled ?? true,
        isDefault: d.isDefault ?? false,
        costPer1kInput: d.costPer1kInput ?? 0,
        costPer1kOutput: d.costPer1kOutput ?? 0,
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

    return NextResponse.json(
      {
        model: {
          id: model.id,
          providerId: model.providerId,
          providerName: model.provider.name,
          providerSlug: model.provider.slug,
          providerType: model.provider.type,
          providerEnabled: model.provider.isEnabled,
          providerVerified: model.provider.isVerified,
          modelKey: model.modelKey,
          displayName: model.displayName,
          description: model.description,
          contextWindow: model.contextWindow,
          supportsStreaming: model.supportsStreaming,
          supportsReasoning: model.supportsReasoning,
          supportsVision: model.supportsVision,
          supportsImageGen: model.supportsImageGen,
          supportsTools: model.supportsTools,
          isEnabled: model.isEnabled,
          isDefault: model.isDefault,
          isAvailable:
            model.isEnabled && model.provider.isEnabled && model.provider.isVerified,
          costPer1kInput: model.costPer1kInput,
          costPer1kOutput: model.costPer1kOutput,
          createdAt: model.createdAt.toISOString(),
          updatedAt: model.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[admin/models] POST error:", err);
    return NextResponse.json(
      { error: "Failed to create model." },
      { status: 500 }
    );
  }
}
