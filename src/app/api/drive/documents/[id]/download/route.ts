import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { SOURCE_DOCUMENTS_BUCKET } from "@/lib/ingestion/import-service";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SIGNED_URL_TTL_SECONDS = 60;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Invalid document UUID." },
      { status: 400 }
    );
  }

  const { data: doc, error } = await auth.db
    .from("source_documents")
    .select("id, filename, storage_path")
    .eq("id", id)
    .maybeSingle();

  if (error || !doc) {
    return NextResponse.json(
      { error: "Source document not found." },
      { status: 404 }
    );
  }

  const record = doc as { id: string; filename: string; storage_path: string };
  if (!record.storage_path) {
    return NextResponse.json(
      {
        error:
          "Original file binary was discarded from Storage after extraction. Open the source file in Google Drive instead.",
      },
      { status: 410 }
    );
  }
  const { data: signed, error: signErr } = await auth.db.storage
    .from(SOURCE_DOCUMENTS_BUCKET)
    .createSignedUrl(record.storage_path, SIGNED_URL_TTL_SECONDS, {
      download: record.filename,
    });

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: signErr?.message ?? "Failed to generate signed download URL." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      signedUrl: signed.signedUrl,
      expiresIn: SIGNED_URL_TTL_SECONDS,
      filename: record.filename,
    },
    { status: 200 }
  );
}
