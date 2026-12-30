import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { saveUploadedFile } from "@/lib/storage";
import { getVoiceEngineOrigin, getVoiceEngineSettings } from "@/lib/voice/config";
import {
  redactVoiceSecrets,
  VOICE_MAX_REF_UPLOAD_BYTES,
  VoiceEngineError,
  VoiceGradioSession,
  type VoiceModelId,
} from "@/lib/voice/gradio-client";

export const runtime = "nodejs";
export const maxDuration = 300;

const ALLOWED_AUDIO_EXTS = new Set([".wav", ".mp3", ".m4a", ".ogg", ".webm", ".flac"]);

function isAllowedAudioFile(file: File): boolean {
  const lowerName = (file.name || "").toLowerCase();
  const hasAllowedExt = Array.from(ALLOWED_AUDIO_EXTS).some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = !file.type || file.type.startsWith("audio/") || file.type === "video/webm";
  return hasAllowedExt && hasAllowedMime;
}

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`voice:clone:${auth.user.id}`, 6, 60_000);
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

    const formData = await req.formData();
    const consent = formData.get("consentConfirmed");
    if (consent !== "true" && consent !== "on" && consent !== "1") {
      return NextResponse.json(
        {
          error: "Please confirm you own this voice or have explicit permission before cloning.",
          code: "CONSENT_REQUIRED",
        },
        { status: 400 }
      );
    }

    const audio = formData.get("audio");
    if (!(audio instanceof File)) {
      return NextResponse.json(
        { error: "Please upload or record a 10–20s reference audio clip." },
        { status: 400 }
      );
    }
    if (audio.size === 0 || audio.size > VOICE_MAX_REF_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Reference audio must be between 1 byte and 15 MB." },
        { status: 400 }
      );
    }
    if (!isAllowedAudioFile(audio)) {
      return NextResponse.json(
        { error: "Unsupported audio format. Please use WAV, MP3, M4A, OGG, FLAC, or WebM." },
        { status: 400 }
      );
    }

    const text = String(formData.get("text") || "").trim();
    if (text.length < 2 || text.length > 3000) {
      return NextResponse.json(
        { error: "Script text must be between 2 and 3,000 characters." },
        { status: 400 }
      );
    }

    const rawModel = String(formData.get("model") || "qwen").trim();
    const model: VoiceModelId = rawModel === "zonos3-mini" ? "zonos3-mini" : "qwen";
    const refText = String(formData.get("refText") || "").trim().slice(0, 2000);
    const seedRaw = Number(formData.get("seed") ?? -1);
    const seed = Number.isFinite(seedRaw) ? Math.trunc(seedRaw) : -1;
    const tempRaw = Number(formData.get("temperature") ?? 0.9);
    const temperature = Number.isFinite(tempRaw) ? Math.min(2, Math.max(0.05, tempRaw)) : 0.9;
    const xvecOnly = formData.get("xvecOnly") === "true" || formData.get("xvecOnly") === "on";
    const saveToLibrary =
      formData.get("saveToLibrary") === "true" || formData.get("saveToLibrary") === "on";

    const buffer = Buffer.from(await audio.arrayBuffer());
    const session = new VoiceGradioSession(origin);
    const result = await session.cloneSpeech(
      {
        audioBuffer: buffer,
        fileName: audio.name || "reference.wav",
        mimeType: audio.type || "audio/wav",
        model,
        text,
        refText,
        seed,
        xvecOnly,
        temperature,
      },
      req.signal
    );

    await prisma.usageRecord
      .create({
        data: {
          userId: auth.user.id,
          modelName: model === "zonos3-mini" ? "Zonos3-mini" : "Qwen3-TTS 1.7B",
          providerSlug: "voice-studio",
          requestType: "voice_clone",
          latencyMs: Date.now() - startTime,
          success: true,
        },
      })
      .catch(() => undefined);

    if (saveToLibrary) {
      const fileName = `aster-clone-${Date.now()}.wav`;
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
            mode: "clone",
            model,
            textPreview: text.slice(0, 160),
            seed,
            temperature,
            xvecOnly,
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
          refText: result.refText,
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
        { status: 201 }
      );
    }

    // Direct private binary response (temporary audio is never persisted)
    return new NextResponse(new Uint8Array(result.audio.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.audio.mimeType || "audio/wav",
        "Content-Disposition": `inline; filename="aster-clone-${Date.now()}.wav"`,
        "Cache-Control": "no-store",
        "X-Aster-Generated": "ai-voice",
        "X-Aster-Voice-Model": model,
        "X-Aster-Voice-Status": encodeURIComponent((result.status || "").slice(0, 180)),
      },
    });
  } catch (err) {
    if (err instanceof VoiceEngineError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    const message = redactVoiceSecrets(err instanceof Error ? err.message : "Voice synthesis failed.");
    console.error("[voice/clone] error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
