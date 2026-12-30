import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getVoicePublicStatus } from "@/lib/voice/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const status = await getVoicePublicStatus(auth.user.role);
    return NextResponse.json(status, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[voice/status] GET error:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json(
      { error: "Failed to load Voice Studio status." },
      { status: 500 }
    );
  }
}
