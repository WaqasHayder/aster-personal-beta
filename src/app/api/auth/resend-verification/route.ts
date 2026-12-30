import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateSecureToken, hashToken } from "@/lib/crypto";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const auth = await requireUser();
  if (auth.error) return auth.error;

  const limit = checkRateLimit(`auth:resend-verify:${auth.user.id}`, 5, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  try {
    if (auth.user.emailVerified) {
      return NextResponse.json({
        ok: true,
        alreadyVerified: true,
        message: "Your email address is already verified.",
      });
    }

    const rawVerifyToken = generateSecureToken(32);
    const tokenHash = hashToken(rawVerifyToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.verificationToken.deleteMany({
        where: { userId: auth.user.id },
      }),
      prisma.verificationToken.create({
        data: {
          userId: auth.user.id,
          tokenHash,
          expiresAt,
        },
      }),
    ]);

    if (process.env.NODE_ENV !== "production") {
      const origin = req.nextUrl.origin;
      const devVerifyUrl = `${origin}/auth/verify-email?token=${rawVerifyToken}`;
      return NextResponse.json({
        ok: true,
        message: "Verification link generated. Open the link below to verify your email.",
        devVerifyUrl,
      });
    }

    return NextResponse.json({
      ok: true,
      smtpConfigured: false,
      message:
        "A fresh 24-hour verification token was created, but outbound SMTP email delivery is not configured on this server yet.",
    });
  } catch (err) {
    console.error("[auth/resend-verification] error:", err);
    return NextResponse.json(
      { error: "Unable to create verification link. Please try again." },
      { status: 500 }
    );
  }
}
