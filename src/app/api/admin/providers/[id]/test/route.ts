import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import { testProviderConnection } from "@/lib/ai/providers";
import { redactAsterV3Secrets } from "@/lib/ai/aster-v3-colab";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await context.params;

  try {
    const provider = await prisma.aIProvider.findUnique({ where: { id } });
    if (!provider) {
      return NextResponse.json(
        { error: "Provider not found." },
        { status: 404 }
      );
    }

    let apiKey: string | null = null;
    if (provider.apiKeyEncrypted) {
      try {
        apiKey = decryptSecret(provider.apiKeyEncrypted);
      } catch {
        return NextResponse.json(
          {
            ok: false,
            error: "Stored API key could not be decrypted. Please re-enter the API key.",
          },
          { status: 400 }
        );
      }
    }

    const result = await testProviderConnection({
      id: provider.id,
      name: provider.name,
      slug: provider.slug,
      type: provider.type,
      baseUrl: provider.baseUrl,
      apiKey,
    });

    const safeMessage = redactAsterV3Secrets(result.message, apiKey);

    const updated = await prisma.aIProvider.update({
      where: { id: provider.id },
      data: {
        isVerified: result.ok,
        lastCheckedAt: new Date(),
        lastError: result.ok ? null : safeMessage,
      },
    });

    return NextResponse.json({
      ok: result.ok,
      message: safeMessage,
      latencyMs: result.latencyMs,
      discoveredModels: result.discoveredModels ?? [],
      metadata: result.metadata ?? null,
      provider: {
        id: updated.id,
        isVerified: updated.isVerified,
        lastCheckedAt: updated.lastCheckedAt?.toISOString() ?? null,
        lastError: updated.lastError,
      },
    });
  } catch (err) {
    console.error("[admin/providers/[id]/test] POST error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to test provider connection." },
      { status: 500 }
    );
  }
}
