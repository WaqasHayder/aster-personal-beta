import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { generateSecureToken } from "@/lib/crypto";
import { OAUTH_STATE_COOKIE, resolvePublicOrigin } from "@/lib/oauth";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const normalized = provider.toLowerCase();
  const origin = resolvePublicOrigin(req);
  const cookieSecure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === "true"
      : process.env.NODE_ENV === "production";

  if (normalized === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return NextResponse.redirect(
        `${origin}/auth/sign-in?error=oauth_not_configured&provider=google`
      );
    }
    const state = generateSecureToken(24);
    const cookieStore = await cookies();
    cookieStore.set(OAUTH_STATE_COOKIE, `google:${state}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: cookieSecure,
      path: "/",
      maxAge: 600,
    });

    const redirectUri = `${origin}/api/auth/oauth/google/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "offline",
      prompt: "select_account",
    });
    return NextResponse.redirect(
      `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
    );
  }

  if (normalized === "microsoft") {
    const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
    const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return NextResponse.redirect(
        `${origin}/auth/sign-in?error=oauth_not_configured&provider=microsoft`
      );
    }
    const tenantId = process.env.MICROSOFT_TENANT_ID?.trim() || "common";
    const state = generateSecureToken(24);
    const cookieStore = await cookies();
    cookieStore.set(OAUTH_STATE_COOKIE, `microsoft:${state}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: cookieSecure,
      path: "/",
      maxAge: 600,
    });

    const redirectUri = `${origin}/api/auth/oauth/microsoft/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile User.Read",
      state,
      response_mode: "query",
    });
    return NextResponse.redirect(
      `https://login.microsoftonline.com/${encodeURIComponent(
        tenantId
      )}/oauth2/v2.0/authorize?${params.toString()}`
    );
  }

  return NextResponse.redirect(
    `${origin}/auth/sign-in?error=oauth_not_configured&provider=${encodeURIComponent(
      normalized
    )}`
  );
}
