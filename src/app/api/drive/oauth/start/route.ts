import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import {
  getDriveOAuthServerConfig,
  resolveOAuthRedirectUri,
} from "@/lib/drive/config";
import { encryptTokenSecret } from "@/lib/drive/crypto";
import {
  buildGoogleDriveAuthUrl,
  createPkcePair,
  DRIVE_OAUTH_STATE_COOKIE,
} from "@/lib/drive/oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const cfg = getDriveOAuthServerConfig();
  if (!cfg.configured) {
    return NextResponse.redirect(
      new URL(
        "/admin?drive_error=" +
          encodeURIComponent(
            "GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET must be configured first."
          ),
        request.url
      )
    );
  }

  const redirectUri = resolveOAuthRedirectUri(request.url);
  const { state, codeVerifier, codeChallenge } = createPkcePair();

  const authUrl = buildGoogleDriveAuthUrl({
    redirectUri,
    state,
    codeChallenge,
  });

  const cookiePayload = encryptTokenSecret(
    JSON.stringify({
      state,
      codeVerifier,
      adminUserId: auth.session.user!.id,
      redirectUri,
    })
  );

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(DRIVE_OAUTH_STATE_COOKIE, cookiePayload, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  return response;
}
