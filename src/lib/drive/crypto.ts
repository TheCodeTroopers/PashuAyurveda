import crypto from "node:crypto";

const PREFIX = "v1";

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("Drive token encryption cannot run in browser code.");
  }
}

function getDerivedAesKey(overrideSecret?: string): Buffer {
  assertServerOnly();
  const explicitKey = (
    overrideSecret ??
    process.env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY ??
    ""
  ).trim();

  if (explicitKey) {
    return crypto.scryptSync(explicitKey, "pashu-ayurveda-drive-v1", 32);
  }

  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "").trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  const combined = `${clientSecret}:${serviceKey}`.replace(/^:+|:+$/g, "");

  if (!combined) {
    throw new Error(
      "Missing encryption key material: set GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY or GOOGLE_OAUTH_CLIENT_SECRET."
    );
  }

  return crypto.scryptSync(combined, "pashu-ayurveda-drive-v1", 32);
}

export function encryptTokenSecret(
  plaintext: string,
  overrideSecret?: string
): string {
  const key = getDerivedAesKey(overrideSecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(":");
}

export function decryptTokenSecret(
  encoded: string,
  overrideSecret?: string
): string {
  const parts = encoded.split(":");
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error("Invalid encrypted token payload.");
  }
  const key = getDerivedAesKey(overrideSecret);
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const ciphertext = Buffer.from(parts[3], "base64url");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString("utf8");
}
