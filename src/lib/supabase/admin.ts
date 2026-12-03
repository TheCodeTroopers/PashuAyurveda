import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig, isSupabaseConfigured } from "./config";

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("Supabase service-role client cannot be created in browser code.");
  }
}

export function isServiceRoleConfigured(): boolean {
  assertServerOnly();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  return (
    isSupabaseConfigured() &&
    Boolean(key) &&
    !key.includes("your-supabase-service-role-key")
  );
}

export function createServiceRoleSupabaseClient(): SupabaseClient | null {
  assertServerOnly();
  if (!isServiceRoleConfigured()) return null;

  const { url } = getSupabaseConfig();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
