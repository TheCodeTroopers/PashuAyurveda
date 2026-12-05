import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AuditLog,
  EntrySourceRelationship,
  KnowledgeCategory,
  ReviewedStagedPayload,
  SourceDocument,
  StagedAction,
  StagedEntry,
  StagedReviewStatus,
} from "../types";
import {
  ReviewServiceHttpError,
  type EntryPreviewSummary,
  type ReviewMutationRpcOutput,
  type ReviewProposalDetailResponse,
  type ReviewStorePort,
} from "./review-service";

function toRpcError(error: { code?: string; message: string }): ReviewServiceHttpError {
  const code = error.code ?? "";
  const msg = error.message || "Review RPC failed.";
  if (code === "42501" || /Only (clinical reviewers|administrators)/i.test(msg)) {
    return new ReviewServiceHttpError(403, "FORBIDDEN", msg);
  }
  if (code === "P0002" || /not found/i.test(msg)) {
    return new ReviewServiceHttpError(404, "NOT_FOUND", msg);
  }
  if (code === "40001" || /version conflict/i.test(msg)) {
    return new ReviewServiceHttpError(409, "VERSION_CONFLICT", msg);
  }
  if (code === "40900" || /cannot transition|cannot be modified|published|archived/i.test(msg)) {
    return new ReviewServiceHttpError(409, "CONFLICT", msg);
  }
  if (code === "22023" || /requires|Invalid|Unsupported/i.test(msg)) {
    return new ReviewServiceHttpError(400, "VALIDATION_ERROR", msg);
  }
  return new ReviewServiceHttpError(500, code || "RPC_ERROR", msg);
}

/**
 * Supabase SSR store implementation for review endpoints.
 * Must be initialized with the user-scoped SSR client (`auth.uid()` preserved),
 * NEVER with service-role credentials.
 */
export function createSupabaseReviewStore(
  db: SupabaseClient
): ReviewStorePort {
  return {
    async listProposals(filters: {
      status: StagedReviewStatus | "all";
      knowledgeCategory: KnowledgeCategory | "all";
      sourceDocumentId: string | null;
      proposedAction: StagedAction | "all";
      limit: number;
      offset: number;
    }) {
      let query = db
        .from("staged_entries")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true });

      if (filters.status !== "all") {
        query = query.eq("review_status", filters.status);
      }
      if (filters.knowledgeCategory !== "all") {
        query = query.eq("knowledge_category", filters.knowledgeCategory);
      }
      if (filters.sourceDocumentId) {
        query = query.eq("source_document_id", filters.sourceDocumentId);
      }
      if (filters.proposedAction !== "all") {
        query = query.eq("proposed_action", filters.proposedAction);
      }

      query = query.range(filters.offset, filters.offset + filters.limit - 1);

      const { data, count, error } = await query;
      if (error) {
        throw new Error(error.message);
      }
      return {
        rows: (data ?? []) as StagedEntry[],
        total: count ?? 0,
      };
    },

    async listSourceDocumentsByIds(ids: string[]) {
      if (ids.length === 0) return [];
      const { data, error } = await db
        .from("source_documents")
        .select("id, filename, mime_type, page_count, processing_status")
        .in("id", ids);
      if (error) throw new Error(error.message);
      return (data ?? []) as Array<
        Pick<
          SourceDocument,
          "id" | "filename" | "mime_type" | "page_count" | "processing_status"
        >
      >;
    },

    async listAllSourceDocuments() {
      const { data, error } = await db
        .from("source_documents")
        .select("id, filename, mime_type, page_count, processing_status")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as Array<
        Pick<
          SourceDocument,
          "id" | "filename" | "mime_type" | "page_count" | "processing_status"
        >
      >;
    },

    async findProposalById(id: string) {
      const { data, error } = await db
        .from("staged_entries")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as StagedEntry | null) ?? null;
    },

    async findSegmentById(id: string) {
      const { data, error } = await db
        .from("document_segments")
        .select(
          "id, source_document_id, segment_order, detected_heading, extracted_text, structured_extraction, start_page, end_page, detected_concept"
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as ReviewProposalDetailResponse["segment"] | null) ?? null;
    },

    async findEntryPreviewById(id: string) {
      const { data, error } = await db
        .from("entries")
        .select(
          "id, slug, title, category, sanskrit_name, summary, dosha_tags, species_tags, sections, status, updated_at"
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as EntryPreviewSummary | null) ?? null;
    },

    async findRejectedByFingerprint(params: {
      sourceDocumentId: string;
      proposalFingerprint: string;
      excludeProposalId: string;
    }) {
      const { data, error } = await db
        .from("staged_entries")
        .select(
          "id, proposed_title, reviewer_notes, reviewed_by, reviewed_at, created_at"
        )
        .eq("source_document_id", params.sourceDocumentId)
        .eq("proposal_fingerprint", params.proposalFingerprint)
        .eq("review_status", "rejected")
        .neq("id", params.excludeProposalId)
        .order("reviewed_at", { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return (data ?? []) as ReviewProposalDetailResponse["previousRejectedMatches"];
    },

    async getProposalReviewHistory(proposalId: string) {
      const { data, error } = await db.rpc("get_staged_proposal_review_history", {
        p_proposal_id: proposalId,
      });
      if (error) throw new Error(error.message);
      return (data ?? []) as AuditLog[];
    },

    async rpcReviewUpdateProposal(params: {
      proposalId: string;
      operation: "save_edits" | "request_revision" | "reject";
      reviewedPayload: ReviewedStagedPayload | null;
      reviewerNotes: string | null;
      expectedVersion: number | null;
    }) {
      const { data, error } = await db.rpc("review_update_staged_proposal", {
        p_proposal_id: params.proposalId,
        p_operation: params.operation,
        p_reviewed_payload: params.reviewedPayload,
        p_reviewer_notes: params.reviewerNotes,
        p_expected_version: params.expectedVersion,
      });
      if (error) throw toRpcError(error);
      return data as ReviewMutationRpcOutput;
    },

    async rpcApproveAndConvertProposal(params: {
      proposalId: string;
      mode: "create" | "merge";
      targetEntryId: string | null;
      reviewedPayload: ReviewedStagedPayload;
      reviewerNotes: string;
      relationshipType: EntrySourceRelationship;
      confirmPublishedTarget: boolean;
      expectedVersion: number | null;
    }) {
      const { data, error } = await db.rpc(
        "approve_and_convert_staged_proposal",
        {
          p_proposal_id: params.proposalId,
          p_mode: params.mode,
          p_target_entry_id: params.targetEntryId,
          p_reviewed_payload: params.reviewedPayload,
          p_reviewer_notes: params.reviewerNotes,
          p_relationship_type: params.relationshipType,
          p_confirm_published_target: params.confirmPublishedTarget,
          p_expected_version: params.expectedVersion,
        }
      );
      if (error) throw toRpcError(error);
      return data as ReviewMutationRpcOutput;
    },
  };
}
