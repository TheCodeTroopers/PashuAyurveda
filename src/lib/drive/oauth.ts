import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDriveOAuthServerConfig } from "./config";
import { decryptTokenSecret, encryptTokenSecret } from "./crypto";
import { DriveClientError, GoogleDriveClient } from "./client";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";

export const DRIVE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
];

export const DRIVE_OAUTH_STATE_COOKIE = "pashu_drive_oauth_state";

export interface DriveConnectionRow {
  id: string;
  admin_user_id: string;
  google_email: string;
  encrypted_refresh_token: string;
  access_token: string;
  token_expires_at: string | null;
  root_folder_id: string | null;
  root_folder_name: string;
  scopes: string;
  created_at: string;
  updated_at: string;
}

export function createPkcePair(): {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const state = crypto.randomBytes(24).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return { state, codeVerifier, codeChallenge };
}

export function buildGoogleDriveAuthUrl(params: {
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const cfg = getDriveOAuthServerConfig();
  if (!cfg.configured) {
    throw new DriveClientError(
      "Google OAuth client credentials are not configured.",
      503,
      "OAUTH_NOT_CONFIGURED"
    );
  }

  const query = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: params.redirectUri,
    response_type: "code",
    scope: DRIVE_OAUTH_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
  });

  return `${GOOGLE_AUTH_URL}?${query.toString()}`;
}

export async function exchangeCodeForGoogleTokens(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresInSec: number;
  scope: string;
  googleEmail: string;
}> {
  const cfg = getDriveOAuthServerConfig();
  const fetchImpl = params.fetchImpl ?? fetch;

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code: params.code,
      code_verifier: params.codeVerifier,
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
    cache: "no-store",
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new DriveClientError(
      data.error_description ||
        data.error ||
        `Google OAuth token exchange failed (${res.status}).`,
      502,
      "OAUTH_EXCHANGE_FAILED"
    );
  }

  let googleEmail = "";
  const userRes = await fetchImpl(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${data.access_token}` },
    cache: "no-store",
  }).catch(() => null);
  if (userRes && userRes.ok) {
    const u = (await userRes.json().catch(() => ({}))) as { email?: string };
    googleEmail = u.email ?? "";
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? "",
    expiresInSec: data.expires_in ?? 3600,
    scope: data.scope ?? DRIVE_OAUTH_SCOPES.join(" "),
    googleEmail,
  };
}

export async function refreshGoogleAccessToken(params: {
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string; expiresInSec: number }> {
  const cfg = getDriveOAuthServerConfig();
  const fetchImpl = params.fetchImpl ?? fetch;

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: params.refreshToken,
      grant_type: "refresh_token",
    }).toString(),
    cache: "no-store",
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    const isRevoked = data.error === "invalid_grant";
    throw new DriveClientError(
      isRevoked
        ? "Google Drive authorization was revoked or expired. Please reconnect Google Drive."
        : data.error_description ||
            `Google OAuth token refresh failed (${res.status}).`,
      isRevoked ? 401 : 502,
      isRevoked ? "DRIVE_UNAUTHORIZED" : "OAUTH_REFRESH_FAILED"
    );
  }

  return {
    accessToken: data.access_token,
    expiresInSec: data.expires_in ?? 3600,
  };
}

export async function revokeGoogleTokenBestEffort(
  token: string,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  if (!token) return;
  await fetchImpl(
    `${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(token)}`,
    { method: "POST" }
  ).catch(() => undefined);
}

export async function getAdminDriveClientFromDb(params: {
  db: SupabaseClient;
  adminUserId: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  client: GoogleDriveClient;
  connection: DriveConnectionRow;
}> {
  const { db, adminUserId, fetchImpl } = params;
  const cfg = getDriveOAuthServerConfig();

  const { data, error } = await db
    .from("drive_connections")
    .select("*")
    .eq("admin_user_id", adminUserId)
    .maybeSingle();

  if (error) {
    if (error.message.includes("drive_connections")) {
      throw new DriveClientError(
        "Database table drive_connections is missing. Run supabase/migrations/003_drive_oauth_connections.sql in Supabase SQL Editor.",
        503,
        "MIGRATION_REQUIRED"
      );
    }
    throw new DriveClientError(error.message, 500, "DB_ERROR");
  }

  if (!data) {
    throw new DriveClientError(
      "Google Drive is not connected yet. Click 'Connect Google Drive' in the Admin panel.",
      401,
      "DRIVE_NOT_CONNECTED"
    );
  }

  const row = data as DriveConnectionRow;
  const expiresMs = row.token_expires_at
    ? new Date(row.token_expires_at).getTime()
    : 0;

  let accessToken = row.access_token;
  if (!accessToken || expiresMs <= Date.now() + 60_000) {
    const refreshToken = decryptTokenSecret(row.encrypted_refresh_token);
    const refreshed = await refreshGoogleAccessToken({
      refreshToken,
      fetchImpl,
    });
    accessToken = refreshed.accessToken;
    const nextExpiry = new Date(
      Date.now() + refreshed.expiresInSec * 1000
    ).toISOString();

    await db
      .from("drive_connections")
      .update({
        access_token: encryptTokenSecret(accessToken),
        token_expires_at: nextExpiry,
      })
      .eq("id", row.id);
  } else {
    // Decrypt stored short-lived access token
    accessToken = accessToken.startsWith("v1:")
      ? decryptTokenSecret(accessToken)
      : accessToken;
  }

  const rootFolderId = row.root_folder_id || cfg.defaultFolderId || "";
  const client = new GoogleDriveClient({
    accessToken,
    rootFolderId,
    maxFileSizeBytes: cfg.maxFileSizeBytes,
    maxFileSizeMb: cfg.maxFileSizeMb,
    fetchImpl,
  });

  return { client, connection: row };
}
