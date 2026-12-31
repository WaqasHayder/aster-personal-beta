import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getVoiceEngineOrigin, getVoiceEngineSettings } from "@/lib/voice/config";
import {
  normalizeAudioMime,
  redactVoiceSecrets,
  VOICE_ALLOWED_AUDIO_EXTS,
  VOICE_MAX_REF_UPLOAD_BYTES,
  VoiceEngineError,
  VoiceGradioSession,
} from "@/lib/voice/gradio-client";

export const runtime = "nodejs";
export const maxDuration = 120;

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

  const limit = checkRateLimit(`voice:transcribe:${auth.user.id}`, 10, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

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
          error: "Please confirm you own this voice or have explicit permission to use it.",
          code: "CONSENT_REQUIRED",
        },
        { status: 400 }
      );
    }

    const audio = formData.get("audio");
    if (!(audio instanceof File)) {
      return NextResponse.json({ error: "Please upload or record a reference audio clip." }, { status: 400 });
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

    const buffer = Buffer.from(await audio.arrayBuffer());
    const fileName = audio.name || "reference.wav";
    const session = new VoiceGradioSession(origin);
    const result = await session.prepareAndTranscribe(
      buffer,
      fileName,
      normalizeAudioMime(fileName, audio.type),
      req.signal
    );

    return NextResponse.json(
      {
        transcript: result.transcript,
        status: result.status,
      },
      { headers: { "X-Aster-Voice-Status": statusHeader(result.status) } }
    );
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
    const message = redactVoiceSecrets(err instanceof Error ? err.message : "Transcription failed.");
    console.error("[voice/transcribe] error:", message);
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { "X-Aster-Voice-Status": "error" } }
    );
  }
}
