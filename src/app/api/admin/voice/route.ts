import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import {
  getVoiceEngineSettings,
  saveVoiceEngineSettings,
  testVoiceEngineConnection,
} from "@/lib/voice/config";
import { VoiceEngineError } from "@/lib/voice/gradio-client";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

const patchSchema = z.object({
  origin: z.string().trim().optional(),
  clearOrigin: z.boolean().optional(),
  enabled: z.boolean().optional(),
  adminOnly: z.boolean().optional(),
});

const testSchema = z.object({
  origin: z.string().trim().optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const settings = await getVoiceEngineSettings();
    return NextResponse.json({ settings }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[admin/voice] GET error:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "Failed to load Voice Engine settings." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid Voice Engine settings." },
        { status: 400 }
      );
    }

    const settings = await saveVoiceEngineSettings(parsed.data);
    return NextResponse.json({ settings });
  } catch (err) {
    if (err instanceof VoiceEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.statusCode });
    }
    console.error("[admin/voice] PATCH error:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "Failed to save Voice Engine settings." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = testSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid test request." }, { status: 400 });
    }

    const result = await testVoiceEngineConnection(parsed.data.origin);
    return NextResponse.json(result, { status: result.ok ? 200 : 200 });
  } catch (err) {
    if (err instanceof VoiceEngineError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.statusCode });
    }
    console.error("[admin/voice] POST test error:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "Voice Engine connection test failed." }, { status: 500 });
  }
}
