import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

  const { data: doc, error: docError } = await auth.db
    .from("source_documents")
    .select(
      "id, filename, mime_type, file_size, page_count, processing_status, created_at, updated_at"
    )
    .eq("id", id)
    .maybeSingle();

  if (docError || !doc) {
    return NextResponse.json(
      { error: "Source document not found." },
      { status: 404 }
    );
  }

  const [{ data: latestJob }, { data: segments, error: segError }] =
    await Promise.all([
      auth.db
        .from("ingestion_jobs")
        .select("*")
        .eq("source_document_id", id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      auth.db
        .from("document_segments")
        .select(
          "id, source_document_id, segment_order, detected_heading, extracted_text, structured_extraction, start_page, end_page, detected_concept, metadata, created_at"
        )
        .eq("source_document_id", id)
        .order("segment_order", { ascending: true })
        .limit(500),
    ]);

  if (segError) {
    return NextResponse.json({ error: segError.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      document: doc,
      latestJob: latestJob ?? null,
      segments: segments ?? [],
    },
    { status: 200 }
  );
}
