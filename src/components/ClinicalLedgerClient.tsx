"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bookmark,
  PenLine,
  Sprout,
  Filter,
  ExternalLink,
} from "lucide-react";
import {
  AuthSessionState,
  ClinicalEntry,
  canEditEntry,
} from "@/lib/types";
import { sanitizeClinicalHtml, stripHtmlToText } from "@/lib/sanitize";
import {
  COMPENDIUM_SECTIONS,
  classifyEntryToSection,
  type CompendiumSectionId,
} from "@/lib/sections";
import {
  EDITORIAL_PREFACE_ITEMS,
  type EditorialPrefaceItem,
} from "@/lib/editorial-preface";
import { toggleBookmarkAction } from "@/app/actions";
import { useToast } from "./ToastContext";
import { useShellSearch } from "./SiteShell";

interface ClinicalLedgerClientProps {
  entries: ClinicalEntry[];
  bookmarkedIds: string[];
  session: AuthSessionState;
  herbCount: number;
  dbSource: "supabase" | "seed-fallback";
}

const AUTHORS = [
  {
    name: "Dr. Ravi K V",
    role: "Assistant Professor\nSDM College of Ayurveda Hospital and Research Centre\nUdupi, Karnataka",
  },
  {
    name: "Dr. Mamatha K V",
    role: "Principal\nSDM College of Ayurveda Hospital and Research Centre\nUdupi, Karnataka",
  },
  {
    name: "Dr. Bimal Kumar Chaduhary",
    role: "Block Veterinary Officer,\nFARD Department,\nGovt of Odisha",
  },
];

const DOSHA_FILTERS = ["All", "Vata", "Pitta", "Kapha", "Rakta", "Agni / Ama"];

type SectionItem =
  | {
      kind: "entry";
      id: string;
      title: string;
      sectionId: CompendiumSectionId;
      entry: ClinicalEntry;
      searchText: string;
    }
  | {
      kind: "editorial";
      id: string;
      title: string;
      sectionId: "preface";
      editorial: EditorialPrefaceItem;
      searchText: string;
    };

function LazySanitizedHtml({ html }: { html: string }) {
  const safeHtml = useMemo(() => sanitizeClinicalHtml(html), [html]);
  return <div dangerouslySetInnerHTML={{ __html: safeHtml }} />;
}

