import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { SOURCE_DOCUMENTS_BUCKET } from "@/lib/ingestion/import-service";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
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
    .select("id, filename, storage_path, processing_status")
    .eq("id", id)
    .maybeSingle();

  if (error || !doc) {
    return NextResponse.json(
      { error: "Source document not found." },
      { status: 404 }
    );
  }

  const record = doc as {
    id: string;
    filename: string;
    storage_path: string;
    processing_status: string;
  };

  if (record.processing_status !== "extracted") {
    return NextResponse.json(
      {
        error:
          "Only extracted documents can have their raw file discarded from Storage.",
      },
      { status: 409 }
    );
  }

  if (!record.storage_path) {
    return NextResponse.json(
      { ok: true, alreadyPurged: true, filename: record.filename },
      { status: 200 }
    );
  }

  const { error: removeErr } = await auth.db.storage
    .from(SOURCE_DOCUMENTS_BUCKET)
    .remove([record.storage_path]);

  if (removeErr) {
    return NextResponse.json(
      { error: removeErr.message },
      { status: 500 }
    );
  }

  const { error: updErr } = await auth.db
    .from("source_documents")
    .update({ storage_path: "" })
    .eq("id", record.id);

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }

  await auth.db.from("audit_logs").insert({
    actor_id: auth.session.user!.id,
    actor_email: auth.session.user!.email,
    action: "source_document.raw_file_purged",
    target_type: "source_document",
    target_id: record.id,
    details: {
      filename: record.filename,
      purged_storage_path: record.storage_path,
    },
  });

  return NextResponse.json(
    { ok: true, alreadyPurged: false, filename: record.filename },
    { status: 200 }
  );
}
