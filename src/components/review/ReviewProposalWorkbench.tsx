"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Download,
  Eye,
  FileText,
  GitMerge,
  History,
  Layers,
  Loader2,
  PenLine,
  Plus,
  Quote,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  canManageUsers,
  type AuthSessionState,
  type ClinicalEntry,
  type EntryCategory,
  type EntrySourceRelationship,
} from "@/lib/types";
import { sanitizeClinicalHtml, slugifyTitle } from "@/lib/sanitize";
import { formatSegmentBlocksToSections } from "@/lib/review/segment-formatter";
import {
  KNOWLEDGE_CATEGORY_LABELS,
  VALID_ENTRY_CATEGORIES,
  VALID_RELATIONSHIP_TYPES,
  type ReviewDecisionAction,
  type ReviewMutationRpcOutput,
  type ReviewProposalDetailResponse,
} from "@/lib/review/review-service";
import {
  buildInitialReviewFormState,
  formatReviewApiErrorMessage,
  formatSourcePageDisplay,
  isReviewFormDirty,
  serializeFormToDraftInput,
  validateReviewDecisionClient,
  type EditableReviewFormState,
} from "@/lib/review/review-ui-helpers";
import { useToast } from "@/components/ToastContext";

interface ReviewProposalWorkbenchProps {
  proposalId: string;
  session: AuthSessionState;
  availableEntries: ClinicalEntry[];
  onDirtyChange: (dirty: boolean) => void;
  onDecisionSuccess: () => void;
}

