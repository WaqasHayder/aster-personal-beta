import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto";
import {
  validateAsterV3Origin,
  validateAsterV3SecretPath,
} from "@/lib/ai/aster-v3-colab";

const createProviderSchema = z.object({
  name: z.string().trim().min(1, "Provider name is required.").max(100),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens only.")
    .optional(),
  type: z.enum([
    "openai",
    "openai_compatible",
    "anthropic",
    "gemini",
    "deepseek",
    "ollama",
    "image_openai",
    "aster_v3_colab",
  ]),
  baseUrl: z.string().trim().max(500).optional(),
  apiKey: z.string().trim().max(500).optional(),
  isEnabled: z.boolean().optional(),
});

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || `provider-${Date.now()}`
  );
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const providers = await prisma.aIProvider.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        _count: { select: { models: true } },
      },
    });

    // NEVER return raw or encrypted API keys
    return NextResponse.json({
      providers: providers.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        type: p.type,
        baseUrl: p.baseUrl,
        hasApiKey: Boolean(p.apiKeyEncrypted),
        isEnabled: p.isEnabled,
        isVerified: p.isVerified,
        lastCheckedAt: p.lastCheckedAt?.toISOString() ?? null,
        lastError: p.lastError,
        modelCount: p._count.models,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("[admin/providers] GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch providers." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = createProviderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid provider data." },
        { status: 400 }
      );
    }

    const { name, type, isEnabled = true } = parsed.data;
    let baseUrl = parsed.data.baseUrl ?? "";
    let secretToEncrypt = parsed.data.apiKey;

    if (type === "aster_v3_colab") {
      const originCheck = validateAsterV3Origin(baseUrl);
      if (!originCheck.ok) {
        return NextResponse.json({ error: originCheck.error }, { status: 400 });
      }
      baseUrl = originCheck.value;

      const secretCheck = validateAsterV3SecretPath(secretToEncrypt);
      if (!secretCheck.ok) {
        return NextResponse.json({ error: secretCheck.error }, { status: 400 });
      }
      secretToEncrypt = secretCheck.value;
    }

    const slug = parsed.data.slug || slugify(name);

    const existing = await prisma.aIProvider.findUnique({ where: { slug } });
    if (existing) {
      return NextResponse.json(
        { error: `A provider with slug "${slug}" already exists.` },
        { status: 409 }
      );
    }

    const apiKeyEncrypted = secretToEncrypt ? encryptSecret(secretToEncrypt) : null;

    const provider = await prisma.aIProvider.create({
      data: {
        name,
        slug,
        type,
        baseUrl,
        apiKeyEncrypted,
        isEnabled,
        isVerified: false,
      },
    });

    return NextResponse.json(
      {
        provider: {
          id: provider.id,
          name: provider.name,
          slug: provider.slug,
          type: provider.type,
          baseUrl: provider.baseUrl,
          hasApiKey: Boolean(provider.apiKeyEncrypted),
          isEnabled: provider.isEnabled,
          isVerified: provider.isVerified,
          lastCheckedAt: null,
          lastError: null,
          modelCount: 0,
          createdAt: provider.createdAt.toISOString(),
          updatedAt: provider.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[admin/providers] POST error:", err);
    return NextResponse.json(
      { error: "Failed to create provider." },
      { status: 500 }
    );
  }
}
