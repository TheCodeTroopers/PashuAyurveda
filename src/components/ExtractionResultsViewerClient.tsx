"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Sparkles,
  RefreshCw,
  FileText,
  Quote,
  AlertTriangle,
  Layers,
  GitMerge,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Eye,
} from "lucide-react";
import type {
  AIExtractionJob,
  KnowledgeCategory,
  SourceDocument,
  StagedEntry,
} from "@/lib/types";

interface MatchedEntrySummary {
  id: string;
  title: string;
  slug: string;
  category: string;
  status: string;
}

export interface ProposalsApiResponse {
  document: Pick<
    SourceDocument,
    "id" | "filename" | "processing_status" | "page_count"
  >;
  latestAIJob: AIExtractionJob | null;
  jobs: AIExtractionJob[];
  proposals: StagedEntry[];
  matchedEntries: Record<string, MatchedEntrySummary>;
}

interface ExtractionResultsViewerClientProps {
  configured: boolean;
  documents: SourceDocument[];
  initialJobs: AIExtractionJob[];
  initialSelectedDocId: string | null;
  initialPayload: ProposalsApiResponse | null;
  initialLoadError: string | null;
  embedded?: boolean;
}

const KNOWLEDGE_CATEGORY_ORDER: KnowledgeCategory[] = [
  "disease",
  "symptom",
  "medicinal_plant",
  "formulation",
  "formulation_ingredient",
  "preparation_method",
  "treatment_procedure",
  "concept_relationship",
];

const KNOWLEDGE_CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  disease: "Diseases",
  symptom: "Symptoms",
  medicinal_plant: "Medicinal Plants",
  formulation: "Formulations",
  formulation_ingredient: "Formulation Ingredients",
  preparation_method: "Preparation Methods",
  treatment_procedure: "Treatments & Procedures",
  concept_relationship: "Concept Relationships",
};

function jobStatusBadgeClass(status: AIExtractionJob["status"]): string {
  switch (status) {
    case "succeeded":
      return "border-[#6E7A4C]/45 bg-[#EFF2E6] text-[#44502A]";
    case "failed":
    case "cancelled":
      return "border-[#A2503C]/45 bg-[#FBEFE8] text-[#843826]";
    case "running":
    case "queued":
      return "border-[#BE7A2B]/45 bg-[#FBF2E4] text-[#8C5416]";
    default:
      return "border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]";
  }
}

