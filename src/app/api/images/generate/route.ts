import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { saveUploadedFile } from "@/lib/storage";
import { generateImage } from "@/lib/ai/providers";
import { redactAsterV3Secrets } from "@/lib/ai/aster-v3-colab";
import { resolveVerifiedModel } from "@/lib/ai/router";
import type { GeneratedImageItem, MessageDTO } from "@/types/aster";

export const runtime = "nodejs";
export const maxDuration = 120;

const generateImageSchema = z.object({
  prompt: z.string().trim().min(2, "Please enter an image prompt.").max(4000),
  modelId: z.string().trim().min(1).nullable().optional(),
  size: z
    .enum(["1024x1024", "1792x1024", "1024x1792", "1536x1024", "1024x1536"])
    .optional(),
  aspectRatio: z.enum(["1:1", "16:9", "9:16", "4:3"]).optional(),
  count: z.number().int().min(1).max(3).optional(),
  quality: z.enum(["standard", "hd"]).optional(),
  conversationId: z.string().trim().min(1).nullable().optional(),
  projectId: z.string().trim().min(1).nullable().optional(),
});

function resolveSize(size?: string, aspectRatio?: string): string {
  if (size) return size;
  switch (aspectRatio) {
    case "16:9":
      return "1792x1024";
    case "9:16":
      return "1024x1792";
    case "4:3":
      return "1536x1024";
    default:
      return "1024x1024";
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`images:gen:${auth.user.id}`, 10, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  const startTime = Date.now();

  try {
    const body = await req.json();
    const parsed = generateImageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid image request." },
        { status: 400 }
      );
    }

    const {
      prompt,
      modelId,
      size,
      aspectRatio,
      count = 1,
      quality = "standard",
      conversationId,
      projectId,
    } = parsed.data;

    const targetSize = resolveSize(size, aspectRatio);

    // Strictly resolve an image-capable verified model — never falls back to a text model
    const resolvedModel = await resolveVerifiedModel({
      requestedModelId: modelId,
      capability: "imageGen",
    });

    if (!resolvedModel) {
      return NextResponse.json(
        {
          error:
            "No verified image generation model is configured. An administrator needs to configure and verify an image-capable provider (such as OpenAI DALL-E or gpt-image) in Management.",
          code: "IMAGE_MODEL_NOT_CONFIGURED",
        },
        { status: 400 }
      );
    }

    if (conversationId) {
      const conv = await prisma.conversation.findFirst({
        where: { id: conversationId, userId: auth.user.id },
      });
      if (!conv) {
        return NextResponse.json(
          { error: "Conversation not found." },
          { status: 404 }
        );
      }
    }
    if (projectId) {
      const proj = await prisma.project.findFirst({
        where: { id: projectId, userId: auth.user.id },
      });
      if (!proj) {
        return NextResponse.json(
          { error: "Project not found." },
          { status: 404 }
        );
      }
    }

    const images: GeneratedImageItem[] = [];
    const savedFiles: Array<{
      id: string;
      name: string;
      mimeType: string;
      size: number;
      kind: string;
      url: string;
      createdAt: string;
    }> = [];
    let lastRevisedPrompt: string | undefined;

    for (let i = 0; i < count; i++) {
      const generated = await generateImage({
        provider: resolvedModel.provider,
        modelKey: resolvedModel.modelKey,
        prompt,
        size: targetSize,
        quality,
        signal: req.signal,
      });

      if (generated.revisedPrompt) {
        lastRevisedPrompt = generated.revisedPrompt;
      }

      const ext = generated.mimeType.includes("jpeg")
        ? "jpg"
        : generated.mimeType.includes("webp")
        ? "webp"
        : "png";
      const fileName = `aster-image-${Date.now()}-${i + 1}.${ext}`;

      const saved = await saveUploadedFile({
        userId: auth.user.id,
        originalName: fileName,
        mimeType: generated.mimeType,
        buffer: generated.buffer,
        isGenerated: true,
      });

      const storedFile = await prisma.storedFile.create({
        data: {
          userId: auth.user.id,
          projectId: projectId ?? null,
          conversationId: conversationId ?? null,
          name: saved.safeName,
          originalName: fileName,
          mimeType: generated.mimeType,
          size: generated.buffer.length,
          kind: "generated_image",
          storagePath: saved.storagePath,
          metadata: JSON.stringify({
            prompt,
            revisedPrompt: generated.revisedPrompt,
            size: targetSize,
            aspectRatio: aspectRatio || "1:1",
            quality,
            modelName: resolvedModel.displayName,
          }),
        },
      });

      images.push({
        fileId: storedFile.id,
        url: `/api/files/${storedFile.id}`,
        prompt,
        aspectRatio: aspectRatio || targetSize,
      });

      savedFiles.push({
        id: storedFile.id,
        name: storedFile.name,
        mimeType: storedFile.mimeType,
        size: storedFile.size,
        kind: storedFile.kind,
        url: `/api/files/${storedFile.id}`,
        createdAt: storedFile.createdAt.toISOString(),
      });
    }

    let messageDto: MessageDTO | undefined;
    if (conversationId) {
      const msg = await prisma.message.create({
        data: {
          conversationId,
          role: "assistant",
          content: lastRevisedPrompt
            ? `Generated image: ${lastRevisedPrompt}`
            : `Generated ${images.length} image${images.length > 1 ? "s" : ""} for: "${prompt}"`,
          modelId: resolvedModel.id,
          modelName: resolvedModel.displayName,
          generatedImages: JSON.stringify(images),
          latencyMs: Date.now() - startTime,
        },
      });
      messageDto = {
        id: msg.id,
        conversationId: msg.conversationId,
        role: "assistant",
        content: msg.content,
        modelId: msg.modelId,
        modelName: msg.modelName,
        attachments: [],
        toolCalls: [],
        generatedImages: images,
        createdAt: msg.createdAt.toISOString(),
      };
    }

    await prisma.usageRecord.create({
      data: {
        userId: auth.user.id,
        modelId: resolvedModel.id,
        modelName: resolvedModel.displayName,
        providerSlug: resolvedModel.provider.slug,
        requestType: "image",
        latencyMs: Date.now() - startTime,
        success: true,
      },
    });

    return NextResponse.json(
      {
        images,
        image: images[0],
        revisedPrompt: lastRevisedPrompt,
        message: messageDto,
        messageId: messageDto?.id ?? null,
        files: savedFiles,
        file: savedFiles[0],
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const rawMessage =
      err instanceof Error ? err.message : "Image generation failed.";
    const message = redactAsterV3Secrets(rawMessage);
    console.error("[images/generate] error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
