import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import {
  queueExtractionJob,
  type JobQueueSourceRecord,
  type JobQueueStorePort,
} from "@/lib/ingestion/job-service";
import { triggerExtractorWakeup } from "@/lib/ingestion/wake-worker";
import type { IngestionJob } from "@/lib/types";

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
      { error: "Invalid document UUID.", code: "INVALID_UUID" },
      { status: 400 }
    );
  }

  const db = auth.db;

  const store: JobQueueStorePort = {
    async findSourceDocumentById(documentId) {
      const { data } = await db
        .from("source_documents")
        .select(
          "id, filename, mime_type, checksum, storage_path, processing_status"
        )
        .eq("id", documentId)
        .maybeSingle();
      return (data as JobQueueSourceRecord | null) ?? null;
    },

    async findActiveJobForDocument(documentId) {
      const { data } = await db
        .from("ingestion_jobs")
        .select("*")
        .eq("source_document_id", documentId)
        .in("status", ["queued", "running"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data as IngestionJob | null) ?? null;
    },

    async countJobsForDocument(documentId) {
      const { count } = await db
        .from("ingestion_jobs")
        .select("id", { count: "exact", head: true })
        .eq("source_document_id", documentId);
      return count ?? 0;
    },

    async insertQueuedJob(row) {
      const { data, error } = await db
        .from("ingestion_jobs")
        .insert(row)
        .select("*")
        .single();
      if (error) {
        return {
          job: null,
          errorCode: error.code,
          errorMessage: error.message,
        };
      }
      return { job: (data as IngestionJob) ?? null };
    },

    async markSourceDocumentQueued(documentId) {
      await db
        .from("source_documents")
        .update({ processing_status: "queued" })
        .eq("id", documentId);
    },

    async writeAuditLog(params) {
      await db.from("audit_logs").insert({
        actor_id: params.actorId,
        actor_email: params.actorEmail,
        action: params.action,
        target_type: "ingestion_job",
        target_id: params.targetId,
        details: params.details,
      });
    },
  };

  const result = await queueExtractionJob({
    documentId: id,
    actorId: auth.session.user!.id,
    actorEmail: auth.session.user!.email,
    store,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        code: result.code,
        existingJob: result.existingJob ?? null,
      },
      { status: result.httpStatus }
    );
  }

  await triggerExtractorWakeup();
  return NextResponse.json({ job: result.job }, { status: 201 });
}
