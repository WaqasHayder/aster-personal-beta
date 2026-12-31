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

  const limit = checkRateLimit(`voice:narrate:${auth.user.id}`, 4, 60_000);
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
        { error: "Please confirm you own or have permission for the narrator voice." },
        { status: 400 }
      );
    }

    const audio = formData.get("audio");
    if (!(audio instanceof File) || audio.size === 0 || audio.size > VOICE_MAX_REF_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Please upload or record a narrator reference clip (max 15 MB)." },
        { status: 400, headers: { "X-Aster-Voice-Status": "error" } }
      );
    }
    if (!isAllowedAudioFile(audio)) {
      return NextResponse.json(
        { error: "Unsupported audio format. Please use WAV, MP3, M4A, OGG, FLAC, or WebM." },
        { status: 400, headers: { "X-Aster-Voice-Status": "error" } }
      );
    }

    const title = String(formData.get("title") || "Chapter 1").trim().slice(0, 120);
    const body = String(formData.get("body") || "").trim();
    if (body.length < 10 || body.length > 10000) {
      return NextResponse.json(
        { error: "Chapter text must be between 10 and 10,000 characters." },
        { status: 400 }
      );
    }

    const refText = String(formData.get("refText") || "").trim().slice(0, 2000);
    const rawModel = String(formData.get("model") || "qwen").trim();
    const model: VoiceModelId = rawModel === "zonos3-mini" ? "zonos3-mini" : "qwen";
    const seedRaw = Number(formData.get("seed") ?? -1);
    const seed = Number.isFinite(seedRaw) ? Math.trunc(seedRaw) : -1;
    const tempRaw = Number(formData.get("temperature") ?? 0.9);
    const temperature = Number.isFinite(tempRaw) ? Math.min(1.2, Math.max(0.1, tempRaw)) : 0.9;
    const xvecOnly = formData.get("xvecOnly") === "true" || formData.get("xvecOnly") === "on";
    const paraGapRaw = Number(formData.get("paraGap") ?? 0.6);
    const paraGap = Number.isFinite(paraGapRaw) ? Math.min(3, Math.max(0.1, paraGapRaw)) : 0.6;
    const checkWhisper = formData.get("checkWhisper") === "true" || formData.get("checkWhisper") === "on";
    const saveToLibrary =
      formData.get("saveToLibrary") === "true" || formData.get("saveToLibrary") === "on";

    const session = new VoiceGradioSession(origin);
    const result = await session.narrateChapter(
      {
        audio: {
          buffer: Buffer.from(await audio.arrayBuffer()),
          fileName: audio.name || "narrator.wav",
          mimeType: normalizeAudioMime(audio.name || "narrator.wav", audio.type),
        },
        title,
        body,
        refText,
        model,
        temperature,
        xvecOnly,
        seed,
        paraGap,
        checkWhisper,
      },
      req.signal
    );

    await prisma.usageRecord
      .create({
        data: {
          userId: auth.user.id,
          modelName: `Narrate (${model})`,
          providerSlug: "voice-studio",
          requestType: "voice_narrate",
          latencyMs: Date.now() - startTime,
          success: true,
        },
      })
      .catch(() => undefined);

    if (saveToLibrary) {
      const fileName = `aster-narrate-${Date.now()}.wav`;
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
            mode: "narrate",
            model,
            textPreview: `${title}: ${body.slice(0, 120)}`,
            seed,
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
        "Content-Disposition": `inline; filename="aster-chapter-${Date.now()}.wav"`,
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
    const message = redactVoiceSecrets(err instanceof Error ? err.message : "Narration failed.");
    console.error("[voice/narrate] error:", message);
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { "X-Aster-Voice-Status": "error" } }
    );
  }
}
