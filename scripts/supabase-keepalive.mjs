import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Lightweight Supabase keep-alive ping.
 * Performs a minimal read-only query against `entries` via PostgREST so
 * Supabase Free-tier projects do not pause after 7 days of inactivity.
 *
 * Usage:
 *   node scripts/supabase-keepalive.mjs
 *   node scripts/supabase-keepalive.mjs --interval-hours=72
 */

function loadEnvFallback(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export async function pingSupabase({ url, anonKey }) {
  const cleanUrl = String(url || "").replace(/\/+$/, "");
  if (!cleanUrl || !anonKey) {
    throw new Error(
      "Missing SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_ANON_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }

  const endpoint = `${cleanUrl}/rest/v1/entries?select=id&status=eq.published&limit=1`;
  const startedAt = Date.now();
  const response = await fetch(endpoint, {
    method: "GET",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Accept: "application/json",
    },
  });
  const elapsedMs = Date.now() - startedAt;

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `Supabase keep-alive failed (${response.status} ${response.statusText}): ${text.slice(0, 200)}`
    );
  }

  const rows = await response.json().catch(() => []);
  return {
    ok: true,
    status: response.status,
    elapsedMs,
    rowSampleCount: Array.isArray(rows) ? rows.length : 0,
    timestamp: new Date().toISOString(),
  };
}

async function main() {
  loadEnvFallback(path.resolve(process.cwd(), ".env.local"));

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const intervalArg = process.argv.find((arg) =>
    arg.startsWith("--interval-hours=")
  );
  const intervalHours = intervalArg
    ? Number(intervalArg.split("=")[1])
    : Number(process.env.KEEPALIVE_INTERVAL_HOURS || 0);

  const runOnce = async () => {
    const res = await pingSupabase({ url, anonKey });
    console.log(
      `[${res.timestamp}] Supabase keep-alive OK (HTTP ${res.status}, ${res.elapsedMs}ms, sample=${res.rowSampleCount})`
    );
  };

  await runOnce();

  if (Number.isFinite(intervalHours) && intervalHours > 0) {
    const ms = Math.max(60_000, intervalHours * 3600 * 1000);
    console.log(`Loop mode enabled: pinging every ${intervalHours} hour(s).`);
    setInterval(() => {
      runOnce().catch((err) => {
        console.error(
          `[${new Date().toISOString()}] Keep-alive error:`,
          err instanceof Error ? err.message : String(err)
        );
      });
    }, ms);
  }
}

const isCli =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
