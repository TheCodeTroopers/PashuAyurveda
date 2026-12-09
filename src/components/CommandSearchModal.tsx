"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, X, Sprout } from "lucide-react";
import { ClinicalEntry } from "@/lib/types";
import { stripHtmlToText } from "@/lib/sanitize";

interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
  entries: ClinicalEntry[];
}

export function CommandSearchModal({
  open,
  onClose,
  entries,
}: CommandSearchModalProps) {
  const [query, setQuery] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 8);
    return entries
      .map((entry) => {
        const hayTitle = `${entry.title} ${entry.sanskrit_name}`.toLowerCase();
        const haySummary = entry.summary.toLowerCase();
        const matchedSection = entry.sections.find(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            stripHtmlToText(s.html).toLowerCase().includes(q)
        );
        const doshaMatch = entry.dosha_tags.some((d) =>
          d.toLowerCase().includes(q)
        );

        let score = 0;
        if (hayTitle.includes(q)) score += 3;
        if (haySummary.includes(q)) score += 2;
        if (doshaMatch) score += 2;
        if (matchedSection) score += 1;

        return { entry, score, matchedSection };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [entries, query]);

  if (!open) return null;

  const navigateTo = (slug: string) => {
    onClose();
    setQuery("");
    if (slug.includes("::")) {
      const [sectionId, articleId] = slug.split("::");
      router.push(
        `/?section=${encodeURIComponent(sectionId)}&article=${encodeURIComponent(articleId)}`
      );
      return;
    }
    router.push(`/entries/${slug}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#241B12]/50 backdrop-blur-[2px] p-4 sm:pt-20 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--line)] bg-[var(--paper-subtle)]/40">
          <Search className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search diseases, Sanskrit terms, herbs (Hingu, Haridra, Kutaja), doshas..."
            className="w-full bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-soft)]/70 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--ink-soft)] hover:bg-[var(--paper-subtle)]"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-[var(--line)]">
          {results.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--ink-soft)] italic">
              No clinical protocols or formulations matched &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((item) => {
              const entry = "entry" in item ? item.entry : item;
              const matchedSection =
                "matchedSection" in item ? item.matchedSection : undefined;

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => navigateTo(entry.slug)}
                  className="w-full text-left px-5 py-3.5 flex items-center gap-3.5 hover:bg-[var(--paper-subtle)]/55 transition-colors group"
                >
                  <span className="w-9 h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] flex items-center justify-center text-lg shrink-0">
                    {entry.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-serif font-semibold text-sm text-[var(--ink)]">
                        {entry.title}
                      </span>
                      {entry.sanskrit_name && (
                        <span className="text-[11px] text-[var(--ochre)] font-medium">
                          {entry.sanskrit_name}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--ink-soft)] truncate mt-0.5">
                      {matchedSection
                        ? `Matched section: "${matchedSection.title}"`
                        : entry.summary}
                    </p>
                  </div>
                  <span className="text-[11px] rounded-full border border-[var(--line-strong)] px-2 py-0.5 text-[var(--ink-soft)] shrink-0">
                    {entry.category}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[var(--ink-soft)] opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--line)] bg-[var(--paper-subtle)]/35 text-[11px] text-[var(--ink-soft)]">
          <span className="inline-flex items-center gap-1.5">
            <Sprout className="w-3.5 h-3.5 text-[var(--sage-deep)]" />
            Searches titles, Sanskrit correlations, herbs, and dosage tables
          </span>
          <span className="font-mono">ESC to close</span>
        </div>
      </div>
    </div>
  );
}
