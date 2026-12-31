import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { saveUploadedFile } from "@/lib/storage";
import { getVoiceEngineOrigin, getVoiceEngineSettings } from "@/lib/voice/config";
import {
  redactVoiceSecrets,
  VoiceEngineError,
  VoiceGradioSession,
} from "@/lib/voice/gradio-client";

export const runtime = "nodejs";
export const maxDuration = 300;

const designSchema = z.object({
  description: z.string().trim().min(5, "Please describe the voice you want to create.").max(1000),
  sampleText: z.string().trim().min(2, "Please enter a sample line.").max(2000),
  seed: z.number().int().min(-1).max(2_147_483_647).optional().default(-1),
  temperature: z.number().min(0.05).max(2).optional().default(0.9),
  consentConfirmed: z.literal(true, {
    errorMap: () => ({
      message: "Please confirm this synthetic voice will be used responsibly and labeled as AI-generated.",
    }),
  }),
  saveToLibrary: z.boolean().optional().default(false),
});

function statusHeader(status: string): string {
  return encodeURIComponent(redactVoiceSecrets(status || "ok").slice(0, 180));
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`voice:design:${auth.user.id}`, 6, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  const startTime = Date.now();

  try {
    const settings = await getVoiceEngineSettings();
    if (!settings.enabled) {
      return NextResponse.json(
        { error: "Voice Studio is currently disabled by the administrator.", code: "VOICE_DISABLED" },
        { status: 503 }
      );
    }
    if (settings.adminOnly && auth.user.role !== "ADMIN") {
      return NextResponse.json(
        {
          error:
            "Voice generation is currently restricted to administrators until an authenticated isolated backend is configured.",
          code: "VOICE_ADMIN_ONLY",
        },
        { status: 403 }
      );
    }

    const origin = await getVoiceEngineOrigin();
    if (!origin) {
      return NextResponse.json(
        { error: "Voice Engine is not configured.", code: "NOT_CONFIGURED" },
        { status: 503 }
      );
    }

    const body = await req.json();
    const parsed = designSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid voice design request." },
        { status: 400 }
      );
    }

    const { description, sampleText, seed, temperature, saveToLibrary } = parsed.data;
    const session = new VoiceGradioSession(origin);
    const result = await session.designVoice(
      { description, sampleText, seed, temperature },
      req.signal
    );

    await prisma.usageRecord
      .create({
        data: {
          userId: auth.user.id,
          modelName: "Voice Design (Qwen3-TTS)",
          providerSlug: "voice-studio",
          requestType: "voice_design",
          latencyMs: Date.now() - startTime,
          success: true,
        },
      })
      .catch(() => undefined);

    if (saveToLibrary) {
      const fileName = `aster-design-${Date.now()}.wav`;
      const saved = await saveUploadedFile({
        userId: auth.user.id,
        originalName: fileName,
        mimeType: result.audio.mimeType,
        buffer: result.audio.buffer,
        isGenerated: true,
      });

      const storedFile = await prisma.storedFile.create({
        data: {
          userId: auth.user.id,
          name: saved.safeName,
          originalName: fileName,
          mimeType: result.audio.mimeType,
          size: result.audio.buffer.length,
          kind: "voice_audio",
          storagePath: saved.storagePath,
          metadata: JSON.stringify({
            mode: "design",
            descriptionPreview: description.slice(0, 160),
            textPreview: sampleText.slice(0, 160),
            seed,
            temperature,
            aiGenerated: true,
            consentConfirmed: true,
          }),
        },
      });

      return NextResponse.json(
        {
          saved: true,
          aiGenerated: true,
          status: result.status,
          file: {
            id: storedFile.id,
            name: storedFile.name,
            originalName: storedFile.originalName,
            mimeType: storedFile.mimeType,
            size: storedFile.size,
            kind: storedFile.kind,
            url: `/api/files/${storedFile.id}`,
            createdAt: storedFile.createdAt.toISOString(),
          },
        },
        {
          status: 201,
          headers: {
            "X-Aster-Generated": "ai-voice",
            "X-Aster-Voice-Status": statusHeader(result.status),
          },
        }
      );
    }

    return new NextResponse(new Uint8Array(result.audio.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.audio.mimeType || "audio/wav",
        "Content-Disposition": `inline; filename="aster-design-${Date.now()}.wav"`,
        "Cache-Control": "no-store",
        "X-Aster-Generated": "ai-voice",
        "X-Aster-Voice-Status": statusHeader(result.status),
      },
    });
  } catch (err) {
    if (err instanceof VoiceEngineError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        {
          status: err.statusCode,
          headers: { "X-Aster-Voice-Status": statusHeader(err.code) },
        }
      );
    }
    const message = redactVoiceSecrets(err instanceof Error ? err.message : "Voice design failed.");
    console.error("[voice/design] error:", message);
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { "X-Aster-Voice-Status": "error" } }
    );
  }
}
