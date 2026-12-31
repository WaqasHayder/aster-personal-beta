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

  const limit = checkRateLimit(`voice:dialogue:${auth.user.id}`, 4, 60_000);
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
        { error: "Please confirm you own or have permission for all speaker voice clips." },
        { status: 400 }
      );
    }

    const script = String(formData.get("script") || "").trim();
    if (script.length < 4 || script.length > 6000) {
      return NextResponse.json(
        { error: "Dialogue script must be between 4 and 6,000 characters." },
        { status: 400 }
      );
    }

    const rawModel = String(formData.get("model") || "qwen").trim();
    const model: VoiceModelId = rawModel === "zonos3-mini" ? "zonos3-mini" : "qwen";
    const gapRaw = Number(formData.get("gap") ?? 0.4);
    const gap = Number.isFinite(gapRaw) ? Math.min(3, Math.max(0, gapRaw)) : 0.4;
    const seedRaw = Number(formData.get("seed") ?? -1);
    const seed = Number.isFinite(seedRaw) ? Math.trunc(seedRaw) : -1;
    const tempRaw = Number(formData.get("temperature") ?? 0.9);
    const temperature = Number.isFinite(tempRaw) ? Math.min(1.2, Math.max(0.1, tempRaw)) : 0.9;
    const xvecOnly = formData.get("xvecOnly") === "true" || formData.get("xvecOnly") === "on";
    const rawFmt = String(formData.get("format") || "Full WAV");
    const fmt =
      rawFmt === "ZIP: WAV + line clips + subtitles"
        ? "ZIP: WAV + line clips + subtitles"
        : "Full WAV";
    const saveToLibrary =
      formData.get("saveToLibrary") === "true" || formData.get("saveToLibrary") === "on";

    const speakers: Array<{
      name: string;
      transcript: string;
      audio?: { buffer: Buffer; fileName: string; mimeType: string };
    }> = [];

    let hasAudio = false;
    for (let i = 1; i <= 4; i += 1) {
      const name = String(formData.get(`speakerName${i}`) || `Voice ${i}`).trim();
      const transcript = String(formData.get(`speakerTranscript${i}`) || "").trim();
      const file = formData.get(`speakerAudio${i}`);
      if (file instanceof File && file.size > 0) {
        if (file.size > VOICE_MAX_REF_UPLOAD_BYTES) {
          return NextResponse.json(
            { error: `Speaker ${i} reference clip exceeds 15 MB.` },
            { status: 400, headers: { "X-Aster-Voice-Status": "error" } }
          );
        }
        if (!isAllowedAudioFile(file)) {
          return NextResponse.json(
            { error: `Speaker ${i} audio format is unsupported. Please use WAV, MP3, M4A, OGG, FLAC, or WebM.` },
            { status: 400, headers: { "X-Aster-Voice-Status": "error" } }
          );
        }
        hasAudio = true;
        speakers.push({
          name,
          transcript,
          audio: {
            buffer: Buffer.from(await file.arrayBuffer()),
            fileName: file.name || `speaker-${i}.wav`,
            mimeType: normalizeAudioMime(file.name || `speaker-${i}.wav`, file.type),
          },
        });
      } else {
        speakers.push({ name, transcript });
      }
    }

    if (!hasAudio) {
      return NextResponse.json(
        { error: "Please attach at least one speaker reference clip." },
        { status: 400 }
      );
    }

    const session = new VoiceGradioSession(origin);
    const result = await session.makeDialogueScene(
      { model, script, gap, seed, fmt, temperature, xvecOnly, speakers },
      req.signal
    );

    await prisma.usageRecord
      .create({
        data: {
          userId: auth.user.id,
          modelName: `Dialogue (${model})`,
          providerSlug: "voice-studio",
          requestType: "voice_dialogue",
          latencyMs: Date.now() - startTime,
          success: true,
        },
      })
      .catch(() => undefined);

    if (saveToLibrary && result.output.mimeType.startsWith("audio/")) {
      const fileName = `aster-dialogue-${Date.now()}.wav`;
      const saved = await saveUploadedFile({
        userId: auth.user.id,
        originalName: fileName,
        mimeType: result.output.mimeType,
        buffer: result.output.buffer,
        isGenerated: true,
      });
      const storedFile = await prisma.storedFile.create({
        data: {
          userId: auth.user.id,
          name: saved.safeName,
          originalName: fileName,
          mimeType: result.output.mimeType,
          size: result.output.buffer.length,
          kind: "voice_audio",
          storagePath: saved.storagePath,
          metadata: JSON.stringify({
            mode: "dialogue",
            model,
            textPreview: script.slice(0, 160),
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

    return new NextResponse(new Uint8Array(result.output.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.output.mimeType,
        "Content-Disposition": `inline; filename="${result.output.fileName}"`,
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
    const message = redactVoiceSecrets(err instanceof Error ? err.message : "Dialogue generation failed.");
    console.error("[voice/dialogue] error:", message);
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { "X-Aster-Voice-Status": "error" } }
    );
  }
}
