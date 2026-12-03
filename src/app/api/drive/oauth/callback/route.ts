import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { getDriveOAuthServerConfig } from "@/lib/drive/config";
import { decryptTokenSecret, encryptTokenSecret } from "@/lib/drive/crypto";
import {
  DRIVE_OAUTH_STATE_COOKIE,
  exchangeCodeForGoogleTokens,
} from "@/lib/drive/oauth";

export const dynamic = "force-dynamic";

function redirectWithError(requestUrl: string, msg: string) {
  const res = NextResponse.redirect(
    new URL(`/admin?drive_error=${encodeURIComponent(msg)}`, requestUrl)
  );
  res.cookies.delete(DRIVE_OAUTH_STATE_COOKIE);
  return res;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) {
    return redirectWithError(
      request.url,
      "Sign in as an Administrator before connecting Google Drive."
    );
  }

  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return redirectWithError(
      request.url,
      `Google authorization cancelled or denied (${oauthError}).`
    );
  }

  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const encryptedCookie = request.cookies.get(DRIVE_OAUTH_STATE_COOKIE)?.value;

  if (!code || !state || !encryptedCookie) {
    return redirectWithError(
      request.url,
      "Invalid or expired Google OAuth callback state. Please try connecting again."
    );
  }

  let parsedCookie: {
    state: string;
    codeVerifier: string;
    adminUserId: string;
    redirectUri: string;
  };
  try {
    parsedCookie = JSON.parse(decryptTokenSecret(encryptedCookie));
  } catch {
    return redirectWithError(request.url, "Corrupted OAuth state cookie.");
  }

  if (
    parsedCookie.state !== state ||
    parsedCookie.adminUserId !== auth.session.user!.id
  ) {
    return redirectWithError(
      request.url,
      "OAuth CSRF state mismatch or user session changed."
    );
  }

  try {
    const tokens = await exchangeCodeForGoogleTokens({
      code,
      codeVerifier: parsedCookie.codeVerifier,
      redirectUri: parsedCookie.redirectUri,
    });

    const { data: existing } = await auth.db
      .from("drive_connections")
      .select("encrypted_refresh_token, root_folder_id, root_folder_name")
      .eq("admin_user_id", auth.session.user!.id)
      .maybeSingle();

    const encryptedRefreshToken = tokens.refreshToken
      ? encryptTokenSecret(tokens.refreshToken)
      : (existing as { encrypted_refresh_token?: string } | null)
          ?.encrypted_refresh_token ?? "";

    if (!encryptedRefreshToken) {
      return redirectWithError(
        request.url,
        "Google did not issue a refresh token. Revoke app access in your Google Account and reconnect."
      );
    }

    const cfg = getDriveOAuthServerConfig();
    const existingRow = existing as {
      root_folder_id?: string | null;
      root_folder_name?: string;
    } | null;

    const { error: upsertError } = await auth.db
      .from("drive_connections")
      .upsert(
        {
          admin_user_id: auth.session.user!.id,
          google_email: tokens.googleEmail,
          encrypted_refresh_token: encryptedRefreshToken,
          access_token: encryptTokenSecret(tokens.accessToken),
          token_expires_at: new Date(
            Date.now() + tokens.expiresInSec * 1000
          ).toISOString(),
          root_folder_id:
            existingRow?.root_folder_id || cfg.defaultFolderId || null,
          root_folder_name: existingRow?.root_folder_name || "",
          scopes: tokens.scope,
        },
        { onConflict: "admin_user_id" }
      );

    if (upsertError) {
      return redirectWithError(
        request.url,
        upsertError.message.includes("drive_connections")
          ? "Run supabase/migrations/003_drive_oauth_connections.sql in Supabase SQL Editor first."
          : upsertError.message
      );
    }

    await auth.db.from("audit_logs").insert({
      actor_id: auth.session.user!.id,
      actor_email: auth.session.user!.email,
      action: "drive.oauth_connected",
      target_type: "drive_connection",
      target_id: auth.session.user!.id,
      details: { google_email: tokens.googleEmail },
    });

    const res = NextResponse.redirect(
      new URL("/admin?drive=connected", request.url)
    );
    res.cookies.delete(DRIVE_OAUTH_STATE_COOKIE);
    return res;
  } catch (err) {
    return redirectWithError(
      request.url,
      err instanceof Error ? err.message : "Failed to complete Google Drive connection."
    );
  }
}