export function ClinicalLedgerClient({
  entries,
  bookmarkedIds,
  session,
  herbCount,
}: ClinicalLedgerClientProps) {
  const [activeSectionId, setActiveSectionId] =
    useState<CompendiumSectionId | null>(null);
  const [dosha, setDosha] = useState<string>("All");
  const [openItems, setOpenItems] = useState<Record<string, boolean>>(() => ({
    "editorial-preface-1": true,
    "editorial-preface-2": true,
  }));
  const [localBookmarks, setLocalBookmarks] = useState<string[]>(bookmarkedIds);
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const router = useRouter();
  const { liveQuery, setLiveQuery, resetSignal } = useShellSearch();

  // Reset to Dashboard when floating Home button is clicked
  useEffect(() => {
    if (resetSignal > 0) {
      const t = window.setTimeout(() => {
        setActiveSectionId(null);
        setDosha("All");
      }, 0);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [resetSignal]);

  // Precompute section buckets and plain-text search index from live backend entries
  const { sectionItemsMap, allItems } = useMemo(() => {
    const map: Record<CompendiumSectionId, SectionItem[]> = {
      preface: [],
      siddhanta: [],
      dravyaguna: [],
      roga: [],
      chikitsa: [],
      aushadha: [],
    };

    for (const entry of entries) {
      const secId = classifyEntryToSection(entry);
      const secText = entry.sections
        .map((s) => `${s.title} ${stripHtmlToText(s.html)}`)
        .join(" ");
      const searchText = [
        entry.title,
        entry.sanskrit_name,
        entry.summary,
        entry.dosha_tags.join(" "),
        entry.species_tags.join(" "),
        secText,
      ]
        .join(" ")
        .toLowerCase();

      map[secId].push({
        kind: "entry",
        id: entry.id,
        title: entry.title,
        sectionId: secId,
        entry,
        searchText,
      });
    }

    // Editorial front-matter in Preface & Editor's Note (if not already provided by DB)
    const existingPrefaceTitles = new Set(
      map.preface.map((i) => i.title.trim().toLowerCase())
    );
    for (const ed of EDITORIAL_PREFACE_ITEMS) {
      if (!existingPrefaceTitles.has(ed.title.trim().toLowerCase())) {
        map.preface.push({
          kind: "editorial",
          id: ed.id,
          title: ed.title,
          sectionId: "preface",
          editorial: ed,
          searchText: `${ed.title} ${stripHtmlToText(ed.html)}`.toLowerCase(),
        });
      }
    }

    const flat: SectionItem[] = [];
    for (const sec of COMPENDIUM_SECTIONS) {
      flat.push(...map[sec.id]);
    }

    return { sectionItemsMap: map, allItems: flat };
  }, [entries]);

  const trimmedQuery = liveQuery.trim().toLowerCase();
  const isSearching = Boolean(trimmedQuery);

  const activeSection = useMemo(
    () =>
      activeSectionId
        ? COMPENDIUM_SECTIONS.find((s) => s.id === activeSectionId) ?? null
        : null,
    [activeSectionId]
  );

  const sectionLookup = useMemo(
    () => new Map(COMPENDIUM_SECTIONS.map((s) => [s.id, s])),
    []
  );

  const visibleItems = useMemo(() => {
    let base: SectionItem[];
    if (isSearching) {
      base = allItems.filter((item) => item.searchText.includes(trimmedQuery));
    } else if (activeSectionId) {
      base = sectionItemsMap[activeSectionId] ?? [];
    } else {
      return [];
    }

    if (dosha === "All") return base;
    return base.filter(
      (item) =>
        item.kind === "entry" && item.entry.dosha_tags.includes(dosha)
    );
  }, [
    isSearching,
    allItems,
    trimmedQuery,
    activeSectionId,
    sectionItemsMap,
    dosha,
  ]);

  const activeAccentColor = isSearching
    ? "#2f6b45"
    : activeSection?.color ?? "#2f6b45";

  const selectSection = (secId: CompendiumSectionId | null) => {
    setActiveSectionId(secId);
    setDosha("All");
    if (liveQuery) setLiveQuery("");
    window.scrollTo({ top: 0, behavior: "smooth" });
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

  const showDashboard = activeSectionId === null && !isSearching;

  return (
    <div
      className="pa-wrap"
      style={{ "--c": activeAccentColor } as React.CSSProperties}
    >
      {/* Left Sticky Section Navigation */}
      <div className="pa-sidebar">
        <nav aria-label="Sections" className="pa-nav-list">
          <button
            type="button"
            className="pa-nav-btn"
            style={{ "--c": "#2f6b45" } as React.CSSProperties}
            aria-current={showDashboard ? "true" : undefined}
            onClick={() => selectSection(null)}
          >
            Home
          </button>

          {COMPENDIUM_SECTIONS.map((sec) => {
            const count = sectionItemsMap[sec.id].length;
            const current = activeSectionId === sec.id && !isSearching;
            return (
              <button
                key={sec.id}
                type="button"
                className="pa-nav-btn"
                style={{ "--c": sec.color } as React.CSSProperties}
                aria-current={current ? "true" : undefined}
                onClick={() => selectSection(sec.id)}
              >
                {sec.name} ({count})
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right Content Area */}
      <main>
        {showDashboard ? (
          <>
            <div className="pa-bar">
              <h2>Dashboard</h2>
            </div>

            <div className="pa-welcome">
              <h3>Welcome to Pashu Ayurveda</h3>
              <p>
                Principles, drugs, diseases and formulations for the care of
                animals
              </p>
            </div>

            <div className="pa-grid">
              {COMPENDIUM_SECTIONS.map((sec) => {
                const count = sectionItemsMap[sec.id].length;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    className="pa-section-card"
                    style={{ "--c": sec.color } as React.CSSProperties}
                    onClick={() => selectSection(sec.id)}
                  >
                    <span className="pa-tw">
                      <span className={`pa-thumb ${sec.cssClass}`} />
                      <span className="pa-num">{count}</span>
                    </span>
                    <span className="pa-nm">{sec.name}</span>
                    <span className="pa-sub">
                      {count === 1 ? "topic" : "topics"}
                    </span>
                  </button>
                );
              })}
            </div>

            <section className="pa-authors">
              <h3>Authors</h3>
              <div className="pa-authors-grid">
                {AUTHORS.map((author) => (
                  <article key={author.name}>
                    <h4>{author.name}</h4>
                    <p>{author.role}</p>
                  </article>
                ))}
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Section Banner or Search Results Header */}
            <div
              className={`pa-bar ${
                isSearching
                  ? ""
                  : `hero-bar ${activeSection?.cssClass ?? "i-sid"}`
              }`}
            >
              <h2>
                {isSearching
                  ? `Search results (${visibleItems.length})`
                  : activeSection?.name}
              </h2>

              {isSearching && (
                <button
                  type="button"
                  onClick={() => setLiveQuery("")}
                  className="pa-pill-btn text-xs"
                >
                  Clear search
                </button>
              )}

              {!isSearching && activeSectionId === "dravyaguna" && (
                <Link href="/herbs" className="pa-pill-btn text-xs">
                  <Sprout className="w-3.5 h-3.5 text-[var(--forest2)]" />
                  <span>A–Z Herb Index ({herbCount})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>

            {/* Subtle Dosha filter bar for clinical sections */}
            {(isSearching || activeSectionId !== "preface") && (
              <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--muted)] mr-1">
                    <Filter className="w-3.5 h-3.5" />
                    Dosha / Axis:
                  </span>
                  {DOSHA_FILTERS.map((d) => {
                    const active = dosha === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDosha(d)}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? "border-[var(--gold)] bg-[var(--gold)]/20 text-[var(--ink)] font-semibold"
                            : "border-[var(--line)] bg-[var(--card)] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {d === "All" ? "All Doshas" : d}
                      </button>
                    );
                  })}
                </div>

                <span className="text-xs text-[var(--muted)]">
                  {visibleItems.length}{" "}
                  {visibleItems.length === 1 ? "topic" : "topics"}
                </span>
              </div>
            )}

            {/* Expandable Entries List (exact zip <details> accordion UX) */}
            {visibleItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--card)] p-10 text-center space-y-3">
                <p className="text-sm text-[var(--muted)] italic">
                  {isSearching
                    ? "Nothing matches. Try another word or clear the Dosha filter."
                    : "No topics available in this section yet."}
                </p>
                <div className="flex justify-center gap-2">
                  {dosha !== "All" && (
                    <button
                      type="button"
                      onClick={() => setDosha("All")}
                      className="pa-pill-btn text-xs"
                    >
                      Reset Dosha filter
                    </button>
                  )}
                  {isSearching && (
                    <button
                      type="button"
                      onClick={() => setLiveQuery("")}
                      className="pa-pill-btn text-xs"
                    >
                      Back to sections
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div>
                {visibleItems.map((item) => {
                  const secMeta = sectionLookup.get(item.sectionId);
                  const itemColor = secMeta?.color ?? activeAccentColor;
                  const isOpen = Boolean(openItems[item.id]);

                  if (item.kind === "editorial") {
                    return (
                      <details
                        key={item.id}
                        open={isOpen}
                        onToggle={(e) => {
                          const nextOpen = (e.currentTarget as HTMLDetailsElement)
                            .open;
                          setOpenItems((prev) => ({
                            ...prev,
                            [item.id]: nextOpen,
                          }));
                        }}
                        className="pa-details"
                        style={{ "--c": itemColor } as React.CSSProperties}
                      >
                        <summary>{item.title}</summary>
                        {isOpen && (
                          <div className="pa-body">
                            <LazySanitizedHtml html={item.editorial.html} />
                          </div>
                        )}
                      </details>
                    );
                  }

                  const entry = item.entry;
                  const isBookmarked = localBookmarks.includes(entry.id);
                  const editable = canEditEntry(session.role, entry);

                  return (
                    <details
                      key={entry.id}
                      open={isOpen}
                      onToggle={(e) => {
                        const nextOpen = (e.currentTarget as HTMLDetailsElement)
                          .open;
                        setOpenItems((prev) => ({
                          ...prev,
                          [item.id]: nextOpen,
                        }));
                      }}
                      className="pa-details"
                      style={{ "--c": itemColor } as React.CSSProperties}
                    >
                      <summary>
                        <div className="flex flex-wrap items-baseline justify-between gap-2 flex-1 min-w-0">
                          <span className="font-serif text-[var(--ink)]">
                            {entry.title}
                          </span>
                          <span className="flex items-center gap-2 flex-wrap">
                            {entry.sanskrit_name && (
                              <span className="text-xs font-sans text-[var(--muted)] italic">
                                {entry.sanskrit_name}
                              </span>
                            )}
                            {isSearching && secMeta && (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-sans font-semibold text-white"
                                style={{ backgroundColor: secMeta.color }}
                              >
                                {secMeta.name.split(" (")[0]}
                              </span>
                            )}
                          </span>
                        </div>
                      </summary>

                      {isOpen && (
                        <div className="pa-body">
                          {/* Clinical tags & summary callout */}
                          {(entry.summary ||
                            entry.dosha_tags.length > 0 ||
                            entry.species_tags.length > 0) && (
                            <div className="mb-4 pb-3 border-b border-[var(--line)] space-y-2">
                              {entry.summary && (
                                <p className="text-sm text-[var(--muted)] m-0">
                                  {entry.summary}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-1.5">
                                {entry.dosha_tags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink)]"
                                  >
                                    {tag}
                                  </span>
                                ))}
                                {entry.species_tags.map((sp) => (
                                  <span
                                    key={sp}
                                    className="rounded-full border border-[var(--line)] px-2.5 py-0.5 text-[11px] text-[var(--muted)]"
                                  >
                                    {sp}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* All extracted & curated sections from backend */}
                          {entry.sections.map((sec, sIdx) => {
                            const showHeading =
                              entry.sections.length > 1 ||
                              (!sec.title.endsWith("Extracted Details") &&
                                sec.title.toLowerCase() !==
                                  entry.title.toLowerCase());
                            return (
                              <div key={`${entry.id}-sec-${sIdx}`}>
                                {showHeading && <h4>{sec.title}</h4>}
                                <LazySanitizedHtml html={sec.html} />
                              </div>
                            );
                          })}

                          {/* Attached clinical images */}
                          {entry.images.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-4">
                              {entry.images.map((img, iIdx) => (
                                <figure key={`${img.url}-${iIdx}`} className="m-0">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={img.url}
                                    alt={img.caption || entry.title}
                                  />
                                  {img.caption && (
                                    <figcaption className="text-xs text-center text-[var(--muted)] mt-1">
                                      {img.caption}
                                    </figcaption>
                                  )}
                                </figure>
                              ))}
                            </div>
                          )}

                          {/* Action strip preserving monograph link, bookmark & studio edit */}
                          <div className="mt-5 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/entries/${entry.slug}`}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--ink)] transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Full Monograph &amp; Citations</span>
                              </Link>

                              {editable && (
                                <Link
                                  href={`/studio/${entry.id}/edit`}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] transition-colors"
                                >
                                  <PenLine className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </Link>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={isPending}
                              onClick={(ev) => handleBookmark(ev, entry)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                isBookmarked
                                  ? "border-[var(--gold)] bg-[var(--gold)]/15 text-[var(--ink)]"
                                  : "border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--ink)]"
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${
                                  isBookmarked ? "fill-current text-[var(--gold)]" : ""
                                }`}
                              />
                              <span>{isBookmarked ? "Saved" : "Save"}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </details>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
