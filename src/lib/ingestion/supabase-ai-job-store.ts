import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIExtractionJob } from "../types";
import type {
  AIJobQueueSourceDoc,
  AIJobQueueStorePort,
} from "./ai-job-service";

/**
 * Shared Supabase-backed AIJobQueueStorePort for single and batch AI extraction routes.
 */
export function createSupabaseAIJobQueueStore(
  db: SupabaseClient
): AIJobQueueStorePort {
  return {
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

    async hasSucceededAIJobForDocument(documentId) {
      const { count } = await db
        .from("ai_extraction_jobs")
        .select("id", { count: "exact", head: true })
        .eq("source_document_id", documentId)
        .eq("status", "succeeded");
      return (count ?? 0) > 0;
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
}
