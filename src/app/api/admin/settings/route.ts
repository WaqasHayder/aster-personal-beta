import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateAppSettingsSchema = z.record(
  z.string().min(1).max(100),
  z.union([z.string(), z.number(), z.boolean()])
);

const DEFAULT_APP_SETTINGS: Record<string, string> = {
  appName: "Aster AI",
  allowRegistration: "true",
  requireEmailVerification: "false",
  defaultMaxUploadMb: "20",
  defaultChatRpm: "30",
  enableWebResearch: "true",
  enableImageGeneration: "true",
};

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const records = await prisma.appSetting.findMany();
    const settings: Record<string, string> = { ...DEFAULT_APP_SETTINGS };
    for (const r of records) {
      settings[r.key] = r.value;
    }

    return NextResponse.json({ settings });
  } catch (err) {
    console.error("[admin/settings] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load app settings." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const payload =
      body && typeof body === "object" && "settings" in body
        ? body.settings
        : body;

    const parsed = updateAppSettingsSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings payload." },
        { status: 400 }
      );
    }

    const entries = Object.entries(parsed.data);
    await prisma.$transaction(
      entries.map(([key, value]) =>
        prisma.appSetting.upsert({
          where: { key },
          create: { key, value: String(value) },
          update: { value: String(value) },
        })
      )
    );

    const records = await prisma.appSetting.findMany();
    const settings: Record<string, string> = { ...DEFAULT_APP_SETTINGS };
    for (const r of records) {
      settings[r.key] = r.value;
    }

    return NextResponse.json({ settings });
  } catch (err) {
    console.error("[admin/settings] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to save app settings." },
      { status: 500 }
    );
  }
}
