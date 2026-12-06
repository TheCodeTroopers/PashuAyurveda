import type { SupabaseClient } from "@supabase/supabase-js";
import type { IngestionJob } from "../types";
import type { JobQueueSourceRecord, JobQueueStorePort } from "./job-service";

/**
 * Shared Supabase-backed JobQueueStorePort used by single and batch process endpoints.
 */
export function createSupabaseJobQueueStore(
  db: SupabaseClient
): JobQueueStorePort {
  return {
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
}
