import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { decryptTokenSecret } from "@/lib/drive/crypto";
import { revokeGoogleTokenBestEffort } from "@/lib/drive/oauth";

export const dynamic = "force-dynamic";

export async function DELETE() {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const { data: existing } = await auth.db
    .from("drive_connections")
    .select("encrypted_refresh_token, google_email")
    .eq("admin_user_id", auth.session.user!.id)
    .maybeSingle();

  const row = existing as {
    encrypted_refresh_token?: string;
    google_email?: string;
  } | null;

  if (row?.encrypted_refresh_token) {
    try {
      const refreshToken = decryptTokenSecret(row.encrypted_refresh_token);
      await revokeGoogleTokenBestEffort(refreshToken);
    } catch {
      // Ignore decryption/revocation issues on disconnect cleanup
    }
  }

  const { error } = await auth.db
    .from("drive_connections")
    .delete()
    .eq("admin_user_id", auth.session.user!.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await auth.db.from("audit_logs").insert({
    actor_id: auth.session.user!.id,
    actor_email: auth.session.user!.email,
    action: "drive.oauth_disconnected",
    target_type: "drive_connection",
    target_id: auth.session.user!.id,
    details: { google_email: row?.google_email ?? "" },
  });

  return NextResponse.json({ disconnected: true }, { status: 200 });
}
