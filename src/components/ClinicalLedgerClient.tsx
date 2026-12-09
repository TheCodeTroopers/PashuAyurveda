"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { AuthSessionState, isAdmin } from "@/lib/types";
import { sanitizeClinicalHtml, stripHtmlToText } from "@/lib/sanitize";
import type {
  CompendiumArticle,
  CompendiumDocument,
  CompendiumSection,
} from "@/lib/compendium-types";
import { useShellSearch } from "./SiteShell";

interface ClinicalLedgerClientProps {
  compendium: CompendiumDocument;
  session: AuthSessionState;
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
    name: "Dr. Bimal Kumar Chaudhary",
    role: "Block Veterinary Officer,\nFARD Department,\nGovt of Odisha",
  },
];

function LazySanitizedHtml({ html }: { html: string }) {
  const safeHtml = useMemo(() => sanitizeClinicalHtml(html), [html]);
  return <div dangerouslySetInnerHTML={{ __html: safeHtml }} />;
}

export function ClinicalLedgerClient({
  compendium,
  session,
}: ClinicalLedgerClientProps) {
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [openItems, setOpenItems] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    const firstSec = compendium.sections[0];
    if (firstSec && firstSec.name.startsWith("Preface")) {
      firstSec.entries.slice(0, 2).forEach((e) => {
        initial[e.id] = true;
      });
    }
    return initial;
  });

  const { liveQuery, setLiveQuery, resetSignal } = useShellSearch();
  const userIsAdmin = isAdmin(session.role);

  // Support deep links like /?section=...&article=...
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const sp = new URLSearchParams(window.location.search);
    const secParam = sp.get("section");
    const artParam = sp.get("article");
    if (!secParam && !artParam) return undefined;

    const timer = window.setTimeout(() => {
      if (secParam && compendium.sections.some((s) => s.id === secParam)) {
        setActiveSectionId(secParam);
      }
      if (artParam) {
        setOpenItems((prev) => ({ ...prev, [artParam]: true }));
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [compendium.sections]);

  // Reset to Dashboard when floating Home button is clicked
  useEffect(() => {
    if (resetSignal > 0) {
      const t = window.setTimeout(() => {
        setActiveSectionId(null);
      }, 0);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [resetSignal]);

  // Precompute plain-text search index across all compendium sections
  const searchableRows = useMemo(() => {
    const rows: Array<{
      section: CompendiumSection;
      article: CompendiumArticle;
      searchText: string;
    }> = [];
    for (const sec of compendium.sections) {
      for (const art of sec.entries) {
        rows.push({
          section: sec,
          article: art,
          searchText: `${art.title} ${stripHtmlToText(art.body)}`.toLowerCase(),
        });
      }
    }
    return rows;
  }, [compendium.sections]);

  const trimmedQuery = liveQuery.trim().toLowerCase();
  const isSearching = Boolean(trimmedQuery);

  const activeSection = useMemo(
    () =>
      activeSectionId
        ? compendium.sections.find((s) => s.id === activeSectionId) ?? null
        : null,
    [compendium.sections, activeSectionId]
  );

  const visibleRows = useMemo(() => {
    if (isSearching) {
      return searchableRows.filter((row) =>
        row.searchText.includes(trimmedQuery)
      );
    }
    if (activeSection) {
      return activeSection.entries.map((article) => ({
        section: activeSection,
        article,
      }));
    }
    return [];
  }, [isSearching, searchableRows, trimmedQuery, activeSection]);

  const activeAccentColor = isSearching
    ? "#2f6b45"
    : activeSection?.color ?? "#2f6b45";

  const selectSection = (secId: string | null) => {
    setActiveSectionId(secId);
    if (liveQuery) setLiveQuery("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const showDashboard = activeSection === null && !isSearching;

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

          {compendium.sections.map((sec) => {
            const current = activeSection?.id === sec.id && !isSearching;
            return (
              <button
                key={sec.id}
                type="button"
                className="pa-nav-btn"
                style={{ "--c": sec.color } as React.CSSProperties}
                aria-current={current ? "true" : undefined}
                onClick={() => selectSection(sec.id)}
              >
                {sec.name} ({sec.entries.length})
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
              {compendium.sections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  className="pa-section-card"
                  style={{ "--c": sec.color } as React.CSSProperties}
                  onClick={() => selectSection(sec.id)}
                >
                  <span className="pa-tw">
                    <span className={`pa-thumb ${sec.cssClass || "i-dra"}`} />
                    <span className="pa-num">{sec.entries.length}</span>
                  </span>
                  <span className="pa-nm">{sec.name}</span>
                  <span className="pa-sub">
                    {sec.entries.length === 1 ? "topic" : "topics"}
                  </span>
                </button>
              ))}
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
                  : `hero-bar ${activeSection?.cssClass ?? "i-dra"}`
              }`}
            >
              <h2>
                {isSearching
                  ? `Search results (${visibleRows.length})`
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

              {!isSearching && userIsAdmin && activeSection && (
                <Link
                  href={`/admin?section=${encodeURIComponent(activeSection.id)}`}
                  className="pa-pill-btn text-xs"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>Manage Section</span>
                </Link>
              )}
            </div>

            {/* Expandable Entries List (exact zip <details> accordion UX) */}
            {visibleRows.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--card)] p-10 text-center space-y-3">
                <p className="text-sm text-[var(--muted)] italic">
                  {isSearching
                    ? "Nothing matches. Try another word."
                    : "No topics here yet."}
                </p>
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
            ) : (
              <div>
                {visibleRows.map(({ section, article }) => {
                  const isOpen = Boolean(openItems[article.id]);
                  return (
                    <details
                      key={article.id}
                      open={isOpen}
                      onToggle={(e) => {
                        const nextOpen = (e.currentTarget as HTMLDetailsElement)
                          .open;
                        setOpenItems((prev) => ({
                          ...prev,
                          [article.id]: nextOpen,
                        }));
                      }}
                      className="pa-details"
                      style={{ "--c": section.color } as React.CSSProperties}
                    >
                      <summary>
                        <div className="flex flex-wrap items-baseline justify-between gap-2 flex-1 min-w-0">
                          <span className="font-serif text-[var(--ink)]">
                            {article.title}
                          </span>
                          {isSearching && (
                            <span
                              className="rounded-full px-2.5 py-0.5 text-[10px] font-sans font-semibold text-white shrink-0"
                              style={{ backgroundColor: section.color }}
                            >
                              {section.name}
                            </span>
                          )}
                        </div>
                      </summary>

                      {isOpen && (
                        <div className="pa-body">
                          <LazySanitizedHtml html={article.body} />

                          {userIsAdmin && (
                            <div className="mt-5 pt-3 border-t border-[var(--line)] flex justify-end">
                              <Link
                                href={`/admin?section=${encodeURIComponent(
                                  section.id
                                )}&article=${encodeURIComponent(article.id)}`}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--ink)] transition-colors"
                              >
                                <PenLine className="w-3.5 h-3.5" />
                                <span>Edit Article</span>
                              </Link>
                            </div>
                          )}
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
