import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWebResearchConfigured } from "@/lib/ai/providers";

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const models = await prisma.aIModel.findMany({
      where: {
        isEnabled: true,
        provider: {
          isEnabled: true,
          isVerified: true,
        },
      },
      include: {
        provider: {
          select: {
            id: true,
            name: true,
            slug: true,
            type: true,
          },
        },
      },
      orderBy: [{ isDefault: "desc" }, { displayName: "asc" }],
    });

    const formatted = models.map((m) => ({
      id: m.id,
      providerId: m.provider.id,
      providerName: m.provider.name,
      providerSlug: m.provider.slug,
      providerType: m.provider.type,
      modelKey: m.modelKey,
      displayName: m.displayName,
      description: m.description,
      contextWindow: m.contextWindow,
      supportsStreaming: m.supportsStreaming,
      supportsReasoning: m.supportsReasoning,
      supportsVision: m.supportsVision,
      supportsImageGen: m.supportsImageGen,
      supportsTools: m.supportsTools,
      isDefault: m.isDefault,
      isAvailable: true,
    }));

    const hasImageGen = formatted.some((m) => m.supportsImageGen);
    const hasChatModels = formatted.some((m) => !m.supportsImageGen);

    return NextResponse.json({
      models: formatted,
      capabilities: {
        webResearch: isWebResearchConfigured(),
        imageGen: hasImageGen,
      },
      hasConfiguredModels: hasChatModels,
    });
  } catch (err) {
    console.error("[models] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load models." },
      { status: 500 }
    );
  }
}
