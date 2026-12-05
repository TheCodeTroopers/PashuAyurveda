import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AIExtractionJob, SourceDocument, StagedEntry } from "@/lib/types";
import type { ProposalsApiResponse } from "@/components/ExtractionResultsViewerClient";

export interface ExtractionViewerInitialData {
  selectedDocId: string | null;
  recentJobs: AIExtractionJob[];
  initialPayload: ProposalsApiResponse | null;
  initialLoadError: string | null;
}

export async function loadExtractionViewerInitialData(
  configured: boolean,
  sourceDocuments: SourceDocument[],
  requestedDocId?: string
): Promise<ExtractionViewerInitialData> {
  const selectedDocId = requestedDocId ?? sourceDocuments[0]?.id ?? null;
  let recentJobs: AIExtractionJob[] = [];
  let initialPayload: ProposalsApiResponse | null = null;
  let initialLoadError: string | null = null;

  if (!configured) {
    return { selectedDocId, recentJobs, initialPayload, initialLoadError };
  }

  const db =
    createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());
  if (!db) {
    return { selectedDocId, recentJobs, initialPayload, initialLoadError };
  }

  const { data, error } = await db
    .from("ai_extraction_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(40);

  if (error) {
    initialLoadError = error.message;
  } else {
    recentJobs = (data ?? []) as AIExtractionJob[];
  }

  const selectedDoc = sourceDocuments.find((d) => d.id === selectedDocId);
  if (!selectedDoc) {
    return { selectedDocId, recentJobs, initialPayload, initialLoadError };
  }

  const [{ data: docJobs }, { data: proposals, error: propErr }] =
    await Promise.all([
      db
        .from("ai_extraction_jobs")
        .select("*")
        .eq("source_document_id", selectedDoc.id)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("staged_entries")
        .select("*")
        .eq("source_document_id", selectedDoc.id)
        .order("created_at", { ascending: true })
        .limit(500),
    ]);

  if (propErr) {
    initialLoadError = propErr.message;
    return { selectedDocId, recentJobs, initialPayload, initialLoadError };
  }

  const proposalRows = (proposals ?? []) as StagedEntry[];
  const matchedIds = Array.from(
    new Set(
      proposalRows
        .map((p) => p.matched_entry_id)
        .filter((val): val is string => Boolean(val))
    )
  );

  let matchedEntries: ProposalsApiResponse["matchedEntries"] = {};
  if (matchedIds.length > 0) {
    const { data: entryRows } = await db
      .from("entries")
      .select("id, title, slug, category, status")
      .in("id", matchedIds);
    matchedEntries = Object.fromEntries(
      (
        (entryRows ?? []) as Array<{
          id: string;
          title: string;
          slug: string;
          category: string;
          status: string;
        }>
      ).map((e) => [e.id, e])
    );
  }

  initialPayload = {
    document: {
      id: selectedDoc.id,
      filename: selectedDoc.filename,
      processing_status: selectedDoc.processing_status,
      page_count: selectedDoc.page_count,
    },
    latestAIJob: ((docJobs ?? []) as AIExtractionJob[])[0] ?? null,
    jobs: (docJobs ?? []) as AIExtractionJob[],
    proposals: proposalRows,
    matchedEntries,
  };

  return { selectedDocId, recentJobs, initialPayload, initialLoadError };
}
