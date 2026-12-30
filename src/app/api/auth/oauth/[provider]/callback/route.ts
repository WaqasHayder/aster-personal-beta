import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth";
import { getClientIp } from "@/lib/rate-limit";
import { OAUTH_STATE_COOKIE, resolvePublicOrigin } from "@/lib/oauth";

interface OAuthProfile {
  email: string;
  name: string;
  avatarUrl: string | null;
  providerAccountId: string;
  emailVerified: boolean;
}

async function exchangeGoogle(
  code: string,
  redirectUri: string
): Promise<OAuthProfile> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth is not configured.");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    throw new Error("Google token exchange failed.");
  }
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error("Missing Google access token.");
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userRes.ok) {
    throw new Error("Failed to fetch Google user profile.");
  }
  const info = (await userRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  if (!info.email || !info.sub) {
    throw new Error("Google profile did not include an email address.");
  }
  return {
    email: info.email.toLowerCase(),
    name: info.name?.trim() || info.email.split("@")[0],
    avatarUrl: info.picture || null,
    providerAccountId: info.sub,
    emailVerified: Boolean(info.email_verified),
  };
}

async function exchangeMicrosoft(
  code: string,
  redirectUri: string
): Promise<OAuthProfile> {
  const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
  const tenantId = process.env.MICROSOFT_TENANT_ID?.trim() || "common";
  if (!clientId || !clientSecret) {
    throw new Error("Microsoft OAuth is not configured.");
  }

  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(
      tenantId
    )}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        scope: "openid email profile User.Read",
      }),
    }
  );

  if (!tokenRes.ok) {
    throw new Error("Microsoft token exchange failed.");
  }
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error("Missing Microsoft access token.");
  }

  const userRes = await fetch("https://graph.microsoft.com/v1.0/me", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userRes.ok) {
    throw new Error("Failed to fetch Microsoft user profile.");
  }
  const info = (await userRes.json()) as {
    id?: string;
    mail?: string;
    userPrincipalName?: string;
    displayName?: string;
  };
  const email = (info.mail || info.userPrincipalName || "").toLowerCase();
  if (!email || !info.id) {
    throw new Error("Microsoft profile did not include an email address.");
  }
  return {
    email,
    name: info.displayName?.trim() || email.split("@")[0],
    avatarUrl: null,
    providerAccountId: info.id,
    emailVerified: true,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const normalized = provider.toLowerCase();
  const origin = resolvePublicOrigin(req);

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const oauthError = req.nextUrl.searchParams.get("error");

  const cookieStore = await cookies();
  const storedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
  cookieStore.delete(OAUTH_STATE_COOKIE);

  if (oauthError || !code || !state || storedState !== `${normalized}:${state}`) {
    return NextResponse.redirect(
      `${origin}/auth/sign-in?error=oauth_failed&provider=${encodeURIComponent(
        normalized
      )}`
    );
  }

  try {
    const redirectUri = `${origin}/api/auth/oauth/${normalized}/callback`;
    const profile =
      normalized === "google"
        ? await exchangeGoogle(code, redirectUri)
        : normalized === "microsoft"
          ? await exchangeMicrosoft(code, redirectUri)
          : null;

    if (!profile) {
      return NextResponse.redirect(`${origin}/auth/sign-in?error=oauth_failed`);
    }

    let user = await prisma.user.findUnique({ where: { email: profile.email } });
    if (!user) {
      // OAuth sign-up ALWAYS creates a standard USER account — never escalates to ADMIN
      const firstName = profile.name.split(/\s+/)[0] || profile.name;
      user = await prisma.user.create({
        data: {
          email: profile.email,
          name: profile.name,
          firstName,
          avatarUrl: profile.avatarUrl,
          role: "USER",
          provider: normalized,
          providerAccountId: profile.providerAccountId,
          emailVerified: profile.emailVerified ? new Date() : null,
          preferences: { create: {} },
        },
      });
    } else if (!user.isActive) {
      return NextResponse.redirect(`${origin}/auth/sign-in?error=account_disabled`);
    } else if (profile.emailVerified && !user.emailVerified) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          emailVerified: new Date(),
          ...(profile.avatarUrl && !user.avatarUrl
            ? { avatarUrl: profile.avatarUrl }
            : {}),
        },
      });
    }

    await createSession(user.id, {
      userAgent: req.headers.get("user-agent"),
      ipAddress: getClientIp(req),
    });

    return NextResponse.redirect(`${origin}/chat`);
  } catch (err) {
    console.error(`[oauth/${normalized}/callback] error:`, err);
    return NextResponse.redirect(
      `${origin}/auth/sign-in?error=oauth_failed&provider=${encodeURIComponent(
        normalized
      )}`
    );
  }
}
