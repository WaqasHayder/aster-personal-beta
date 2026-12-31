import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { saveUploadedFile } from "@/lib/storage";
import { getVoiceEngineOrigin, getVoiceEngineSettings } from "@/lib/voice/config";
import {
  normalizeAudioMime,
  redactVoiceSecrets,
  VOICE_ALLOWED_AUDIO_EXTS,
  VOICE_MAX_REF_UPLOAD_BYTES,
  VoiceEngineError,
  VoiceGradioSession,
  type VoiceModelId,
} from "@/lib/voice/gradio-client";

export const runtime = "nodejs";
export const maxDuration = 300;

function isAllowedAudioFile(file: File): boolean {
  const lowerName = (file.name || "").toLowerCase();
  const hasAllowedExt = Array.from(VOICE_ALLOWED_AUDIO_EXTS).some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = !file.type || file.type.startsWith("audio/") || file.type === "video/webm";
  return hasAllowedExt && hasAllowedMime;
}

function statusHeader(status: string): string {
  return encodeURIComponent(redactVoiceSecrets(status || "ok").slice(0, 180));
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`voice:mix:${auth.user.id}`, 6, 60_000);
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
        { error: "Voice generation is currently restricted to administrators.", code: "VOICE_ADMIN_ONLY" },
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

    const formData = await req.formData();
    const consent = formData.get("consentConfirmed");
    if (consent !== "true" && consent !== "on" && consent !== "1") {
      return NextResponse.json(
        { error: "Please confirm you own or have explicit consent for both reference voices." },
        { status: 400 }
      );
    }

    const voiceA = formData.get("voiceA");
    const voiceB = formData.get("voiceB");
    if (!(voiceA instanceof File) || !(voiceB instanceof File)) {
      return NextResponse.json(
        { error: "Please upload or record both Voice A and Voice B reference clips." },
        { status: 400 }
      );
    }
    if (
      voiceA.size === 0 ||
      voiceA.size > VOICE_MAX_REF_UPLOAD_BYTES ||
      voiceB.size === 0 ||
      voiceB.size > VOICE_MAX_REF_UPLOAD_BYTES
    ) {
      return NextResponse.json(
        { error: "Each reference clip must be between 1 byte and 15 MB." },
        { status: 400, headers: { "X-Aster-Voice-Status": "error" } }
      );
    }
    if (!isAllowedAudioFile(voiceA) || !isAllowedAudioFile(voiceB)) {
      return NextResponse.json(
        { error: "Unsupported audio format. Please use WAV, MP3, M4A, OGG, FLAC, or WebM." },
        { status: 400, headers: { "X-Aster-Voice-Status": "error" } }
      );
    }

    const rawModel = String(formData.get("model") || "qwen").trim();
    const model: VoiceModelId = rawModel === "zonos3-mini" ? "zonos3-mini" : "qwen";
    const sampleText = String(formData.get("sampleText") || "").trim();
    if (sampleText.length < 2 || sampleText.length > 2000) {
      return NextResponse.json(
        { error: "Sample line must be between 2 and 2,000 characters." },
        { status: 400 }
      );
    }
    const blendRaw = Number(formData.get("blend") ?? 50);
    const blend = Number.isFinite(blendRaw) ? Math.min(100, Math.max(0, Math.round(blendRaw))) : 50;
    const seedRaw = Number(formData.get("seed") ?? -1);
    const seed = Number.isFinite(seedRaw) ? Math.trunc(seedRaw) : -1;
    const tempRaw = Number(formData.get("temperature") ?? 0.9);
    const temperature = Number.isFinite(tempRaw) ? Math.min(1.2, Math.max(0.1, tempRaw)) : 0.9;
    const saveToLibrary =
      formData.get("saveToLibrary") === "true" || formData.get("saveToLibrary") === "on";

    const session = new VoiceGradioSession(origin);
    const result = await session.mixVoices(
      {
        voiceA: {
          buffer: Buffer.from(await voiceA.arrayBuffer()),
          fileName: voiceA.name || "voice-a.wav",
          mimeType: normalizeAudioMime(voiceA.name || "voice-a.wav", voiceA.type),
        },
        voiceB: {
          buffer: Buffer.from(await voiceB.arrayBuffer()),
          fileName: voiceB.name || "voice-b.wav",
          mimeType: normalizeAudioMime(voiceB.name || "voice-b.wav", voiceB.type),
        },
        model,
        blend,
        sampleText,
        seed,
        temperature,
      },
      req.signal
    );

    await prisma.usageRecord
      .create({
        data: {
          userId: auth.user.id,
          modelName: `Voice Mix (${model})`,
          providerSlug: "voice-studio",
          requestType: "voice_mix",
          latencyMs: Date.now() - startTime,
          success: true,
        },
      })
      .catch(() => undefined);

    if (saveToLibrary) {
      const fileName = `aster-mix-${Date.now()}.wav`;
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
            mode: "mix",
            model,
            blend,
            textPreview: sampleText.slice(0, 160),
            seed,
            temperature,
            aiGenerated: true,
          }),
        },
      });
      return NextResponse.json(
        {
          saved: true,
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
        "Content-Disposition": `inline; filename="aster-mix-${Date.now()}.wav"`,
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
    const message = redactVoiceSecrets(err instanceof Error ? err.message : "Voice mix failed.");
    console.error("[voice/mix] error:", message);
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { "X-Aster-Voice-Status": "error" } }
    );
  }
}
