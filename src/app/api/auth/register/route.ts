import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
} from "@/lib/crypto";
import { createSession } from "@/lib/auth";
import { checkRateLimit, getClientIp, rateLimitResponse } from "@/lib/rate-limit";

const registerSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(255),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .max(128, "Password is too long."),
  name: z.string().trim().min(1, "Name is required.").max(100),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`auth:register:${ip}`, 15, 60_000);
  if (!limit.allowed) return rateLimitResponse(limit);

  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const { password, name } = parsed.data;
    const firstName = name.split(/\s+/)[0] || name;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    // Public registration ALWAYS assigns the standard USER role.
    // Administrator promotion is strictly restricted to the server-side CLI (`npm run admin:promote`).
    const role = "USER";
    const passwordHash = hashPassword(password);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        firstName,
        role,
        provider: "email",
        preferences: {
          create: {},
        },
      },
      include: {
        preferences: true,
      },
    });

    const rawVerifyToken = generateSecureToken(32);
    const tokenHash = hashToken(rawVerifyToken);
    await prisma.verificationToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    await createSession(user.id, {
      userAgent: req.headers.get("user-agent"),
      ipAddress: ip,
    });

    const responseBody: Record<string, unknown> = {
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
      preferences: user.preferences,
    };

    if (process.env.NODE_ENV !== "production") {
      const origin = req.nextUrl.origin;
      responseBody.devVerifyUrl = `${origin}/auth/verify-email?token=${rawVerifyToken}`;
      responseBody.devVerifyToken = rawVerifyToken;
    }

    return NextResponse.json(responseBody, { status: 201 });
  } catch (err) {
    console.error("[auth/register] error:", err);
    return NextResponse.json(
      { error: "Unable to create account. Please try again." },
      { status: 500 }
    );
  }
}
