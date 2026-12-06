import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { triggerExtractorKeepAliveIfNeeded } from "@/lib/ingestion/wake-worker";
import type {
  AIExtractionJob,
  IngestionJob,
  SourceDocument,
  SourceDocumentWithJob,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const { data: docs, error } = await auth.db
    .from("source_documents")
    .select(
      "id, filename, drive_file_id, drive_web_view_link, mime_type, file_size, checksum, storage_path, page_count, processing_status, uploaded_by, created_at, updated_at"
    )
    .order("created_at", { ascending: false })
    .limit(250);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const documents = (docs ?? []) as SourceDocument[];
  if (documents.length === 0) {
    return NextResponse.json({ documents: [] }, { status: 200 });
  }

  const docIds = documents.map((d) => d.id);

  const [{ data: jobsData }, { data: segRows }, { data: aiJobsData }] =
    await Promise.all([
      auth.db
        .from("ingestion_jobs")
        .select("*")
        .in("source_document_id", docIds)
        .order("created_at", { ascending: false }),
      auth.db
        .from("document_segments")
        .select("source_document_id")
        .in("source_document_id", docIds),
      auth.db
        .from("ai_extraction_jobs")
        .select("*")
        .in("source_document_id", docIds)
        .order("created_at", { ascending: false }),
    ]);

  const latestJobByDoc = new Map<string, IngestionJob>();
  for (const row of (jobsData ?? []) as IngestionJob[]) {
    if (!latestJobByDoc.has(row.source_document_id)) {
      latestJobByDoc.set(row.source_document_id, row);
    }
  }

  const latestAIJobByDoc = new Map<string, AIExtractionJob>();
  for (const row of (aiJobsData ?? []) as AIExtractionJob[]) {
    if (!latestAIJobByDoc.has(row.source_document_id)) {
      latestAIJobByDoc.set(row.source_document_id, row);
    }
  }

  const segmentCounts = new Map<string, number>();
  for (const row of (segRows ?? []) as Array<{ source_document_id: string }>) {
    segmentCounts.set(
      row.source_document_id,
      (segmentCounts.get(row.source_document_id) ?? 0) + 1
    );
  }

  const enriched: SourceDocumentWithJob[] = documents.map((doc) => ({
    ...doc,
    latest_job: latestJobByDoc.get(doc.id) ?? null,
    latest_ai_job: latestAIJobByDoc.get(doc.id) ?? null,
    segment_count: segmentCounts.get(doc.id) ?? 0,
  }));

  const hasActiveJobs = enriched.some(
    (doc) =>
      doc.processing_status === "queued" ||
      doc.processing_status === "processing" ||
      doc.latest_job?.status === "queued" ||
      doc.latest_job?.status === "running" ||
      doc.latest_ai_job?.status === "queued" ||
      doc.latest_ai_job?.status === "running"
  );

  await triggerExtractorKeepAliveIfNeeded(hasActiveJobs);

  return NextResponse.json({ documents: enriched }, { status: 200 });
}
