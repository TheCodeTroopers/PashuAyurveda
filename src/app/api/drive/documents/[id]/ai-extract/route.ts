import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import {
  queueAIExtractionJob,
  type AIJobQueueSourceDoc,
  type AIJobQueueStorePort,
} from "@/lib/ingestion/ai-job-service";
import { triggerExtractorWakeup } from "@/lib/ingestion/wake-worker";
import type { AIExtractionJob } from "@/lib/types";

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

  const store: AIJobQueueStorePort = {
    async findSourceDocumentById(documentId) {
      const { data } = await db
        .from("source_documents")
        .select("id, filename, checksum, processing_status")
        .eq("id", documentId)
        .maybeSingle();
      return (data as AIJobQueueSourceDoc | null) ?? null;
    },

    async findLatestSucceededIngestionJobId(documentId) {
      const { data } = await db
        .from("ingestion_jobs")
        .select("id")
        .eq("source_document_id", documentId)
        .eq("status", "succeeded")
        .order("completed_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data as { id: string } | null)?.id ?? null;
    },

    async countDocumentSegments(documentId) {
      const { count } = await db
        .from("document_segments")
        .select("id", { count: "exact", head: true })
        .eq("source_document_id", documentId);
      return count ?? 0;
    },

    async findActiveAIJobForDocument(documentId) {
      const { data } = await db
        .from("ai_extraction_jobs")
        .select("*")
        .eq("source_document_id", documentId)
        .in("status", ["queued", "running"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data as AIExtractionJob | null) ?? null;
    },

    async countAIJobsForDocument(documentId) {
      const { count } = await db
        .from("ai_extraction_jobs")
        .select("id", { count: "exact", head: true })
        .eq("source_document_id", documentId);
      return count ?? 0;
    },

    async insertQueuedAIJob(row) {
      const { data, error } = await db
        .from("ai_extraction_jobs")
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
      return { job: (data as AIExtractionJob) ?? null };
    },

    async writeAuditLog(params) {
      await db.from("audit_logs").insert({
        actor_id: params.actorId,
        actor_email: params.actorEmail,
        action: params.action,
        target_type: "ai_extraction_job",
        target_id: params.targetId,
        details: params.details,
      });
    },
  };

  const result = await queueAIExtractionJob({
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
