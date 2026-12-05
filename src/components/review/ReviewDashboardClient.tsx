"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  GitMerge,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { useToast } from "@/components/ToastContext";
import {
  ROLE_META,
  type AuthSessionState,
  type ClinicalEntry,
  type KnowledgeCategory,
  type StagedAction,
  type StagedReviewStatus,
} from "@/lib/types";
import {
  KNOWLEDGE_CATEGORY_LABELS,
  KNOWLEDGE_CATEGORY_VALUES,
  type ReviewProposalSummary,
  type ReviewProposalsListResponse,
} from "@/lib/review/review-service";
import {
  buildReviewQueueQueryString,
  filterProposalSummariesByQuery,
  formatReviewApiErrorMessage,
} from "@/lib/review/review-ui-helpers";
import { ReviewProposalWorkbench } from "./ReviewProposalWorkbench";

interface ReviewDashboardClientProps {
  session: AuthSessionState;
  availableEntries: ClinicalEntry[];
  embedded?: boolean;
}

interface StatusCounts {
  pending: number | null;
  needs_revision: number | null;
  approved: number | null;
  rejected: number | null;
}

const PAGE_SIZE = 20;

const STATUS_BADGES: Record<
  StagedReviewStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pending",
    className: "border-[#BE7A2B]/45 bg-[#FBF2E4] text-[#8C5416]",
  },
  needs_revision: {
    label: "Needs Revision",
    className: "border-[#A2503C]/45 bg-[#FBEFE8] text-[#843826]",
  },
  approved: {
    label: "Approved",
    className: "border-[#6E7A4C]/45 bg-[#EFF2E6] text-[#44502A]",
  },
  rejected: {
    label: "Rejected",
    className: "border-stone-400/60 bg-stone-100 text-stone-700",
  },
  published: {
    label: "Published",
    className: "border-[#386655]/45 bg-[#E6F0EC] text-[#284D3F]",
  },
};

