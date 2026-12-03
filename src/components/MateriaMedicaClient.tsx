"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Sprout, ArrowRight } from "lucide-react";
import { HerbReference } from "@/lib/herb-index";

interface MateriaMedicaClientProps {
  herbs: HerbReference[];
}

export function MateriaMedicaClient({ herbs }: MateriaMedicaClientProps) {
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<string>("All");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return herbs.filter((h) => {
      if (kindFilter !== "All" && h.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        h.name.toLowerCase().includes(q) ||
        h.botanicalOrCommon.toLowerCase().includes(q) ||
        h.primaryActions.toLowerCase().includes(q) ||
        h.entries.some((e) => e.title.toLowerCase().includes(q))
      );
    });
  }, [herbs, query, kindFilter]);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--sage)]/35 bg-[#EFF2E6] px-3 py-1 text-xs font-medium text-[var(--sage-deep)]">
          <Sprout className="w-3.5 h-3.5" />
          <span>Cross-Referenced Botanical Index</span>
        </div>
        <h2 className="font-serif text-2xl sm:text-3xl font-semibold">
          Pashu Materia Medica
        </h2>
        <p className="text-sm text-[var(--ink-soft)] max-w-2xl">
          Single herbs, classical polyherbal formulations, and farm-accessible preparations indexed directly to the clinical protocols in this compendium.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {["All", "Single Herb", "Polyherbal Formulation", "Mineral / Vehicle"].map(
            (k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  kindFilter === k
                    ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                    : "border border-[var(--line-strong)] bg-[var(--paper-raised)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                {k}
              </button>
            )
          )}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[var(--ink-soft)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search herb, botanical name, action..."
            className="w-full rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] pl-9 pr-4 py-1.5 text-sm focus:border-[var(--sage)] focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((herb) => (
          <div
            key={herb.name}
            className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-5 flex flex-col justify-between gap-4 hover:border-[var(--line-strong)] transition-colors"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-[var(--ink)]">
                    {herb.name}
                  </h3>
                  <p className="text-xs italic text-[var(--ochre)]">
                    {herb.botanicalOrCommon}
                  </p>
                </div>
                <span className="rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-soft)] shrink-0">
                  {herb.kind}
                </span>
              </div>
              <p className="text-sm text-[var(--ink-soft)] leading-relaxed">
                {herb.primaryActions}
              </p>
            </div>

            <div className="pt-3 border-t border-[var(--line)] space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
                Referenced in protocols
              </div>
              <div className="flex flex-wrap gap-1.5">
                {herb.entries.map((e) => (
                  <Link
                    key={e.slug}
                    href={`/entries/${e.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1 text-xs font-medium text-[var(--ink)] hover:border-[var(--sage-deep)] hover:bg-[#EFF2E6] transition-colors"
                  >
                    <span>{e.icon}</span>
                    <span>{e.title}</span>
                    <ArrowRight className="w-3 h-3 opacity-50" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
