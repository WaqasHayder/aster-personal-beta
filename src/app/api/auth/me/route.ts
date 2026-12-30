import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function getOAuthAvailability() {
  return {
    google: Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() &&
        process.env.GOOGLE_CLIENT_SECRET?.trim()
    ),
    microsoft: Boolean(
      process.env.MICROSOFT_CLIENT_ID?.trim() &&
        process.env.MICROSOFT_CLIENT_SECRET?.trim()
    ),
  };
}

export async function GET() {
  const oauth = getOAuthAvailability();
  try {
    const authUser = await getCurrentUser();
    if (!authUser) {
      return NextResponse.json(
        { user: null, preferences: null, oauth },
        { status: 401 }
      );
    }

    let preferences = await prisma.userPreference.findUnique({
      where: { userId: authUser.id },
    });
    if (!preferences) {
      preferences = await prisma.userPreference.create({
        data: { userId: authUser.id },
      });
    }

    return NextResponse.json({
      user: {
        id: authUser.id,
        email: authUser.email,
        name: authUser.name,
        firstName: authUser.firstName,
        avatarUrl: authUser.avatarUrl,
        role: authUser.role,
        emailVerified: authUser.emailVerified?.toISOString() ?? null,
      },
      preferences: {
        theme: preferences.theme,
        fontSize: preferences.fontSize,
        reducedMotion: preferences.reducedMotion,
        sidebarCollapsed: preferences.sidebarCollapsed,
        memoryEnabled: preferences.memoryEnabled,
        customInstructions: preferences.customInstructions,
        responseStyle: preferences.responseStyle,
        preferredLanguage: preferences.preferredLanguage,
        preferredModelId: preferences.preferredModelId,
        notificationsEmail: preferences.notificationsEmail,
        shareAnalytics: preferences.shareAnalytics,
      },
      oauth,
    });
  } catch (err) {
    console.error("[auth/me] error:", err);
    return NextResponse.json(
      { error: "Failed to load session.", oauth },
      { status: 500 }
    );
  }
}