export function ReviewDashboardClient({
  session,
  availableEntries,
  embedded = false,
}: ReviewDashboardClientProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [counts, setCounts] = useState<StatusCounts>({
    pending: null,
    needs_revision: null,
    approved: null,
    rejected: null,
  });
  const [countsError, setCountsError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StagedReviewStatus | "all">(
    "pending"
  );
  const [categoryFilter, setCategoryFilter] = useState<
    KnowledgeCategory | "all"
  >("all");
  const [actionFilter, setActionFilter] = useState<StagedAction | "all">("all");
  const [sourceDocFilter, setSourceDocFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [offset, setOffset] = useState<number>(0);

  const [queueData, setQueueData] =
    useState<ReviewProposalsListResponse | null>(null);
  const [loadingQueue, setLoadingQueue] = useState<boolean>(true);
  const [queueError, setQueueError] = useState<string | null>(null);

  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(
    null
  );

  const [workbenchDirty, setWorkbenchDirty] = useState<boolean>(false);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkApproving, setBulkApproving] = useState<boolean>(false);

  // Warn browser tab/window navigation when unsaved reviewer edits exist
  useEffect(() => {
    if (!workbenchDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [workbenchDirty]);

  const confirmDiscardUnsaved = useCallback((): boolean => {
    if (!workbenchDirty) return true;
    return window.confirm(
      "You have unsaved edits in the active review form. Discard unsaved changes and continue?"
    );
  }, [workbenchDirty]);

  const loadCounts = useCallback(async (): Promise<StatusCounts> => {
    const statuses: Array<keyof StatusCounts> = [
      "pending",
      "needs_revision",
      "approved",
      "rejected",
    ];
    const results = await Promise.all(
      statuses.map(async (st) => {
        const res = await fetch(
          `/api/review/proposals?status=${st}&limit=1&offset=0`,
          { cache: "no-store" }
        );
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(formatReviewApiErrorMessage(res.status, body));
        }
        return [st, (body as ReviewProposalsListResponse).total] as const;
      })
    );
    const next: StatusCounts = {
      pending: 0,
      needs_revision: 0,
      approved: 0,
      rejected: 0,
    };
    for (const [st, total] of results) {
      next[st] = total;
    }
    return next;
  }, []);

  const fetchCountsHandler = () => {
    void loadCounts()
      .then((next) => {
        setCountsError(null);
        setCounts(next);
      })
      .catch((err) => {
        setCountsError(
          err instanceof Error
            ? err.message
            : "Unable to load review queue summary counts."
        );
      });
  };

  useEffect(() => {
    let active = true;
    void loadCounts()
      .then((next) => {
        if (!active) return;
        setCountsError(null);
        setCounts(next);
      })
      .catch((err) => {
        if (!active) return;
        setCountsError(
          err instanceof Error
            ? err.message
            : "Unable to load review queue summary counts."
        );
      });
    return () => {
      active = false;
    };
  }, [loadCounts, refreshNonce]);

  useEffect(() => {
    let active = true;
    const qs = buildReviewQueueQueryString({
      status: statusFilter,
      knowledgeCategory: categoryFilter,
      sourceDocumentId: sourceDocFilter || null,
      proposedAction: actionFilter,
      limit: PAGE_SIZE,
      offset,
    });
    void fetch(`/api/review/proposals?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        return { ok: res.ok, status: res.status, body };
      })
      .then(({ ok, status, body }) => {
        if (!active) return;
        if (!ok) {
          setQueueError(formatReviewApiErrorMessage(status, body));
          setQueueData(null);
          return;
        }
        const parsed = body as ReviewProposalsListResponse;
        setQueueError(null);
        setQueueData(parsed);
        setSelectedProposalId((prev) => {
          if (prev && parsed.proposals.some((item) => item.proposal.id === prev)) {
            return prev;
          }
          return parsed.proposals[0]?.proposal.id ?? null;
        });
      })
      .catch(() => {
        if (!active) return;
        setQueueError("Network error while loading review proposals.");
        setQueueData(null);
      })
      .finally(() => {
        if (active) setLoadingQueue(false);
      });
    return () => {
      active = false;
    };
  }, [actionFilter, categoryFilter, offset, refreshNonce, sourceDocFilter, statusFilter]);

  const visibleProposals: ReviewProposalSummary[] = useMemo(() => {
    if (!queueData?.proposals) return [];
    return filterProposalSummariesByQuery(queueData.proposals, searchQuery);
  }, [queueData, searchQuery]);

  const handleSelectProposal = (proposalId: string) => {
    if (proposalId === selectedProposalId) return;
    if (!confirmDiscardUnsaved()) return;
    setSelectedProposalId(proposalId);
  };

  const handleFilterChange = (apply: () => void) => {
    if (!confirmDiscardUnsaved()) return;
    setLoadingQueue(true);
    setQueueError(null);
    setOffset(0);
    apply();
  };

  const handlePageChange = (nextOffset: number) => {
    if (!confirmDiscardUnsaved()) return;
    setLoadingQueue(true);
    setQueueError(null);
    setOffset(nextOffset);
  };

  const handleRefreshAll = () => {
    if (!confirmDiscardUnsaved()) return;
    setLoadingQueue(true);
    setQueueError(null);
    setRefreshNonce((n) => n + 1);
    router.refresh();
  };

  const handleDecisionCompleted = () => {
    setWorkbenchDirty(false);
    setSelectedIds([]);
    setLoadingQueue(true);
    setRefreshNonce((n) => n + 1);
    router.refresh();
  };

  const eligibleVisibleIds = useMemo(
    () =>
      visibleProposals
        .filter(
          (item) =>
            item.proposal.review_status === "pending" ||
            item.proposal.review_status === "needs_revision"
        )
        .map((item) => item.proposal.id),
    [visibleProposals]
  );

  const allVisibleSelected =
    eligibleVisibleIds.length > 0 &&
    eligibleVisibleIds.every((id) => selectedIds.includes(id));

  const toggleSelectProposal = (proposalId: string) => {
    setSelectedIds((prev) =>
      prev.includes(proposalId)
        ? prev.filter((id) => id !== proposalId)
        : [...prev, proposalId]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) =>
        prev.filter((id) => !eligibleVisibleIds.includes(id))
      );
    } else {
      setSelectedIds((prev) =>
        Array.from(new Set([...prev, ...eligibleVisibleIds]))
      );
    }
  };

  const handleBulkApprove = async (mode: "selected" | "all") => {
    if (!confirmDiscardUnsaved()) return;
    if (mode === "selected" && selectedIds.length === 0) return;

    const pendingTotal =
      (counts.pending ?? 0) + (counts.needs_revision ?? 0);
    const confirmMsg =
      mode === "selected"
        ? `Approve and publish ${selectedIds.length} selected proposal(s) immediately?`
        : `Approve and publish all eligible pending proposals (${
            statusFilter === "pending" || statusFilter === "needs_revision"
              ? totalCount
              : pendingTotal
          }) matching your current filters?`;

    if (!window.confirm(confirmMsg)) return;

    setBulkApproving(true);
    try {
      const payload =
        mode === "selected"
          ? { proposalIds: selectedIds, publishImmediately: true }
          : {
              approveAllPending: true,
              publishImmediately: true,
              filters: {
                status:
                  statusFilter === "pending" || statusFilter === "needs_revision"
                    ? statusFilter
                    : "all",
                knowledgeCategory: categoryFilter,
                sourceDocumentId: sourceDocFilter || null,
                proposedAction: actionFilter,
              },
            };

      const res = await fetch("/api/review/proposals/bulk-approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(formatReviewApiErrorMessage(res.status, body), "error");
        return;
      }

      const data = body as {
        succeededCount: number;
        failedCount: number;
        skippedCount: number;
      };
      if (data.failedCount > 0) {
        showToast(
          `Approved & published ${data.succeededCount} proposal(s), ${data.failedCount} failed.`,
          "info"
        );
      } else {
        showToast(
          `Approved & published ${data.succeededCount} proposal(s) to the live repository.`,
          "success"
        );
      }
      handleDecisionCompleted();
    } catch {
      showToast("Network error while running bulk approve & publish.", "error");
    } finally {
      setBulkApproving(false);
    }
  };

  const totalCount = queueData?.total ?? 0;
  const pageStart = totalCount === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + (queueData?.proposals.length ?? 0), totalCount);
  const canPrev = offset > 0;
  const canNext = offset + PAGE_SIZE < totalCount;

  const summaryCards: Array<{
    key: keyof StatusCounts;
    label: string;
    toneClass: string;
  }> = [
    {
      key: "pending",
      label: "Pending",
      toneClass: "border-[#BE7A2B]/45 bg-[#FBF2E4]/75 text-[#8C5416]",
    },
    {
      key: "needs_revision",
      label: "Needs Revision",
      toneClass: "border-[#A2503C]/45 bg-[#FBEFE8]/75 text-[#843826]",
    },
    {
      key: "approved",
      label: "Approved (In Review)",
      toneClass: "border-[#6E7A4C]/45 bg-[#EFF2E6]/80 text-[#44502A]",
    },
    {
      key: "rejected",
      label: "Rejected",
      toneClass: "border-stone-400/60 bg-stone-100/80 text-stone-700",
    },
  ];

  return (
    <div className="space-y-6">
      {!embedded && (
        <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
                <ClipboardCheck className="w-4 h-4" />
                <span>Admin Review &amp; Approval</span>
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--ink)]">
                Veterinary Knowledge Verification
              </h2>
              <p className="text-xs sm:text-sm text-[var(--ink-soft)] max-w-3xl">
                Inspect AI-extracted veterinary Ayurveda proposals alongside
                verbatim source quotations. Edit, request corrections, reject
                duplicates, or approve directly into published or in-review
                monographs.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span
                className={`rounded-full border px-3 py-1 text-xs font-medium ${ROLE_META[session.role].badgeClass}`}
              >
                {ROLE_META[session.role].shortLabel}:{" "}
                {session.profile?.full_name || session.user?.email}
              </span>
              <Link
                href="/admin"
                className="rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)]"
              >
                Admin Workspace
              </Link>
              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={loadingQueue}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingQueue ? "animate-spin" : ""}`}
                />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#BE7A2B]/40 bg-[#FBF2E4]/70 px-4 py-2.5 flex items-start gap-2.5 text-xs text-[#6E4011]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#8C5416]" />
            <p>
              <strong>Clinical Safety Guardrail:</strong> AI confidence scores
              measure extraction plausibility only. Merging into an existing
              published entry keeps the live entry visible while appending
              reviewed sections and source citations.
            </p>
          </div>
        </section>
      )}

      {/* Live Database Summary Counts */}
      <section className="space-y-2">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {summaryCards.map((card) => {
            const active = statusFilter === card.key;
            const val = counts[card.key];
            return (
              <button
                key={card.key}
                type="button"
                onClick={() =>
                  handleFilterChange(() => setStatusFilter(card.key))
                }
                className={`text-left rounded-2xl border p-4 transition-all ${
                  card.toneClass
                } ${
                  active
                    ? "ring-2 ring-[var(--ink)] shadow-xs"
                    : "opacity-90 hover:opacity-100"
                }`}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider opacity-85">
                  {card.label}
                </div>
                <div className="mt-1 font-serif text-2xl font-semibold">
                  {val === null ? "—" : val}
                </div>
              </button>
            );
          })}
        </div>
        {countsError && (
          <div className="rounded-xl border border-[#A2503C]/40 bg-[#FBEFE8] px-3.5 py-2 text-xs text-[#843826] flex items-center justify-between gap-2">
            <span>{countsError}</span>
            <button
              type="button"
              onClick={fetchCountsHandler}
              className="underline font-medium shrink-0"
            >
              Retry counts
            </button>
          </div>
        )}
      </section>

      {/* Filter Toolbar */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          <div className="xl:col-span-2 relative">
            <Search className="w-4 h-4 text-[var(--ink-soft)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search original term, proposed title, or document..."
              aria-label="Search proposals by original term or proposed title"
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] pl-9 pr-3 py-2 text-xs sm:text-sm focus:border-[var(--ink)] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            aria-label="Filter by knowledge category"
            onChange={(e) =>
              handleFilterChange(() =>
                setCategoryFilter(e.target.value as KnowledgeCategory | "all")
              )
            }
            className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-xs sm:text-sm focus:border-[var(--ink)] focus:outline-none"
          >
            <option value="all">All 8 Knowledge Categories</option>
            {KNOWLEDGE_CATEGORY_VALUES.map((cat) => (
              <option key={cat} value={cat}>
                {KNOWLEDGE_CATEGORY_LABELS[cat]} ({cat})
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            aria-label="Filter by review status"
            onChange={(e) =>
              handleFilterChange(() =>
                setStatusFilter(e.target.value as StagedReviewStatus | "all")
              )
            }
            className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-xs sm:text-sm focus:border-[var(--ink)] focus:outline-none"
          >
            <option value="pending">Pending</option>
            <option value="needs_revision">Needs Revision</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="published">Published</option>
            <option value="all">All Statuses</option>
          </select>

          <div className="flex gap-2">
            <select
              value={sourceDocFilter}
              aria-label="Filter by source document"
              onChange={(e) =>
                handleFilterChange(() => setSourceDocFilter(e.target.value))
              }
              className="flex-1 min-w-0 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-2 text-xs focus:border-[var(--ink)] focus:outline-none"
            >
              <option value="">All Documents</option>
              {(queueData?.sourceDocuments ?? []).map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.filename}
                </option>
              ))}
            </select>

            <select
              value={actionFilter}
              aria-label="Filter by proposed action"
              onChange={(e) =>
                handleFilterChange(() =>
                  setActionFilter(e.target.value as StagedAction | "all")
                )
              }
              className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-2 text-xs focus:border-[var(--ink)] focus:outline-none"
            >
              <option value="all">All Actions</option>
              <option value="create">Create</option>
              <option value="merge">Merge</option>
            </select>
          </div>
        </div>
      </section>

      {/* Bulk Approve & Publish Bar */}
      <section className="rounded-2xl border border-[#6E7A4C]/40 bg-[#EFF2E6]/65 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {eligibleVisibleIds.length > 0 && (
            <button
              type="button"
              disabled={bulkApproving}
              onClick={toggleSelectAllVisible}
              className="rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-1 font-medium text-[var(--ink)] hover:bg-[var(--paper)] disabled:opacity-50"
            >
              {allVisibleSelected
                ? `Unselect visible (${eligibleVisibleIds.length})`
                : `Select visible (${eligibleVisibleIds.length})`}
            </button>
          )}
          {selectedIds.length > 0 && (
            <button
              type="button"
              disabled={bulkApproving}
              onClick={() => setSelectedIds([])}
              className="text-[var(--ink-soft)] underline hover:text-[var(--ink)]"
            >
              Clear selection ({selectedIds.length})
            </button>
          )}
          <span className="text-[var(--ink-soft)]">
            {selectedIds.length > 0
              ? `${selectedIds.length} proposal(s) checked`
              : "Check items in the queue or publish all pending proposals at once."}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              disabled={bulkApproving || loadingQueue}
              onClick={() => void handleBulkApprove("selected")}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-4 py-1.5 text-xs font-medium hover:bg-[var(--sage-deep)] disabled:opacity-50"
            >
              {bulkApproving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                Approve &amp; Publish Selected ({selectedIds.length})
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={
              bulkApproving ||
              loadingQueue ||
              ((counts.pending ?? 0) === 0 && (counts.needs_revision ?? 0) === 0)
            }
            onClick={() => void handleBulkApprove("all")}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-4 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50"
          >
            {bulkApproving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>
              {bulkApproving
                ? "Publishing All..."
                : `Approve & Publish All Pending (${
                    (counts.pending ?? 0) + (counts.needs_revision ?? 0)
                  })`}
            </span>
          </button>
        </div>
      </section>

      {/* Main Split Workbench: Left Queue + Right Inspector & Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6 items-start">
        {/* Queue Column */}
        <aside className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--line)] bg-[var(--paper)] flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
              Proposal Queue
            </span>
            <span className="text-[var(--ink-soft)]">
              {totalCount === 0
                ? "0 results"
                : `${pageStart}–${pageEnd} of ${totalCount}`}
            </span>
          </div>

          {loadingQueue ? (
            <div className="p-8 flex flex-col items-center justify-center text-xs text-[var(--ink-soft)] gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--ochre)]" />
              <span>Loading persisted review queue...</span>
            </div>
          ) : queueError ? (
            <div className="p-5 space-y-3">
              <div className="rounded-xl border border-[#A2503C]/40 bg-[#FBEFE8] p-3 text-xs text-[#843826] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{queueError}</span>
              </div>
              <button
                type="button"
                onClick={handleRefreshAll}
                className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] py-2 text-xs font-medium hover:bg-[var(--paper-subtle)]"
              >
                Retry Loading Queue
              </button>
            </div>
          ) : visibleProposals.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--ink-soft)] space-y-2">
              <p className="font-medium text-[var(--ink)]">
                No proposals match these filters.
              </p>
              <p>
                {searchQuery.trim()
                  ? "Clear or broaden your search query to view loaded proposals."
                  : "Adjust status, knowledge category, or document filters."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)] max-h-[760px] overflow-y-auto">
              {visibleProposals.map((item) => {
                const p = item.proposal;
                const active = p.id === selectedProposalId;
                const stMeta = STATUS_BADGES[p.review_status];
                const catKey =
                  p.knowledge_category ??
                  p.extracted_payload?.knowledge_category ??
                  null;
                const catLabel = catKey
                  ? KNOWLEDGE_CATEGORY_LABELS[catKey]
                  : p.proposed_category;
                const originalTerm =
                  p.original_term ||
                  p.extracted_payload?.original_term ||
                  p.proposed_title;
                const hasMatchSuggestion =
                  p.proposed_action === "merge" ||
                  Boolean(p.matched_entry_id) ||
                  (p.extracted_payload?.match_suggestions?.length ?? 0) > 0;

                const isEligible =
                  p.review_status === "pending" ||
                  p.review_status === "needs_revision";
                const isChecked = selectedIds.includes(p.id);

                return (
                  <div
                    key={p.id}
                    className={`flex items-start gap-2.5 p-4 transition-colors ${
                      active
                        ? "bg-[#EFF2E6]/75 border-l-4 border-l-[var(--sage-deep)]"
                        : "hover:bg-[var(--paper)]"
                    }`}
                  >
                    {isEligible && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectProposal(p.id)}
                        aria-label={`Select ${p.proposed_title} for bulk publish`}
                        className="mt-1 shrink-0 cursor-pointer"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => handleSelectProposal(p.id)}
                      className="flex-1 min-w-0 text-left space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-serif text-sm font-semibold text-[var(--ink)] leading-snug">
                          {p.proposed_title}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium shrink-0 ${stMeta.className}`}
                        >
                          {stMeta.label}
                        </span>
                      </div>

                      <div className="text-[11px] text-[var(--ink-soft)]">
                        Original term:{" "}
                        <span className="font-mono text-[var(--ink)]">
                          {originalTerm}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="rounded border border-[var(--line-strong)] bg-[var(--paper-raised)] px-1.5 py-0.5 font-medium text-[var(--ink)]">
                          {catLabel}
                        </span>
                        {typeof p.confidence_score === "number" && (
                          <span
                            className="rounded border border-[var(--line)] bg-[var(--paper)] px-1.5 py-0.5 text-[var(--ink-soft)]"
                            title="Model extraction score only — does not establish clinical truth"
                          >
                            AI est. {Math.round(p.confidence_score * 100)}%
                            (unverified)
                          </span>
                        )}
                        {hasMatchSuggestion && (
                          <span className="inline-flex items-center gap-1 rounded border border-[#BE7A2B]/40 bg-[#FBF2E4] px-1.5 py-0.5 font-medium text-[#8C5416]">
                            <GitMerge className="w-2.5 h-2.5" />
                            <span>
                              {p.proposed_action === "merge"
                                ? "Match (Merge suggested)"
                                : "Match candidates"}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--ink-soft)]">
                        <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                          <FileText className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {item.sourceDocument?.filename ?? "Source document"}
                          </span>
                        </span>
                        {p.extracted_payload?.evidence?.heading && (
                          <span className="truncate max-w-[140px]">
                            &middot; {p.extracted_payload.evidence.heading}
                          </span>
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Footer */}
          <div className="px-4 py-2.5 border-t border-[var(--line)] bg-[var(--paper)] flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={!canPrev || loadingQueue}
              onClick={() => handlePageChange(Math.max(0, offset - PAGE_SIZE))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-1 font-medium disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <span className="text-[var(--ink-soft)]">
              Page {Math.floor(offset / PAGE_SIZE) + 1} of{" "}
              {Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
            </span>
            <button
              type="button"
              disabled={!canNext || loadingQueue}
              onClick={() => handlePageChange(offset + PAGE_SIZE)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-1 font-medium disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </aside>

        {/* Right Detail & Decision Workbench */}
        <section className="min-w-0">
          {selectedProposalId ? (
            <ReviewProposalWorkbench
              key={`${selectedProposalId}-${refreshNonce}`}
              proposalId={selectedProposalId}
              session={session}
              availableEntries={availableEntries}
              onDirtyChange={setWorkbenchDirty}
              onDecisionSuccess={handleDecisionCompleted}
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper-raised)]/70 p-10 text-center space-y-2 text-sm text-[var(--ink-soft)]">
              <p className="font-serif text-lg text-[var(--ink)]">
                Select a proposal from the queue
              </p>
              <p className="text-xs">
                Choose any AI-extracted concept on the left to inspect its
                verbatim quotation, source provenance, duplicate matches, and
                review actions.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