export function ReviewProposalWorkbench({
  proposalId,
  session,
  availableEntries,
  onDirtyChange,
  onDecisionSuccess,
}: ReviewProposalWorkbenchProps) {
  const { showToast } = useToast();

  const [detail, setDetail] = useState<ReviewProposalDetailResponse | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState<boolean>(false);

  const [initialForm, setInitialForm] =
    useState<EditableReviewFormState | null>(null);
  const [form, setForm] = useState<EditableReviewFormState | null>(null);
  const [reviewerNotes, setReviewerNotes] = useState<string>("");

  const [showRawOriginalJson, setShowRawOriginalJson] = useState<boolean>(false);
  const [showMatchedPreview, setShowMatchedPreview] = useState<boolean>(false);
  const [previewSectionIdx, setPreviewSectionIdx] = useState<
    Record<number, boolean>
  >({});

  // Merge & immediate publication controls
  const [mergeSectionExpanded, setMergeSectionExpanded] =
    useState<boolean>(false);
  const [targetEntrySearch, setTargetEntrySearch] = useState<string>("");
  const [selectedTargetEntryId, setSelectedTargetEntryId] =
    useState<string>("");
  const [confirmMerge, setConfirmMerge] = useState<boolean>(false);
  const [publishImmediately, setPublishImmediately] =
    useState<boolean>(true);

  // Reject confirmation modal & submission state
  const [confirmRejectOpen, setConfirmRejectOpen] = useState<boolean>(false);
  const [submittingAction, setSubmittingAction] =
    useState<ReviewDecisionAction | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [versionConflict, setVersionConflict] = useState<boolean>(false);
  const [lastConversionResult, setLastConversionResult] =
    useState<ReviewMutationRpcOutput | null>(null);
  const [downloadingSource, setDownloadingSource] = useState<boolean>(false);

  const applyLoadedDetail = useCallback(
    (res: { ok: boolean; status: number; body: unknown }) => {
      if (!res.ok) {
        if (res.status === 401) setAuthExpired(true);
        setLoadError(
          formatReviewApiErrorMessage(
            res.status,
            res.body as { error?: string; code?: string } | null
          )
        );
        setDetail(null);
        return;
      }

      const parsed = res.body as ReviewProposalDetailResponse;
      setLoadError(null);
      setAuthExpired(false);
      setActionError(null);
      setVersionConflict(false);
      setConfirmRejectOpen(false);
      setConfirmMerge(false);
      setPublishImmediately(true);
      setDetail(parsed);

      const seededForm = buildInitialReviewFormState(parsed);
      setInitialForm(seededForm);
      setForm(seededForm);
      setReviewerNotes(parsed.proposal.reviewer_notes ?? "");
      setSelectedTargetEntryId(parsed.proposal.matched_entry_id ?? "");
      setMergeSectionExpanded(parsed.proposal.proposed_action === "merge");
    },
    []
  );

  const handleManualReload = () => {
    setLoading(true);
    setLoadError(null);
    void fetch(`/api/review/proposals/${proposalId}`, { cache: "no-store" })
      .then(async (res) => ({
        ok: res.ok,
        status: res.status,
        body: await res.json().catch(() => null),
      }))
      .then(applyLoadedDetail)
      .catch(() => {
        setLoadError("Network error while loading proposal details.");
        setDetail(null);
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    let active = true;
    void fetch(`/api/review/proposals/${proposalId}`, { cache: "no-store" })
      .then(async (res) => ({
        ok: res.ok,
        status: res.status,
        body: await res.json().catch(() => null),
      }))
      .then((result) => {
        if (!active) return;
        applyLoadedDetail(result);
      })
      .catch(() => {
        if (!active) return;
        setLoadError("Network error while loading proposal details.");
        setDetail(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyLoadedDetail, proposalId]);

  const isDirty = useMemo(
    () => isReviewFormDirty(initialForm, form),
    [initialForm, form]
  );

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const compatibleEntries = useMemo(() => {
    const nonArchived = availableEntries.filter((e) => e.status !== "archived");
    const q = targetEntrySearch.trim().toLowerCase();
    const filtered = q
      ? nonArchived.filter(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            e.slug.toLowerCase().includes(q) ||
            e.sanskrit_name.toLowerCase().includes(q) ||
            e.category.toLowerCase().includes(q)
        )
      : nonArchived;

    // Sort recommended category / matched entry first
    const matchedId = detail?.proposal.matched_entry_id;
    const preferredCat = form?.category ?? detail?.proposal.proposed_category;
    return [...filtered].sort((a, b) => {
      if (a.id === matchedId) return -1;
      if (b.id === matchedId) return 1;
      const aMatch = a.category === preferredCat ? 0 : 1;
      const bMatch = b.category === preferredCat ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.title.localeCompare(b.title);
    });
  }, [availableEntries, detail, form?.category, targetEntrySearch]);

  const selectedTargetEntry = useMemo(
    () =>
      availableEntries.find((e) => e.id === selectedTargetEntryId) ?? null,
    [availableEntries, selectedTargetEntryId]
  );

  const handleDownloadSource = async () => {
    const docId = detail?.sourceDocument?.id;
    if (!docId || !canManageUsers(session.role)) return;
    setDownloadingSource(true);
    try {
      const res = await fetch(`/api/drive/documents/${docId}/download`, {
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.signedUrl) {
        showToast(
          body?.error ?? "Unable to generate secure source download URL.",
          "error"
        );
        return;
      }
      window.open(body.signedUrl, "_blank", "noopener,noreferrer");
    } catch {
      showToast("Network error while requesting download link.", "error");
    } finally {
      setDownloadingSource(false);
    }
  };

  const submitDecision = async (action: ReviewDecisionAction) => {
    if (!detail || !form) return;
    setActionError(null);
    setVersionConflict(false);

    const validation = validateReviewDecisionClient({
      action,
      form,
      reviewerNotes,
      targetEntry:
        action === "approve_merge" ? selectedTargetEntry : undefined,
      confirmMerge,
      confirmPublishedTarget: true,
    });
    if (!validation.ok) {
      setActionError(validation.error);
      return;
    }

    setSubmittingAction(action);
    try {
      const res = await fetch(
        `/api/review/proposals/${detail.proposal.id}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            draft: serializeFormToDraftInput(form),
            reviewerNotes: reviewerNotes.trim(),
            targetEntryId:
              action === "approve_merge" ? selectedTargetEntryId : undefined,
            relationshipType: form.relationship_type,
            publishImmediately:
              action === "approve_create" ? publishImmediately : true,
            confirmPublishedTarget: true,
            expectedVersion: detail.proposal.review_version,
          }),
        }
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 401) setAuthExpired(true);
        if (res.status === 409 && body?.code === "VERSION_CONFLICT") {
          setVersionConflict(true);
        }
        setActionError(formatReviewApiErrorMessage(res.status, body));
        return;
      }

      const outcome = body as ReviewMutationRpcOutput;
      setConfirmRejectOpen(false);
      if (action === "approve_create" || action === "approve_merge") {
        setLastConversionResult(outcome);
      }

      const msgMap: Record<ReviewDecisionAction, string> = {
        save_edits: "Saved doctor-reviewed draft (original AI extraction preserved).",
        request_revision: "Marked proposal as Needs Revision.",
        reject: "Proposal rejected with audit reason recorded.",
        approve_create: publishImmediately
          ? "Proposal approved and published to the public knowledge base."
          : "Proposal approved and saved as an In Review monograph.",
        approve_merge:
          selectedTargetEntry?.status === "published"
            ? "Proposal approved and merged directly into the published entry (live entry updated)."
            : "Proposal approved and merged into target encyclopedia entry.",
      };
      showToast(msgMap[action], "success");
      onDecisionSuccess();
    } catch {
      setActionError("Network error while submitting review decision. No changes were saved.");
    } finally {
      setSubmittingAction(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-12 flex flex-col items-center justify-center text-xs text-[var(--ink-soft)] gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--ochre)]" />
        <span>Loading proposal provenance, evidence, and review draft...</span>
      </div>
    );
  }

  if (loadError || !detail || !form) {
    return (
      <div className="rounded-2xl border border-[#A2503C]/40 bg-[#FBEFE8] p-6 space-y-4 text-sm text-[#843826]">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="font-semibold">Unable to load proposal</h3>
            <p className="text-xs">{loadError ?? "Unknown error."}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleManualReload}
            className="rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-4 py-1.5 text-xs font-medium"
          >
            Retry
          </button>
          {authExpired && (
            <Link
              href="/?auth=signin&next=/review"
              className="rounded-full border border-[var(--line-strong)] bg-white px-4 py-1.5 text-xs font-medium text-[var(--ink)]"
            >
              Sign In Again
            </Link>
          )}
        </div>
      </div>
    );
  }

  const prop = detail.proposal;
  const orig = detail.originalExtractedPayload;
  const isTerminalOrApproved =
    prop.review_status === "approved" ||
    prop.review_status === "rejected" ||
    prop.review_status === "published";
  const knowledgeLabel = detail.knowledgeCategory
    ? KNOWLEDGE_CATEGORY_LABELS[detail.knowledgeCategory]
    : "Uncategorized";
  const pageDisplay = formatSourcePageDisplay(
    detail.pageInfo,
    detail.sourceDocument?.mime_type
  );
  const aiMeta = (orig?.extraction_metadata ?? {}) as Record<string, unknown>;
  const resultingEntryId =
    lastConversionResult?.reviewed_entry_id ?? prop.reviewed_entry_id ?? null;
  const resultingEntryObj = resultingEntryId
    ? availableEntries.find((e) => e.id === resultingEntryId) ??
      detail.reviewedEntryPreview
    : null;

  return (
    <div className="space-y-5">
      {/* Proposal Status & Resulting Entry Banner */}
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] font-medium">
                {detail.knowledgeCategory ?? "uncategorized"} ({knowledgeLabel})
              </span>
              <span className="rounded-full border border-[#BE7A2B]/45 bg-[#FBF2E4] px-2.5 py-0.5 text-[11px] font-medium text-[#8C5416]">
                Status: {prop.review_status.replace("_", " ")}
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-soft)]">
                v{prop.review_version ?? 1}
              </span>
              {isDirty && (
                <span className="rounded-full border border-[#A2503C]/50 bg-[#FBEFE8] px-2.5 py-0.5 text-[11px] font-semibold text-[#843826]">
                  Unsaved changes
                </span>
              )}
            </div>
            <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[var(--ink)]">
              {prop.proposed_title}
            </h3>
            <p className="text-xs text-[var(--ink-soft)]">
              Original term preserved verbatim:{" "}
              <span className="font-mono font-medium text-[var(--ink)]">
                {detail.originalTerm}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleManualReload}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reload</span>
          </button>
        </div>

        {/* Resulting Entry Banner when approved */}
        {resultingEntryId && (
          <div className="rounded-xl border border-[#6E7A4C]/45 bg-[#EFF2E6] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#2E381D]">
            <div className="space-y-0.5">
              <div className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--sage-deep)]" />
                <span>
                  {`Saved to Encyclopedia Entry (${
                    lastConversionResult?.entry_status ??
                    resultingEntryObj?.status ??
                    "in_review"
                  })`}
                </span>
              </div>
              <p className="font-mono text-[11px]">
                entry_id: {resultingEntryId}
                {prop.published_entry_id
                  ? ` · published_entry_id: ${prop.published_entry_id}`
                  : " · ready in In Review"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/studio/${resultingEntryId}/edit`}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--sage-deep)] text-white px-3.5 py-1.5 font-medium hover:opacity-90"
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>Inspect Entry</span>
              </Link>
              {resultingEntryObj?.slug && (
                <Link
                  href={`/entries/${resultingEntryObj.slug}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[#6E7A4C]/45 bg-white px-3 py-1.5 font-medium text-[#2E381D]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview Entry</span>
                </Link>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 1. IMMUTABLE ORIGINAL AI EXTRACTION */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
            <Sparkles className="w-4 h-4 text-[var(--ochre)]" />
            <span>Original AI Extraction (Immutable Reference)</span>
          </div>
          <button
            type="button"
            onClick={() => setShowRawOriginalJson((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-soft)] hover:text-[var(--ink)]"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{showRawOriginalJson ? "Hide Raw Payload" : "View Raw Payload"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised)] p-3">
            <div className="text-[10px] uppercase text-[var(--ink-soft)] font-semibold">
              Original Term
            </div>
            <div className="font-mono mt-0.5 text-[var(--ink)] break-words">
              {detail.originalTerm}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised)] p-3">
            <div className="text-[10px] uppercase text-[var(--ink-soft)] font-semibold">
              Original Proposed Title / Bucket
            </div>
            <div className="mt-0.5 text-[var(--ink)] font-medium">
              {prop.proposed_title} ({prop.proposed_category})
            </div>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised)] p-3">
            <div className="text-[10px] uppercase text-[var(--ink-soft)] font-semibold">
              AI Confidence (Heuristic Only)
            </div>
            <div className="mt-0.5 font-medium text-[var(--ink)]">
              {typeof prop.confidence_score === "number"
                ? `${Math.round(prop.confidence_score * 100)}% (${prop.confidence_score.toFixed(3)})`
                : "Not provided"}
            </div>
            <div className="text-[10px] text-[var(--ink-soft)] mt-0.5">
              Does not verify clinical safety or accuracy.
            </div>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised)] p-3">
            <div className="text-[10px] uppercase text-[var(--ink-soft)] font-semibold">
              Extraction Job / Model
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[var(--ink)] truncate">
              {String(aiMeta.provider_name ?? "gemini")} /{" "}
              {String(aiMeta.model_name ?? "gemini-model")}
            </div>
            <div className="font-mono text-[10px] text-[var(--ink-soft)] truncate">
              ai_job: {prop.ai_extraction_job_id ?? "legacy"}
            </div>
          </div>
        </div>

        {(orig?.description || orig?.summary) && (
          <p className="text-xs sm:text-sm text-[var(--ink)] leading-relaxed bg-[var(--paper-raised)] rounded-xl border border-[var(--line)] p-3.5">
            {orig.description || orig.summary}
          </p>
        )}

        {orig?.uncertainty_note && (
          <div className="rounded-xl border border-[#BE7A2B]/40 bg-[#FBF2E4] px-3.5 py-2 text-xs text-[#8C5416]">
            <strong>AI Uncertainty Note:</strong> {orig.uncertainty_note}
          </div>
        )}

        {orig?.attributes && Object.keys(orig.attributes).length > 0 && (
          <div className="flex flex-wrap gap-2 text-[11px]">
            {Object.entries(orig.attributes).map(([k, v]) => (
              <span
                key={k}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1"
              >
                <span className="font-semibold text-[var(--ink-soft)]">{k}:</span>{" "}
                <span className="text-[var(--ink)]">
                  {Array.isArray(v) ? v.join(", ") : String(v)}
                </span>
              </span>
            ))}
          </div>
        )}

        {showRawOriginalJson && (
          <pre className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-3 text-[11px] font-mono overflow-x-auto max-h-64">
            {JSON.stringify(orig, null, 2)}
          </pre>
        )}
      </section>

      {/* 2. SOURCE EVIDENCE & SEGMENT PROVENANCE */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
            <FileText className="w-4 h-4" />
            <span>Source Evidence &amp; Segment Provenance</span>
          </div>

          {canManageUsers(session.role) && detail.sourceDocument?.id ? (
            <button
              type="button"
              disabled={downloadingSource}
              onClick={() => void handleDownloadSource()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1 text-xs font-medium hover:bg-[var(--paper-subtle)] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloadingSource
                  ? "Generating link..."
                  : "Download Source (Admin)"}
              </span>
            </button>
          ) : (
            <span className="text-[11px] text-[var(--ink-soft)] italic">
              Raw file downloads require Administrator role; verified segment text
              shown below.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-soft)]">
          <span>
            <strong>Document:</strong>{" "}
            {detail.sourceDocument?.filename ?? prop.source_document_id}
          </span>
          <span className="inline-flex items-center gap-1">
            <Layers className="w-3.5 h-3.5" />
            <strong>Segment:</strong> #
            {detail.pageInfo.segmentOrder !== null
              ? detail.pageInfo.segmentOrder + 1
              : "?"}{" "}
            {detail.pageInfo.heading ? `· ${detail.pageInfo.heading}` : ""}
          </span>
          <span>
            <strong>Page Reference:</strong> {pageDisplay}
          </span>
          <span className="font-mono text-[10px]">
            segment_id: {prop.source_segment_id ?? "—"}
          </span>
        </div>

        {detail.supportingQuote && (
          <blockquote className="rounded-xl border-l-4 border-[var(--sage-deep)] bg-[var(--paper)] px-4 py-3 text-xs sm:text-sm italic text-[var(--ink)] space-y-1">
            <div className="flex items-center gap-1.5 not-italic text-[10px] font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
              <Quote className="w-3 h-3" />
              <span>Exact Supporting Source Quotation</span>
            </div>
            <p>&ldquo;{detail.supportingQuote}&rdquo;</p>
          </blockquote>
        )}

        {detail.segment?.extracted_text && (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
              Full Segment Context
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3.5 text-xs text-[var(--ink)] leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto">
              {detail.segment.extracted_text}
            </div>
          </div>
        )}
      </section>

      {/* 3. DUPLICATE SUGGESTIONS & PRIOR REJECTIONS */}
      {(detail.previousRejectedMatches.length > 0 ||
        detail.matchedEntryPreview ||
        detail.duplicateSuggestions.length > 0) && (
        <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#8C5416]">
            <GitMerge className="w-4 h-4" />
            <span>Duplicate Signals &amp; Prior Rejections (Advisory Only)</span>
          </div>

          {detail.previousRejectedMatches.length > 0 && (
            <div className="rounded-xl border border-[#A2503C]/45 bg-[#FBEFE8] p-3.5 space-y-1.5 text-xs text-[#843826]">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Previous Rejected Proposal(s) Share This Fingerprint (
                  {detail.previousRejectedMatches.length})
                </span>
              </div>
              {detail.previousRejectedMatches.map((prev) => (
                <div
                  key={prev.id}
                  className="rounded-lg bg-white/70 border border-[#A2503C]/20 p-2 text-[11px]"
                >
                  <strong>{prev.proposed_title}</strong> &middot; Reason:{" "}
                  {prev.reviewer_notes || "No note recorded"} &middot;{" "}
                  {prev.reviewed_at
                    ? new Date(prev.reviewed_at).toLocaleString()
                    : ""}
                </div>
              ))}
            </div>
          )}

          {detail.matchedEntryPreview && (
            <div className="rounded-xl border border-[#BE7A2B]/40 bg-[#FBF2E4]/70 p-3.5 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-[var(--ink)]">
                    Suggested Match: {detail.matchedEntryPreview.title}
                  </span>{" "}
                  <span className="text-[var(--ink-soft)]">
                    ({detail.matchedEntryPreview.category} &middot; status:{" "}
                    <strong>{detail.matchedEntryPreview.status}</strong>)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMatchedPreview((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-white px-2.5 py-1 text-[11px] font-medium"
                >
                  <Eye className="w-3 h-3" />
                  <span>
                    {showMatchedPreview ? "Hide Entry Content" : "Inspect Entry"}
                  </span>
                </button>
              </div>
              {showMatchedPreview && (
                <div className="rounded-lg border border-[var(--line)] bg-white p-3 space-y-2">
                  <p className="text-[11px] text-[var(--ink-soft)]">
                    {detail.matchedEntryPreview.summary}
                  </p>
                  {detail.matchedEntryPreview.sections.map((s, i) => (
                    <div
                      key={i}
                      className="border-t border-[var(--line)] pt-2 space-y-1"
                    >
                      <div className="font-semibold text-[11px] text-[var(--ink)]">
                        {s.title}
                      </div>
                      <div
                        className="clinical-prose text-xs"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeClinicalHtml(s.html),
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {detail.duplicateSuggestions.length > 0 && (
            <ul className="space-y-1 text-xs text-[var(--ink-soft)]">
              {detail.duplicateSuggestions.map((sug, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-[var(--line)] bg-[var(--paper)] px-3 py-2"
                >
                  <span className="font-medium text-[var(--ink)]">
                    [{sug.match_source}] {sug.title}
                  </span>{" "}
                  ({sug.category}, {sug.match_type}, score{" "}
                  {sug.score.toFixed(2)}) — {sug.rationale}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 4. REVIEW HISTORY TIMELINE */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
          <History className="w-4 h-4" />
          <span>Review History ({detail.reviewHistory.length})</span>
        </div>
        {detail.reviewHistory.length === 0 ? (
          <p className="text-xs text-[var(--ink-soft)] italic">
            No review decisions have been recorded yet.
          </p>
        ) : (
          <div className="space-y-2">
            {detail.reviewHistory.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="font-medium text-[var(--ink)]">
                    <span className="font-mono text-[11px]">{log.action}</span>{" "}
                    by {log.actor_email || log.actor_id || "Reviewer"}
                  </div>
                  {typeof log.details?.reviewer_notes === "string" &&
                    log.details.reviewer_notes.trim() !== "" && (
                      <div className="text-[11px] text-[var(--ink-soft)]">
                        Note: {log.details.reviewer_notes}
                      </div>
                    )}
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-soft)] shrink-0">
                  <Clock className="w-3 h-3" />
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. EDITABLE DOCTOR-REVIEWED FORM */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-3">
          <div>
            <h4 className="font-serif text-lg font-semibold text-[var(--ink)]">
              Human-Reviewed Clinical Draft
            </h4>
            <p className="text-xs text-[var(--ink-soft)]">
              Edits save to <code className="font-mono">reviewed_payload</code>{" "}
              and preserve original AI terms &amp; quotations unmodified. Do not
              invent dosages or clinical claims unsupported by the source.
            </p>
          </div>
          {isDirty && (
            <span className="rounded-full border border-[#BE7A2B]/50 bg-[#FBF2E4] px-3 py-1 text-xs font-medium text-[#8C5416]">
              Unsaved edits
            </span>
          )}
        </div>

        <fieldset
          disabled={isTerminalOrApproved || submittingAction !== null}
          className="space-y-4 disabled:opacity-75"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                Reviewed Title *
              </span>
              <input
                type="text"
                value={form.title}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) =>
                    prev
                      ? {
                          ...prev,
                          title: val,
                          slug: prev.slug || slugifyTitle(val),
                        }
                      : prev
                  );
                }}
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--ink)] focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                URL Slug
              </span>
              <input
                type="text"
                value={form.slug}
                onChange={(e) =>
                  setForm((prev) =>
                    prev ? { ...prev, slug: e.target.value } : prev
                  )
                }
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm font-mono focus:border-[var(--ink)] focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                Target Encyclopedia Category *
              </span>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm((prev) =>
                    prev
                      ? { ...prev, category: e.target.value as EntryCategory }
                      : prev
                  )
                }
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--ink)] focus:outline-none"
              >
                {VALID_ENTRY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                Traditional / Sanskrit Term (Not auto-translated)
              </span>
              <input
                type="text"
                value={form.sanskrit_name}
                onChange={(e) =>
                  setForm((prev) =>
                    prev ? { ...prev, sanskrit_name: e.target.value } : prev
                  )
                }
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--ink)] focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                Dosha Tags (comma-separated)
              </span>
              <input
                type="text"
                value={form.dosha_tags_text}
                onChange={(e) =>
                  setForm((prev) =>
                    prev ? { ...prev, dosha_tags_text: e.target.value } : prev
                  )
                }
                placeholder="Vata, Pitta, Kapha"
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--ink)] focus:outline-none"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                Target Species (comma-separated)
              </span>
              <input
                type="text"
                value={form.species_tags_text}
                onChange={(e) =>
                  setForm((prev) =>
                    prev ? { ...prev, species_tags_text: e.target.value } : prev
                  )
                }
                placeholder="Cattle, Buffalo"
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--ink)] focus:outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-[var(--ink)]">
              Clinical Summary
            </span>
            <textarea
              rows={2}
              value={form.summary}
              onChange={(e) =>
                setForm((prev) =>
                  prev ? { ...prev, summary: e.target.value } : prev
                )
              }
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-3 text-sm focus:border-[var(--ink)] focus:outline-none"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-[var(--ink)]">
              Source Relationship Type
            </span>
            <select
              value={form.relationship_type}
              onChange={(e) =>
                setForm((prev) =>
                  prev
                    ? {
                        ...prev,
                        relationship_type: e.target
                          .value as EntrySourceRelationship,
                      }
                    : prev
                )
              }
              className="w-full sm:w-72 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-xs sm:text-sm focus:border-[var(--ink)] focus:outline-none"
            >
              {VALID_RELATIONSHIP_TYPES.map((rel) => (
                <option key={rel} value={rel}>
                  {rel.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>

          {/* Editable Clinical Sections */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Curated Monograph Sections ({form.sections.length})
              </span>
              {!isTerminalOrApproved && (
                <div className="flex flex-wrap items-center gap-2">
                  {detail.segment && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!detail.segment) return;
                        const imported = formatSegmentBlocksToSections({
                          segment: detail.segment,
                          summary: form.summary,
                        });
                        if (imported.length === 0) {
                          showToast(
                            "No additional formatted source blocks found in this segment.",
                            "info"
                          );
                          return;
                        }
                        setForm((prev) =>
                          prev
                            ? {
                                ...prev,
                                sections: imported.map((s) => ({
                                  title: s.title,
                                  html: s.html,
                                })),
                              }
                            : prev
                        );
                        showToast(
                          `Loaded ${imported.length} formatted section(s) from the source document.`,
                          "success"
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--sage)]/50 bg-[#EFF2E6] px-3 py-1 text-xs font-medium text-[#2E381D] hover:bg-[#E2E8D2]"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Load Full Source Sections &amp; Tables</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) =>
                        prev
                          ? {
                              ...prev,
                              sections: [
                                ...prev.sections,
                                { title: "Additional Clinical Notes", html: "<p></p>" },
                              ],
                            }
                          : prev
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1 text-xs font-medium hover:bg-[var(--paper-subtle)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Section</span>
                  </button>
                </div>
              )}
            </div>

            {form.sections.map((sec, idx) => {
              const previewOn = Boolean(previewSectionIdx[idx]);
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={sec.title}
                      aria-label={`Section ${idx + 1} title`}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((prev) => {
                          if (!prev) return prev;
                          const next = [...prev.sections];
                          next[idx] = { ...next[idx], title: val };
                          return { ...prev, sections: next };
                        });
                      }}
                      className="flex-1 min-w-[200px] rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-1.5 text-xs sm:text-sm font-medium"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewSectionIdx((p) => ({
                            ...p,
                            [idx]: !p[idx],
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-1 text-[11px] font-medium"
                      >
                        <Eye className="w-3 h-3" />
                        <span>{previewOn ? "Edit HTML" : "Preview"}</span>
                      </button>
                      {form.sections.length > 1 && !isTerminalOrApproved && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    sections: prev.sections.filter(
                                      (_, i) => i !== idx
                                    ),
                                  }
                                : prev
                            )
                          }
                          className="rounded-lg border border-[#A2503C]/35 bg-[#FBEFE8] p-1.5 text-[#843826]"
                          aria-label={`Remove section ${idx + 1}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {previewOn ? (
                    <div
                      className="clinical-prose rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] p-3 text-xs sm:text-sm"
                      dangerouslySetInnerHTML={{
                        __html: sanitizeClinicalHtml(sec.html),
                      }}
                    />
                  ) : (
                    <textarea
                      rows={4}
                      value={sec.html}
                      aria-label={`Section ${idx + 1} HTML content`}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((prev) => {
                          if (!prev) return prev;
                          const next = [...prev.sections];
                          next[idx] = { ...next[idx], html: val };
                          return { ...prev, sections: next };
                        });
                      }}
                      className="w-full rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] p-2.5 font-mono text-xs focus:border-[var(--ink)] focus:outline-none"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      </section>

      {/* 6. CLINICAL DECISION ACTIONS */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 space-y-4">
        <h4 className="font-serif text-lg font-semibold text-[var(--ink)]">
          Clinical Review Decision
        </h4>

        {isTerminalOrApproved ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3.5 text-xs text-[var(--ink-soft)]">
            This proposal is currently{" "}
            <strong className="text-[var(--ink)]">{prop.review_status}</strong>{" "}
            and is locked against further edits or re-decisions.
          </div>
        ) : (
          <>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-[var(--ink)]">
                Reviewer Notes / Clinical Rationale
              </span>
              <span className="text-[var(--ink-soft)] ml-1.5">
                (Required for Request Revision &amp; Reject)
              </span>
              <textarea
                rows={2}
                value={reviewerNotes}
                onChange={(e) => setReviewerNotes(e.target.value)}
                placeholder="Document clinical rationale, missing source citations, dosage verification notes, or duplicate rejection reason..."
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-3 text-sm focus:border-[var(--ink)] focus:outline-none"
              />
            </label>

            {/* Primary Decision Action Bar */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => void submitDecision("save_edits")}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)] disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>
                  {submittingAction === "save_edits"
                    ? "Saving..."
                    : "Save Edits"}
                </span>
              </button>

              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => void submitDecision("request_revision")}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ochre)] bg-[#FBF2E4] text-[#8C5416] px-4 py-2 text-xs sm:text-sm font-medium hover:opacity-90 disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {submittingAction === "request_revision"
                    ? "Submitting..."
                    : "Request Revision"}
                </span>
              </button>

              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => {
                  setActionError(null);
                  if (!reviewerNotes.trim()) {
                    setActionError(
                      "Please enter a rejection reason in Reviewer Notes before rejecting."
                    );
                    return;
                  }
                  setConfirmRejectOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brick)]/45 bg-[#FBEFE8] text-[#843826] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--brick)] hover:text-white transition-colors disabled:opacity-50"
              >
                <XCircle className="w-4 h-4" />
                <span>Reject</span>
              </button>

              <label className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-2 text-xs text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishImmediately}
                  onChange={(e) => setPublishImmediately(e.target.checked)}
                />
                <span>Publish immediately</span>
              </label>

              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => void submitDecision("approve_create")}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-4 py-2 text-xs sm:text-sm font-medium hover:opacity-90 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submittingAction === "approve_create"
                    ? "Saving Entry..."
                    : publishImmediately
                    ? "Approve & Publish Entry"
                    : "Approve as In Review"}
                </span>
              </button>

              <button
                type="button"
                disabled={submittingAction !== null}
                onClick={() => setMergeSectionExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ink)] bg-[var(--paper-raised)] px-4 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)] disabled:opacity-50"
              >
                <GitMerge className="w-4 h-4" />
                <span>Merge Into Existing Entry</span>
                {mergeSectionExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* Reject Confirmation Box */}
            {confirmRejectOpen && (
              <div className="rounded-xl border border-[var(--brick)] bg-[#FBEFE8] p-4 space-y-3 text-xs text-[#843826]">
                <div className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Confirm Irreversible Proposal Rejection</span>
                </div>
                <p>
                  Rejecting marks this proposal permanently as{" "}
                  <strong>rejected</strong> with reason:{" "}
                  <em>&ldquo;{reviewerNotes.trim()}&rdquo;</em>.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submittingAction !== null}
                    onClick={() => void submitDecision("reject")}
                    className="rounded-full bg-[var(--brick)] text-white px-4 py-1.5 font-medium"
                  >
                    {submittingAction === "reject"
                      ? "Rejecting..."
                      : "Confirm Reject"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRejectOpen(false)}
                    className="rounded-full border border-[var(--line-strong)] bg-white px-4 py-1.5 font-medium text-[var(--ink)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Merge Into Existing Entry Panel */}
            {mergeSectionExpanded && (
              <div className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-4 space-y-4">
                <div className="space-y-1">
                  <h5 className="font-serif text-base font-semibold text-[var(--ink)]">
                    Approve &amp; Append to Existing Encyclopedia Entry
                  </h5>
                  <p className="text-xs text-[var(--ink-soft)]">
                    Merging never overwrites existing curated titles, summaries,
                    or sections. It strictly appends the reviewed section(s) and
                    records <code className="font-mono">entry_sources</code>.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    type="search"
                    value={targetEntrySearch}
                    onChange={(e) => setTargetEntrySearch(e.target.value)}
                    placeholder="Filter existing entries by title or slug..."
                    className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-2 text-xs focus:border-[var(--ink)] focus:outline-none"
                  />
                  <select
                    value={selectedTargetEntryId}
                    aria-label="Select existing entry to merge into"
                    onChange={(e) => {
                      setSelectedTargetEntryId(e.target.value);
                      setConfirmMerge(false);
                    }}
                    className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-2 text-xs focus:border-[var(--ink)] focus:outline-none"
                  >
                    <option value="">— Select existing entry —</option>
                    {compatibleEntries.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.title} ({ent.category} · {ent.status})
                        {ent.id === prop.matched_entry_id
                          ? " [Suggested Match]"
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedTargetEntry && (
                  <div className="space-y-3">
                    {/* Side-by-Side Content Comparison */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-raised)] p-3.5 space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
                          Existing Entry (Preserved Unchanged)
                        </div>
                        <div className="text-xs font-semibold text-[var(--ink)]">
                          {selectedTargetEntry.title}{" "}
                          <span className="font-normal text-[var(--ink-soft)]">
                            ({selectedTargetEntry.category} ·{" "}
                            {selectedTargetEntry.status})
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--ink-soft)]">
                          {selectedTargetEntry.summary}
                        </p>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto border-t border-[var(--line)] pt-2">
                          {selectedTargetEntry.sections.map((s, idx) => (
                            <div key={idx} className="text-[11px]">
                              <strong className="text-[var(--ink)]">
                                {idx + 1}. {s.title}
                              </strong>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#6E7A4C]/40 bg-[#EFF2E6]/50 p-3.5 space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#44502A]">
                          Proposed Appended Section(s)
                        </div>
                        <div className="space-y-2 max-h-48 overflow-y-auto">
                          {form.sections.map((sec, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg bg-white/80 border border-[#6E7A4C]/25 p-2.5 text-xs space-y-1"
                            >
                              <div className="font-semibold text-[var(--ink)]">
                                + {sec.title || "Clinical Note"}
                              </div>
                              <div
                                className="clinical-prose text-xs"
                                dangerouslySetInnerHTML={{
                                  __html: sanitizeClinicalHtml(sec.html),
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {selectedTargetEntry.status === "published" && (
                      <div className="rounded-xl border border-[#6E7A4C]/45 bg-[#EFF2E6] p-3.5 space-y-1.5 text-xs text-[#2E381D]">
                        <div className="font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--sage-deep)]" />
                          <span>Direct Merge into Published Entry</span>
                        </div>
                        <p>
                          <strong>{selectedTargetEntry.title}</strong> is
                          currently <strong>published</strong> and will remain
                          publicly live while appending these curated sections
                          and updating its source citations.
                        </p>
                      </div>
                    )}

                    <label className="flex items-start gap-2 text-xs text-[var(--ink)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmMerge}
                        onChange={(e) => setConfirmMerge(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I have inspected the existing sections above and confirm
                        appending these curated sections without overwriting
                        existing content.
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={submittingAction !== null}
                      onClick={() => void submitDecision("approve_merge")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-5 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--sage-deep)] disabled:opacity-50"
                    >
                      <GitMerge className="w-4 h-4" />
                      <span>
                        {submittingAction === "approve_merge"
                          ? "Merging..."
                          : "Confirm Approve & Merge"}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Action Errors / Concurrency Conflicts */}
        {actionError && (
          <div className="rounded-xl border border-[#A2503C]/50 bg-[#FBEFE8] p-3.5 text-xs text-[#843826] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
            <div className="flex items-center gap-2">
              {versionConflict && (
                <button
                  type="button"
                  onClick={handleManualReload}
                  className="rounded-full bg-[var(--brick)] text-white px-3 py-1 font-medium"
                >
                  Reload Latest Version
                </button>
              )}
              {authExpired && (
                <Link
                  href="/?auth=signin&next=/review"
                  className="rounded-full bg-[var(--ink)] text-white px-3 py-1 font-medium"
                >
                  Sign In Again
                </Link>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
