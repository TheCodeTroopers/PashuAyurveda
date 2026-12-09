import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AIExtractionJob, SourceDocument, StagedEntry } from "@/lib/types";
import type { ProposalsApiResponse } from "@/components/ExtractionResultsViewerClient";

export interface ExtractionViewerInitialData {
  selectedDocId: string | null;
  recentJobs: AIExtractionJob[];
  initialPayload: ProposalsApiResponse | null;
  initialProposalCount?: number;
  initialLoadError: string | null;
}

export async function loadRecentAIJobs(configured: boolean): Promise<{
  recentJobs: AIExtractionJob[];
  error: string | null;
}> {
  if (!configured) {
    return { recentJobs: [], error: null };
  }

  const db =
    createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());
  if (!db) {
    return { recentJobs: [], error: null };
  }

  const { data, error } = await db
    .from("ai_extraction_jobs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(40);

  if (error) {
    return { recentJobs: [], error: error.message };
  }

  return { recentJobs: (data ?? []) as AIExtractionJob[], error: null };
}

export async function loadExtractionViewerInitialData(
  configured: boolean,
  sourceDocuments: SourceDocument[],
  requestedDocId?: string,
  options?: {
    deferPayload?: boolean;
    preloadedRecentJobs?: { recentJobs: AIExtractionJob[]; error: string | null };
  }
): Promise<ExtractionViewerInitialData> {
  const selectedDocId = requestedDocId ?? sourceDocuments[0]?.id ?? null;
  const deferPayload = options?.deferPayload ?? false;
  let recentJobs: AIExtractionJob[] = options?.preloadedRecentJobs?.recentJobs ?? [];
  let initialPayload: ProposalsApiResponse | null = null;
  let initialProposalCount: number | undefined;
  let initialLoadError: string | null = options?.preloadedRecentJobs?.error ?? null;

  if (!configured) {
    return {
      selectedDocId,
      recentJobs,
      initialPayload,
      initialProposalCount,
      initialLoadError,
    };
  }

  const db =
    createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());
  if (!db) {
    return {
      selectedDocId,
      recentJobs,
      initialPayload,
      initialProposalCount,
      initialLoadError,
    };
  }

  const selectedDoc = sourceDocuments.find((d) => d.id === selectedDocId);

  if (deferPayload) {
    const [jobsResult, countResult] = await Promise.all([
      options?.preloadedRecentJobs
        ? Promise.resolve(options.preloadedRecentJobs)
        : loadRecentAIJobs(configured),
      selectedDoc
        ? db
            .from("staged_entries")
            .select("id", { count: "exact", head: true })
            .eq("source_document_id", selectedDoc.id)
        : Promise.resolve({ count: 0, error: null }),
    ]);

    recentJobs = jobsResult.recentJobs;
    if (jobsResult.error) {
      initialLoadError = jobsResult.error;
    }
    if (!countResult.error && typeof countResult.count === "number") {
      initialProposalCount = countResult.count;
    }

    return {
      selectedDocId,
      recentJobs,
      initialPayload: null,
      initialProposalCount,
      initialLoadError,
    };
  }

  if (!options?.preloadedRecentJobs) {
    const jobsResult = await loadRecentAIJobs(configured);
    recentJobs = jobsResult.recentJobs;
    if (jobsResult.error) {
      initialLoadError = jobsResult.error;
    }
  }

  if (!selectedDoc) {
    return {
      selectedDocId,
      recentJobs,
      initialPayload,
      initialProposalCount,
      initialLoadError,
    };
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