export function ExtractionResultsViewerClient({
  configured,
  documents,
  initialJobs,
  initialSelectedDocId,
  initialPayload,
  initialLoadError,
  embedded = false,
}: ExtractionResultsViewerClientProps) {
  const needsInitialLoad = Boolean(
    configured && initialSelectedDocId && !initialPayload && !initialLoadError
  );
  const [selectedDocId, setSelectedDocId] = useState<string>(
    initialSelectedDocId ?? ""
  );
  const [loading, setLoading] = useState(needsInitialLoad);
  const [error, setError] = useState<string | null>(initialLoadError);
  const [payload, setPayload] = useState<ProposalsApiResponse | null>(
    initialPayload
  );
  const [jobsList, setJobsList] = useState<AIExtractionJob[]>(initialJobs);

  const docLookup = useMemo(
    () => new Map(documents.map((d) => [d.id, d])),
    [documents]
  );

  const mergeJobsIntoList = useCallback((incoming: AIExtractionJob[]) => {
    setJobsList((prev) => {
      const byId = new Map(prev.map((j) => [j.id, j]));
      for (const j of incoming) {
        byId.set(j.id, j);
      }
      return Array.from(byId.values()).sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      );
    });
  }, []);

  const loadDocumentProposals = useCallback(
    async (docId: string) => {
      setSelectedDocId(docId);
      if (!configured || !docId) {
        setPayload(null);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/drive/documents/${docId}/proposals`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Failed to load AI extraction results.");
          setPayload(null);
          return;
        }
        const parsed = data as ProposalsApiResponse;
        setPayload(parsed);

        if (Array.isArray(parsed.jobs) && parsed.jobs.length > 0) {
          mergeJobsIntoList(parsed.jobs);
        }
      } catch {
        setError("Network error while fetching staged extraction proposals.");
        setPayload(null);
      } finally {
        setLoading(false);
      }
    },
    [configured, mergeJobsIntoList]
  );

  useEffect(() => {
    if (!needsInitialLoad || !initialSelectedDocId) return;
    let active = true;
    void fetch(`/api/drive/documents/${initialSelectedDocId}/proposals`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const data = await res.json();
        return { ok: res.ok, data };
      })
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setError(data?.error ?? "Failed to load AI extraction results.");
          setPayload(null);
          return;
        }
        const parsed = data as ProposalsApiResponse;
        setError(null);
        setPayload(parsed);
        if (Array.isArray(parsed.jobs) && parsed.jobs.length > 0) {
          mergeJobsIntoList(parsed.jobs);
        }
      })
      .catch(() => {
        if (!active) return;
        setError("Network error while fetching staged extraction proposals.");
        setPayload(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialSelectedDocId, mergeJobsIntoList, needsInitialLoad]);

  const groupedProposals = useMemo(() => {
    const proposals = payload?.proposals ?? [];
    const groups = new Map<string, StagedEntry[]>();

    for (const cat of KNOWLEDGE_CATEGORY_ORDER) {
      groups.set(cat, []);
    }

    for (const p of proposals) {
      const cat =
        p.knowledge_category ??
        p.extracted_payload?.knowledge_category ??
        "uncategorized";
      const existing = groups.get(cat) ?? [];
      existing.push(p);
      groups.set(cat, existing);
    }

    return Array.from(groups.entries()).filter(([, list]) => list.length > 0);
  }, [payload]);

  return (
    <div className="space-y-7">
      {!embedded && (
        <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
                <Sparkles className="w-4 h-4" />
                <span>AI Extraction Results</span>
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold">
                AI Knowledge Extraction Results
              </h2>
            </div>

            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Admin Workspace</span>
            </Link>
          </div>

          <p className="text-xs sm:text-sm text-[var(--ink-soft)] max-w-3xl">
            Inspect persisted AI extraction jobs and staged knowledge proposals
            grouped by category before reviewing and publishing.
          </p>
        </div>
      )}

      {/* Extraction Jobs Table */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-[var(--ochre)]" />
            <h3 className="font-serif text-xl font-semibold">
              Recent AI Extraction Jobs ({jobsList.length})
            </h3>
          </div>
          {configured && selectedDocId && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadDocumentProposals(selectedDocId)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)] disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {jobsList.length === 0 ? (
          <p className="text-xs text-[var(--ink-soft)] italic">
            No AI extraction jobs have been queued yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--line-strong)] bg-[var(--paper)] uppercase text-[var(--ink-soft)]">
                  <th className="py-2.5 pl-3 pr-4">Document</th>
                  <th className="py-2.5 pr-4">Status &amp; Stage</th>
                  <th className="py-2.5 pr-4">Provider / Model</th>
                  <th className="py-2.5 pr-4">Proposals</th>
                  <th className="py-2.5 pr-4">Created</th>
                  <th className="py-2.5 pr-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {jobsList.map((job) => {
                  const doc = docLookup.get(job.source_document_id);
                  const errMsg =
                    typeof job.error_details?.message === "string"
                      ? job.error_details.message
                      : null;
                  const isSelected = job.source_document_id === selectedDocId;

                  return (
                    <tr
                      key={job.id}
                      className={
                        isSelected
                          ? "bg-[var(--paper)]/75"
                          : "hover:bg-[var(--paper)]/45"
                      }
                    >
                      <td className="py-3 pl-3 pr-4">
                        <div className="font-medium text-[var(--ink)]">
                          {doc?.filename ?? job.source_document_id}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--ink-soft)]">
                          job: {job.id}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${jobStatusBadgeClass(
                              job.status
                            )}`}
                          >
                            {job.status === "succeeded" ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : job.status === "failed" ? (
                              <XCircle className="w-3 h-3" />
                            ) : null}
                            <span>{job.status}</span>
                          </span>
                          <span className="text-[11px] text-[var(--ink-soft)]">
                            {job.current_stage} ({job.progress}%)
                          </span>
                        </div>
                        {job.total_batches > 0 && (
                          <div className="text-[10px] text-[var(--ink-soft)] mt-0.5">
                            Batches: {job.completed_batches}/{job.total_batches}
                            {job.retry_count > 0 &&
                              ` · retries: ${job.retry_count}/${job.max_retries}`}
                          </div>
                        )}
                        {job.status === "failed" && errMsg && (
                          <div className="mt-1 text-[11px] text-[#843826] max-w-xs">
                            {job.failure_stage ? `[${job.failure_stage}] ` : ""}
                            {errMsg}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[var(--ink-soft)]">
                        <div>
                          {job.provider_name || "—"}{" "}
                          {job.model_name ? `(${job.model_name})` : ""}
                        </div>
                        {job.prompt_version && (
                          <div className="font-mono text-[10px]">
                            {job.prompt_version}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-semibold">
                        {job.proposals_created}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-[var(--ink-soft)]">
                        {new Date(job.created_at).toLocaleString()}
                      </td>
                      <td className="py-3 pr-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void loadDocumentProposals(job.source_document_id)
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--paper-subtle)]"
                        >
                          <Eye className="w-3 h-3" />
                          <span>{isSelected ? "Viewing" : "Inspect"}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Selected Document Proposals */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[var(--sage-deep)]" />
            <h3 className="font-serif text-xl font-semibold">
              Staged Knowledge Proposals
            </h3>
          </div>

          {documents.length > 0 && (
            <label className="flex items-center gap-2 text-xs">
              <span className="text-[var(--ink-soft)] font-medium">
                Source Document:
              </span>
              <select
                value={selectedDocId}
                onChange={(e) => void loadDocumentProposals(e.target.value)}
                className="rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium focus:border-[var(--sage)] focus:outline-none max-w-xs"
              >
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename} ({doc.processing_status})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {!configured ? (
          <p className="text-xs text-[var(--ink-soft)] italic">
            Connect Supabase to inspect persisted Stage 5A proposals.
          </p>
        ) : documents.length === 0 ? (
          <p className="text-xs text-[var(--ink-soft)] italic">
            No imported source documents exist yet.
          </p>
        ) : loading ? (
          <div className="flex items-center justify-center py-10 text-xs text-[var(--ink-soft)] gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading persisted staged proposals...</span>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-[#A2503C]/40 bg-[#FBEFE8] px-4 py-3 text-xs text-[#843826] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : !payload || payload.proposals.length === 0 ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-5 text-xs text-[var(--ink-soft)] space-y-1">
            <p className="font-medium text-[var(--ink)]">
              No staged proposals persisted for{" "}
              {payload?.document.filename ?? "this document"}.
            </p>
            <p>
              {payload?.latestAIJob
                ? `Latest AI job status: ${payload.latestAIJob.status} (${payload.latestAIJob.current_stage}).`
                : "No AI extraction job has completed for this document yet."}
            </p>
          </div>
        ) : (
          <>
            {/* Category Breakdown Bar */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-soft)] mr-1">
                Total: {payload.proposals.length}
              </span>
              {groupedProposals.map(([cat, list]) => (
                <span
                  key={cat}
                  className="rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink)]"
                >
                  {KNOWLEDGE_CATEGORY_LABELS[cat as KnowledgeCategory] ?? cat}:{" "}
                  {list.length}
                </span>
              ))}
            </div>

            {/* Grouped Proposal Lists */}
            <div className="space-y-6">
              {groupedProposals.map(([cat, list]) => (
                <div key={cat} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--line-strong)] pb-1.5">
                    <h4 className="font-serif text-base font-semibold text-[var(--ink)]">
                      {KNOWLEDGE_CATEGORY_LABELS[cat as KnowledgeCategory] ??
                        cat}{" "}
                      <span className="font-mono text-xs text-[var(--ink-soft)]">
                        ({cat})
                      </span>
                    </h4>
                    <span className="text-xs text-[var(--ink-soft)]">
                      {list.length} proposal{list.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {list.map((prop) => {
                      const p = prop.extracted_payload;
                      const ev = p?.evidence;
                      const originalTerm =
                        prop.original_term ||
                        p?.original_term ||
                        prop.proposed_title;
                      const matchedEntry = prop.matched_entry_id
                        ? payload.matchedEntries[prop.matched_entry_id]
                        : undefined;
                      const suggestions = Array.isArray(p?.match_suggestions)
                        ? p.match_suggestions
                        : [];
                      const description =
                        p?.description || p?.summary || "";
                      const quote = ev?.supporting_quote ?? "";
                      const segmentId =
                        prop.source_segment_id ?? ev?.source_segment_id ?? "—";
                      const pageText =
                        ev?.page_range_label ??
                        (ev?.start_page != null
                          ? ev.end_page != null && ev.end_page !== ev.start_page
                            ? `pp. ${ev.start_page}-${ev.end_page}`
                            : `p. ${ev.start_page}`
                          : "No fixed page (DOCX)");

                      return (
                        <article
                          key={prop.id}
                          className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-serif text-base font-semibold text-[var(--ink)]">
                                  {prop.proposed_title}
                                </span>
                                {originalTerm !== prop.proposed_title && (
                                  <span className="rounded bg-[var(--paper-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink)]">
                                    Original term: {originalTerm}
                                  </span>
                                )}
                              </div>
                              {originalTerm === prop.proposed_title && (
                                <div className="text-[11px] text-[var(--ink-soft)]">
                                  Original terminology preserved:{" "}
                                  <span className="font-mono text-[var(--ink)]">
                                    {originalTerm}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <span className="rounded-full border border-[#BE7A2B]/45 bg-[#FBF2E4] px-2.5 py-0.5 text-[11px] font-medium text-[#8C5416]">
                                review: {prop.review_status}
                              </span>
                              {p?.evidence_strength && (
                                <span className="rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-0.5 text-[11px] text-[var(--ink-soft)]">
                                  evidence:{" "}
                                  {p.evidence_strength === "explicit"
                                    ? "explicit statement"
                                    : "mentioned without detail"}
                                </span>
                              )}
                              <span
                                className="rounded-full border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-0.5 text-[11px] text-[var(--ink-soft)]"
                                title="Target Stage 5B encyclopedia category bucket"
                              >
                                Target Bucket: {prop.proposed_category}
                              </span>
                            </div>
                          </div>

                          {description && (
                            <p className="text-xs sm:text-sm text-[var(--ink)] leading-relaxed">
                              {description}
                            </p>
                          )}

                          {p?.uncertainty_note && (
                            <div className="rounded-lg border border-[#BE7A2B]/35 bg-[#FBF2E4] px-3 py-2 text-[11px] text-[#8C5416]">
                              Uncertainty note: {p.uncertainty_note}
                            </div>
                          )}

                          {/* Supporting Evidence Quote */}
                          {quote && (
                            <blockquote className="rounded-lg border-l-4 border-[var(--sage-deep)] bg-[var(--paper-raised)] px-3.5 py-2.5 text-xs italic text-[var(--ink)] space-y-1">
                              <div className="flex items-center gap-1.5 not-italic text-[10px] font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
                                <Quote className="w-3 h-3" />
                                <span>Supporting Source Quotation</span>
                              </div>
                              <p>&ldquo;{quote}&rdquo;</p>
                            </blockquote>
                          )}

                          {/* Related Concepts */}
                          {Array.isArray(p?.related_concepts) &&
                            p.related_concepts.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="text-[var(--ink-soft)] font-medium">
                                  Related concepts:
                                </span>
                                {p.related_concepts.map((rc, idx) => (
                                  <span
                                    key={idx}
                                    className="rounded-full border border-[var(--line)] bg-[var(--paper-raised)] px-2 py-0.5"
                                  >
                                    {rc.term}
                                    {rc.relationship_type
                                      ? ` (${rc.relationship_type})`
                                      : ""}
                                  </span>
                                ))}
                              </div>
                            )}

                          {/* Provenance Footer */}
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-[var(--line)] text-[11px] text-[var(--ink-soft)]">
                            <span className="inline-flex items-center gap-1">
                              <Layers className="w-3 h-3" />
                              <span>
                                Segment #{(ev?.segment_order ?? 0) + 1}
                                {ev?.heading ? ` · ${ev.heading}` : ""}
                              </span>
                            </span>
                            <span className="font-mono text-[10px]">
                              segment_id: {segmentId}
                            </span>
                            <span className="font-mono text-[10px]">
                              doc_id: {prop.source_document_id}
                            </span>
                            <span>{pageText}</span>
                          </div>

                          {/* Duplicate Match Suggestions */}
                          {(matchedEntry || suggestions.length > 0) && (
                            <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] p-2.5 space-y-1 text-[11px]">
                              <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                                <GitMerge className="w-3.5 h-3.5 text-[var(--ochre)]" />
                                <span>
                                  Duplicate / Existing Knowledge Match
                                  Suggestions (Advisory Only)
                                </span>
                              </div>
                              {matchedEntry && (
                                <div className="text-[var(--ink-soft)]">
                                  Suggested existing entry ({prop.proposed_action}
                                  ):{" "}
                                  <Link
                                    href={`/entries/${matchedEntry.slug}`}
                                    className="font-medium text-[var(--sage-deep)] underline"
                                  >
                                    {matchedEntry.title}
                                  </Link>{" "}
                                  ({matchedEntry.category}, {matchedEntry.status})
                                </div>
                              )}
                              {suggestions.map((sug, sIdx) => (
                                <div
                                  key={sIdx}
                                  className="text-[var(--ink-soft)]"
                                >
                                  • [{sug.match_source}] {sug.title} —{" "}
                                  {sug.rationale}
                                </div>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
