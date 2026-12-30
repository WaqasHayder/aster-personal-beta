import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { generateSecureToken, hashToken } from "@/lib/crypto";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

const forgotSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`auth:forgot:${ip}`, 10, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  try {
    const body = await req.json();
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid email." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });

    const response: Record<string, unknown> = {
      ok: true,
      message:
        "If an account exists for that email, password reset instructions have been generated.",
    };

    if (user && user.isActive) {
      const rawToken = generateSecureToken(32);
      const tokenHash = hashToken(rawToken);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
        },
      });

      if (process.env.NODE_ENV !== "production") {
        response.devResetUrl = `${req.nextUrl.origin}/auth/reset-password?token=${rawToken}`;
        response.devResetToken = rawToken;
      }
    }

    return NextResponse.json(response);
  } catch (err) {
    console.error("[auth/forgot-password] error:", err);
    return NextResponse.json(
      { error: "Unable to process password reset request." },
      { status: 500 }
    );
  }
}
