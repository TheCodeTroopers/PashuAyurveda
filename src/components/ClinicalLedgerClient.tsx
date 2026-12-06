"use client";

import React, { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  ArrowRight,
  Bookmark,
  PenLine,
  BookOpen,
  Sprout,
  Filter,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  AuthSessionState,
  CATEGORY_LABELS,
  ClinicalEntry,
  EntryCategory,
  canEditEntry,
} from "@/lib/types";
import { stripHtmlToText } from "@/lib/sanitize";
import { toggleBookmarkAction } from "@/app/actions";
import { useToast } from "./ToastContext";

interface ClinicalLedgerClientProps {
  entries: ClinicalEntry[];
  bookmarkedIds: string[];
  session: AuthSessionState;
  herbCount: number;
  dbSource: "supabase" | "seed-fallback";
}

const CATEGORIES: Array<"All" | EntryCategory> = [
  "All",
  "Fundamentals",
  "Disease",
  "Preventive Care",
];

const DOSHA_FILTERS = ["All", "Vata", "Pitta", "Kapha", "Rakta", "Agni / Ama"];

export function ClinicalLedgerClient({
  entries,
  bookmarkedIds,
  session,
  herbCount,
  dbSource,
}: ClinicalLedgerClientProps) {
  const [category, setCategory] = useState<"All" | EntryCategory>("All");
  const [dosha, setDosha] = useState<string>("All");
  const [query, setQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const ledgerListRef = useRef<HTMLElement | null>(null);
  const [localBookmarks, setLocalBookmarks] = useState<string[]>(bookmarkedIds);
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const router = useRouter();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (category !== "All" && e.category !== category) return false;
      if (dosha !== "All" && !e.dosha_tags.includes(dosha)) return false;
      if (!q) return true;
      const inMeta =
        e.title.toLowerCase().includes(q) ||
        e.sanskrit_name.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.dosha_tags.some((tag) => tag.toLowerCase().includes(q)) ||
        e.species_tags.some((tag) => tag.toLowerCase().includes(q));
      if (inMeta) return true;
      return e.sections.some(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          stripHtmlToText(s.html).toLowerCase().includes(q)
      );
    });
  }, [entries, category, dosha, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedEntries = useMemo(
    () =>
      filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: Array<number | "ellipsis"> = [1];
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    if (start > 2) pages.push("ellipsis");
    for (let p = start; p <= end; p += 1) pages.push(p);
    if (end < totalPages - 1) pages.push("ellipsis");
    pages.push(totalPages);
    return pages;
  }, [safePage, totalPages]);

  const goToPage = (page: number) => {
    const next = Math.max(1, Math.min(totalPages, page));
    setCurrentPage(next);
    ledgerListRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleBookmark = (e: React.MouseEvent, entry: ClinicalEntry) => {
    e.preventDefault();
    e.stopPropagation();

    if (!session.configured) {
      showToast(
        "Connect Supabase (.env.local) to persist personal bookmarks in Postgres.",
        "info"
      );
      return;
    }
    if (!session.user) {
      showToast("Sign in to bookmark protocols.", "info");
      return;
    }

    const isBookmarked = localBookmarks.includes(entry.id);
    setLocalBookmarks((prev) =>
      isBookmarked ? prev.filter((id) => id !== entry.id) : [...prev, entry.id]
    );

    startTransition(async () => {
      const res = await toggleBookmarkAction(entry.id, isBookmarked);
      if (!res.ok) {
        setLocalBookmarks((prev) =>
          isBookmarked ? [...prev, entry.id] : prev.filter((id) => id !== entry.id)
        );
        showToast(res.message, "error");
      } else {
        showToast(res.message, "success");
        router.refresh();
      }
    });
  };

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = { All: entries.length };
    for (const c of ["Fundamentals", "Disease", "Preventive Care"]) {
      map[c] = entries.filter((e) => e.category === c).length;
    }
    return map;
  }, [entries]);

  return (
    <div className="space-y-7">
      {/* Editorial Hero Strip */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 sm:p-7 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--sage)]/35 bg-[#EFF2E6] px-3 py-1 text-xs font-medium text-[var(--sage-deep)]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Evidence-Aware Ethnoveterinary Compendium</span>
              {dbSource === "seed-fallback" && (
                <span className="opacity-75">&middot; Seeded Reference</span>
              )}
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink)]">
              Clinical Reference Ledger
            </h2>
            <p className="text-sm text-[var(--ink-soft)] leading-relaxed">
              Field-ready Pashu Ayurveda protocols pairing Nidana Panchaka diagnostics and classical Doshic staging with adult cattle &amp; calf herbal dosages.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3">
              <div className="flex items-center gap-1.5 text-xs text-[var(--ink-soft)]">
                <BookOpen className="w-3.5 h-3.5 text-[var(--ochre)]" />
                <span>Protocols</span>
              </div>
              <div className="font-serif text-2xl font-semibold mt-0.5">
                {entries.length}
              </div>
            </div>

            <Link
              href="/herbs"
              className="rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 hover:border-[var(--sage)] transition-colors"
            >
              <div className="flex items-center gap-1.5 text-xs text-[var(--ink-soft)]">
                <Sprout className="w-3.5 h-3.5 text-[var(--sage-deep)]" />
                <span>Materia Medica</span>
              </div>
              <div className="font-serif text-2xl font-semibold mt-0.5 flex items-center gap-1">
                {herbCount}
                <ArrowRight className="w-3.5 h-3.5 opacity-45" />
              </div>
            </Link>

            <div className="col-span-2 sm:col-span-1 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3">
              <div className="text-xs text-[var(--ink-soft)]">Access Tier</div>
              <div className="font-serif text-base font-semibold mt-1 capitalize text-[var(--sage-deep)]">
                {session.role}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Filters & Inline Search */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              const label = cat === "All" ? "All entries" : CATEGORY_LABELS[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                      : "border border-[var(--line)] bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`text-[11px] rounded-full px-1.5 py-0.2 ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-[var(--paper-subtle)] text-[var(--ink-soft)]"
                    }`}
                  >
                    {categoryCounts[cat] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[var(--ink-soft)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Filter by symptom, herb, Sanskrit..."
              className="w-full rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] pl-9 pr-4 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-soft)]/70 focus:border-[var(--sage)] focus:outline-none"
            />
          </div>
        </div>

        {/* Dosha Axis Chips */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-soft)] mr-1">
            <Filter className="w-3.5 h-3.5" />
            Dosha / Axis:
          </span>
          {DOSHA_FILTERS.map((d) => {
            const active = dosha === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDosha(d);
                  setCurrentPage(1);
                }}
                className={`rounded-full px-2.5 py-1 text-xs font-medium border transition-colors ${
                  active
                    ? "border-[var(--ochre)] bg-[#FBF2E4] text-[#8C5416]"
                    : "border-[var(--line)] bg-transparent text-[var(--ink-soft)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                }`}
              >
                {d === "All" ? "All Doshas" : d}
              </button>
            );
          })}
        </div>
      </section>

      {/* Ledger List */}
      <section ref={ledgerListRef} className="space-y-4">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper-raised)]/60 py-14 px-6 text-center">
            <p className="text-sm text-[var(--ink-soft)] italic">
              No clinical protocols match your current filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setCategory("All");
                setDosha("All");
                setQuery("");
                setCurrentPage(1);
              }}
              className="mt-3 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-4 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)]"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3">
              {paginatedEntries.map((entry) => {
              const isBookmarked = localBookmarks.includes(entry.id);
              const editable = canEditEntry(session.role, entry);

              return (
                <Link
                  key={entry.id}
                  href={`/entries/${entry.slug}`}
                  className="group rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:border-[var(--line-strong)] hover:shadow-sm transition-all"
                >
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div className="w-12 h-12 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
                      {entry.icon}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-serif text-lg font-semibold text-[var(--ink)] group-hover:text-[var(--sage-deep)] transition-colors">
                          {entry.title}
                        </h3>
                        {entry.sanskrit_name && (
                          <span className="text-xs font-medium text-[var(--ochre)]">
                            {entry.sanskrit_name}
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-[var(--ink-soft)] line-clamp-2 leading-relaxed">
                        {entry.summary}
                      </p>

                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        <span className="rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)]">
                          {entry.category}
                        </span>
                        {entry.dosha_tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-[#6E7A4C]/30 bg-[#EFF2E6] px-2 py-0.5 text-[11px] text-[#43502D]"
                          >
                            {tag}
                          </span>
                        ))}
                        <span className="text-[11px] text-[var(--ink-soft)] ml-1">
                          &middot; {entry.sections.length} sections
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--line)]">
                    {editable && (
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.preventDefault();
                          ev.stopPropagation();
                          router.push(`/studio/${entry.id}/edit`);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium text-[var(--ink-soft)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                      >
                        <PenLine className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={(ev) => handleBookmark(ev, entry)}
                      aria-label={
                        isBookmarked ? "Remove bookmark" : "Bookmark protocol"
                      }
                      className={`rounded-full border p-2 transition-colors ${
                        isBookmarked
                          ? "border-[var(--ochre)] bg-[#FBF2E4] text-[var(--ochre)]"
                          : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${isBookmarked ? "fill-current" : ""}`}
                      />
                    </button>

                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--paper)] text-[var(--ink-soft)] group-hover:bg-[var(--ink)] group-hover:text-[var(--paper-raised)] transition-colors">
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </div>
                </Link>
              );
            })}
            </div>

            {/* Pagination Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] px-4 py-3 text-xs text-[var(--ink-soft)]">
              <div>
                Showing{" "}
                <strong className="text-[var(--ink)]">
                  {(safePage - 1) * pageSize + 1}&ndash;
                  {Math.min(safePage * pageSize, filtered.length)}
                </strong>{" "}
                of <strong className="text-[var(--ink)]">{filtered.length}</strong>{" "}
                clinical protocols
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5">
                  <span>Per page:</span>
                  <select
                    aria-label="Clinical protocols per page"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] px-2 py-1 text-xs text-[var(--ink)]"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>

                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => goToPage(safePage - 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)] disabled:opacity-45"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>

                <div className="flex items-center gap-1">
                  {pageNumbers.map((item, idx) =>
                    item === "ellipsis" ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="px-1.5 text-[var(--ink-soft)]"
                      >
                        &hellip;
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => goToPage(item)}
                        aria-current={item === safePage ? "page" : undefined}
                        className={`min-w-7 rounded-full px-2 py-1 text-xs font-medium transition-colors ${
                          item === safePage
                            ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                            : "border border-[var(--line)] bg-[var(--paper)] text-[var(--ink-soft)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}
                </div>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => goToPage(safePage + 1)}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)] disabled:opacity-45"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
