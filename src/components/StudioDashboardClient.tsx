"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  PenLine,
  Eye,
  CheckCircle2,
  Trash2,
  Send,
  ShieldAlert,
} from "lucide-react";
import {
  AuthSessionState,
  ClinicalEntry,
  EntryStatus,
  STATUS_META,
  canCreateEntry,
  canDeleteEntry,
  canEditEntry,
  canReviewEntry,
} from "@/lib/types";
import { deleteEntryAction, transitionEntryStatusAction } from "@/app/actions";
import { useToast } from "./ToastContext";

interface StudioDashboardClientProps {
  entries: ClinicalEntry[];
  session: AuthSessionState;
  embedded?: boolean;
}

const STATUS_FILTERS: Array<"all" | EntryStatus> = [
  "all",
  "draft",
  "in_review",
  "published",
  "archived",
];

export function StudioDashboardClient({
  entries,
  session,
  embedded = false,
}: StudioDashboardClientProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | EntryStatus>("all");
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const router = useRouter();

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: entries.length };
    for (const st of ["draft", "in_review", "published", "archived"]) {
      map[st] = entries.filter((e) => e.status === st).length;
    }
    return map;
  }, [entries]);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return entries;
    return entries.filter((e) => e.status === statusFilter);
  }, [entries, statusFilter]);

  const handleTransition = (id: string, status: EntryStatus) => {
    startTransition(async () => {
      const res = await transitionEntryStatusAction({ id, status });
      showToast(res.message, res.ok ? "success" : "error");
      if (res.ok) router.refresh();
    });
  };

  const handleDelete = (entry: ClinicalEntry) => {
    if (!confirm(`Delete "${entry.title}" permanently?`)) return;
    startTransition(async () => {
      const res = await deleteEntryAction(entry.id);
      showToast(res.message, res.ok ? "success" : "error");
      if (res.ok) router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      {!embedded ? (
        <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
              Admin Knowledge Publishing
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold">
              Published Repository &amp; Drafts
            </h2>
            <p className="text-sm text-[var(--ink-soft)]">
              Create, edit, publish, or archive veterinary Ayurveda clinical monographs.
            </p>
          </div>

          {canCreateEntry(session.role) && (
            <Link
              href="/studio/new"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-5 py-2.5 text-sm font-medium hover:bg-[var(--sage-deep)] transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Clinical Protocol</span>
            </Link>
          )}
        </div>
      ) : (
        canCreateEntry(session.role) && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-[var(--ink-soft)]">
              Manage draft, in-review, and published veterinary monographs stored in Supabase.
            </p>
            <Link
              href="/studio/new"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--sage-deep)] transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Clinical Protocol</span>
            </Link>
          </div>
        )
      )}

      {!session.configured && (
        <div className="rounded-xl border border-[#BE7A2B]/40 bg-[#FBF3E4] p-4 flex items-start gap-3 text-xs text-[#613A0F]">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Preview Mode:</strong> You are exploring the{" "}
            <span className="capitalize font-semibold">{session.role}</span>{" "}
            editorial workspace with seeded clinical data. Connect Supabase in{" "}
            <code className="font-mono bg-white/70 px-1 rounded">.env.local</code>{" "}
            to save new drafts, review notes, and publications to Postgres.
          </div>
        </div>
      )}

      {/* Workflow Filter Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--line)] pb-3">
        {STATUS_FILTERS.map((st) => {
          const active = statusFilter === st;
          const label = st === "all" ? "All protocols" : STATUS_META[st].label;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                active
                  ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                  : "border border-[var(--line)] bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
              }`}
            >
              <span>{label}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[11px] ${
                  active
                    ? "bg-white/20 text-white"
                    : "bg-[var(--paper-subtle)] text-[var(--ink-soft)]"
                }`}
              >
                {counts[st] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Entries Table / Cards */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper-raised)]/60 p-10 text-center text-sm text-[var(--ink-soft)] italic">
            No protocols in this workflow stage yet.
          </div>
        ) : (
          filtered.map((entry) => {
            const stMeta = STATUS_META[entry.status];
            const editable = canEditEntry(session.role, entry);
            const reviewable = canReviewEntry(session.role);
            const deletable = canDeleteEntry(
              session.role,
              entry,
              session.user?.id ?? null
            );

            return (
              <div
                key={entry.id}
                className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] flex items-center justify-center text-2xl shrink-0">
                    {entry.icon}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-serif text-lg font-semibold text-[var(--ink)]">
                        {entry.title}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${stMeta.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${stMeta.dotClass}`} />
                        {stMeta.label}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ink-soft)] line-clamp-1">
                      {entry.category} &middot; {entry.sections.length} sections &middot; By{" "}
                      {entry.author_name}
                    </p>
                    {entry.review_note && (
                      <p className="text-xs text-[#843826] bg-[#FBEFE8] rounded px-2 py-1 inline-block">
                        Note: {entry.review_note}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    href={`/entries/${entry.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)]"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View</span>
                  </Link>

                  {editable && (
                    <Link
                      href={`/studio/${entry.id}/edit`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--ink)]"
                    >
                      <PenLine className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </Link>
                  )}

                  {entry.status === "draft" && editable && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleTransition(entry.id, "in_review")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ochre)] bg-[#FBF2E4] text-[#8C5416] px-3 py-1.5 text-xs font-medium hover:opacity-90"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Submit for Review</span>
                    </button>
                  )}

                  {reviewable && entry.status !== "published" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleTransition(entry.id, "published")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-3 py-1.5 text-xs font-medium hover:opacity-90"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Publish</span>
                    </button>
                  )}

                  {deletable && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDelete(entry)}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--brick)]/40 bg-[#FBEFE8] text-[var(--brick)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--brick)] hover:text-white transition-colors"
                      aria-label={`Delete ${entry.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
