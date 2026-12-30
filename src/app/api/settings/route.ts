import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSettingsSchema = z.object({
  // Profile fields
  name: z.string().trim().min(1).max(100).optional(),
  firstName: z.string().trim().max(60).nullable().optional(),
  avatarUrl: z.string().trim().url().max(500).nullable().optional(),
  // Preferences fields
  theme: z.enum(["dark", "light", "system"]).optional(),
  fontSize: z.enum(["compact", "default", "comfortable"]).optional(),
  reducedMotion: z.boolean().optional(),
  sidebarCollapsed: z.boolean().optional(),
  memoryEnabled: z.boolean().optional(),
  customInstructions: z.string().max(10_000).optional(),
  responseStyle: z
    .enum(["concise", "balanced", "detailed", "technical"])
    .optional(),
  preferredLanguage: z.string().trim().min(2).max(20).optional(),
  preferredModelId: z.string().trim().min(1).nullable().optional(),
  notificationsEmail: z.boolean().optional(),
  shareAnalytics: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const user = await prisma.user.findUnique({
      where: { id: auth.user.id },
      include: { preferences: true },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const prefs =
      user.preferences ??
      (await prisma.userPreference.create({ data: { userId: user.id } }));

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        firstName: user.firstName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        emailVerified: user.emailVerified?.toISOString() ?? null,
        createdAt: user.createdAt.toISOString(),
      },
      preferences: {
        theme: prefs.theme,
        fontSize: prefs.fontSize,
        reducedMotion: prefs.reducedMotion,
        sidebarCollapsed: prefs.sidebarCollapsed,
        memoryEnabled: prefs.memoryEnabled,
        customInstructions: prefs.customInstructions,
        responseStyle: prefs.responseStyle,
        preferredLanguage: prefs.preferredLanguage,
        preferredModelId: prefs.preferredModelId,
        notificationsEmail: prefs.notificationsEmail,
        shareAnalytics: prefs.shareAnalytics,
      },
    });
  } catch (err) {
    console.error("[settings] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load settings." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings." },
        { status: 400 }
      );
    }

    const d = parsed.data;

    const userUpdateData: Record<string, unknown> = {};
    if (d.name !== undefined) {
      userUpdateData.name = d.name;
      if (d.firstName === undefined) {
        userUpdateData.firstName = d.name.split(/\s+/)[0] || d.name;
      }
    }
    if (d.firstName !== undefined) {
      userUpdateData.firstName = d.firstName === "" ? null : d.firstName;
    }
    if (d.avatarUrl !== undefined) userUpdateData.avatarUrl = d.avatarUrl;

    const prefUpdateData: Record<string, unknown> = {};
    if (d.theme !== undefined) prefUpdateData.theme = d.theme;
    if (d.fontSize !== undefined) prefUpdateData.fontSize = d.fontSize;
    if (d.reducedMotion !== undefined)
      prefUpdateData.reducedMotion = d.reducedMotion;
    if (d.sidebarCollapsed !== undefined)
      prefUpdateData.sidebarCollapsed = d.sidebarCollapsed;
    if (d.memoryEnabled !== undefined)
      prefUpdateData.memoryEnabled = d.memoryEnabled;
    if (d.customInstructions !== undefined)
      prefUpdateData.customInstructions = d.customInstructions;
    if (d.responseStyle !== undefined)
      prefUpdateData.responseStyle = d.responseStyle;
    if (d.preferredLanguage !== undefined)
      prefUpdateData.preferredLanguage = d.preferredLanguage;
    if (d.preferredModelId !== undefined)
      prefUpdateData.preferredModelId = d.preferredModelId;
    if (d.notificationsEmail !== undefined)
      prefUpdateData.notificationsEmail = d.notificationsEmail;
    if (d.shareAnalytics !== undefined)
      prefUpdateData.shareAnalytics = d.shareAnalytics;

    const updatedUser =
      Object.keys(userUpdateData).length > 0
        ? await prisma.user.update({
            where: { id: auth.user.id },
            data: userUpdateData,
          })
        : await prisma.user.findUniqueOrThrow({ where: { id: auth.user.id } });

    const updatedPrefs = await prisma.userPreference.upsert({
      where: { userId: auth.user.id },
      create: {
        userId: auth.user.id,
        ...prefUpdateData,
      },
      update: prefUpdateData,
    });

    return NextResponse.json({
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        firstName: updatedUser.firstName,
        avatarUrl: updatedUser.avatarUrl,
        role: updatedUser.role,
        emailVerified: updatedUser.emailVerified?.toISOString() ?? null,
      },
      preferences: {
        theme: updatedPrefs.theme,
        fontSize: updatedPrefs.fontSize,
        reducedMotion: updatedPrefs.reducedMotion,
        sidebarCollapsed: updatedPrefs.sidebarCollapsed,
        memoryEnabled: updatedPrefs.memoryEnabled,
        customInstructions: updatedPrefs.customInstructions,
        responseStyle: updatedPrefs.responseStyle,
        preferredLanguage: updatedPrefs.preferredLanguage,
        preferredModelId: updatedPrefs.preferredModelId,
        notificationsEmail: updatedPrefs.notificationsEmail,
        shareAnalytics: updatedPrefs.shareAnalytics,
      },
    });
  } catch (err) {
    console.error("[settings] PATCH error:", err);
    return NextResponse.json(
      { error: "Failed to update settings." },
      { status: 500 }
    );
  }
}
