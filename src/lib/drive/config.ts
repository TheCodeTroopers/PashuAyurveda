export interface DriveOAuthServerConfig {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  redirectUriOverride: string;
  defaultFolderId: string;
  maxFileSizeMb: number;
  maxFileSizeBytes: number;
}

const DEFAULT_MAX_FILE_SIZE_MB = 25;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "Google Drive server configuration cannot be accessed in browser code."
    );
  }
}

export function getDriveOAuthServerConfig(): DriveOAuthServerConfig {
  assertServerOnly();

  const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "").trim();
  const redirectUriOverride = (
    process.env.GOOGLE_OAUTH_REDIRECT_URI ?? ""
  ).trim();
  const defaultFolderId = (process.env.GOOGLE_DRIVE_FOLDER_ID ?? "").trim();

  const parsedMaxMb = Number(process.env.INGEST_MAX_FILE_SIZE_MB ?? "");
  const maxFileSizeMb =
    Number.isFinite(parsedMaxMb) && parsedMaxMb > 0 && parsedMaxMb <= 200
      ? parsedMaxMb
      : DEFAULT_MAX_FILE_SIZE_MB;

  const isPlaceholder =
    !clientId ||
    !clientSecret ||
    clientId.includes("your-google-oauth-client-id") ||
    clientSecret.includes("your-google-oauth-client-secret");

  return {
    configured: !isPlaceholder,
    clientId,
    clientSecret,
    redirectUriOverride,
    defaultFolderId: defaultFolderId.includes("your-drive-folder-id")
      ? ""
      : defaultFolderId,
    maxFileSizeMb,
    maxFileSizeBytes: Math.floor(maxFileSizeMb * 1024 * 1024),
  };
}

export function resolveOAuthRedirectUri(requestUrl?: string): string {
  const cfg = getDriveOAuthServerConfig();
  if (cfg.redirectUriOverride) return cfg.redirectUriOverride;
  if (!requestUrl) {
    return "http://localhost:3000/api/drive/oauth/callback";
  }
  const url = new URL(requestUrl);
  return `${url.origin}/api/drive/oauth/callback`;
}
