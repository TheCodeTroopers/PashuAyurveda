"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  Printer,
  PenLine,
  CheckCircle2,
  RotateCcw,
  Archive,
  X,
  FileText,
  Quote,
} from "lucide-react";
import {
  AuthSessionState,
  ClinicalEntry,
  PublicEntrySourceCitation,
  STATUS_META,
  canEditEntry,
  canReviewEntry,
} from "@/lib/types";
import { sanitizeClinicalHtml } from "@/lib/sanitize";
import { toggleBookmarkAction, transitionEntryStatusAction } from "@/app/actions";
import { useToast } from "./ToastContext";

interface EntryDetailClientProps {
  entry: ClinicalEntry;
  session: AuthSessionState;
  initiallyBookmarked: boolean;
  entrySources?: PublicEntrySourceCitation[];
}

export function EntryDetailClient({
  entry,
  session,
  initiallyBookmarked,
  entrySources = [],
}: EntryDetailClientProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [bookmarked, setBookmarked] = useState(initiallyBookmarked);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState("");
  const [showRevisionBox, setShowRevisionBox] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const router = useRouter();

  useEffect(() => {
    const headings = entry.sections.map((_, idx) =>
      document.getElementById(`section-${idx}`)
    );
    const onScroll = () => {
      const y = window.scrollY + 140;
      let current = 0;
      headings.forEach((el, idx) => {
        if (el && el.offsetTop <= y) {
          current = idx;
        }
      });
      setActiveIdx(current);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [entry.sections]);

  const handleBookmark = () => {
    if (!session.configured) {
      showToast("Connect Supabase (.env.local) to persist bookmarks.", "info");
      return;
    }
    if (!session.user) {
      showToast("Sign in to save bookmarks.", "info");
      return;
    }
    const next = !bookmarked;
    setBookmarked(next);
    startTransition(async () => {
      const res = await toggleBookmarkAction(entry.id, !next);
      if (!res.ok) {
        setBookmarked(!next);
        showToast(res.message, "error");
      } else {
        showToast(res.message, "success");
        router.refresh();
      }
    });
  };

  const handleStatusChange = (
    status: "published" | "draft" | "archived",
    note?: string
  ) => {
    startTransition(async () => {
      const res = await transitionEntryStatusAction({
        id: entry.id,
        status,
        reviewNote: note,
      });
      if (res.ok) {
        showToast(res.message, "success");
        setShowRevisionBox(false);
        router.refresh();
      } else {
        showToast(res.message, "error");
      }
    });
  };

  const statusMeta = STATUS_META[entry.status];
  const editable = canEditEntry(session.role, entry);
  const reviewable = canReviewEntry(session.role);

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-4 py-1.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to ledger</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3.5 py-1.5 text-xs sm:text-sm font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Protocol</span>
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={handleBookmark}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
              bookmarked
                ? "border-[var(--ochre)] bg-[#FBF2E4] text-[#8C5416]"
                : "border-[var(--line-strong)] bg-[var(--paper-raised)] text-[var(--ink)] hover:bg-[var(--paper-subtle)]"
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${bookmarked ? "fill-current" : ""}`} />
            <span>{bookmarked ? "Saved" : "Save"}</span>
          </button>

          {editable && (
            <Link
              href={`/studio/${entry.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-4 py-1.5 text-xs sm:text-sm font-medium hover:bg-[var(--sage-deep)] transition-colors"
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>Edit Protocol</span>
            </Link>
          )}
        </div>
      </div>

      {/* Reviewer Banner if non-published or reviewable */}
      {(entry.status !== "published" || entry.review_note) && (
        <div className="no-print rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.label}
              </span>
              <span className="text-xs text-[var(--ink-soft)]">
                Editorial workflow state
              </span>
            </div>
            {entry.review_note && (
              <p className="text-xs text-[#843826] bg-[#FBEFE8] border border-[#A2503C]/30 rounded-lg px-3 py-1.5">
                <strong>Reviewer note:</strong> {entry.review_note}
              </p>
            )}
          </div>

          {reviewable && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {entry.status !== "published" && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleStatusChange("published", "")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-3.5 py-1.5 text-xs font-medium hover:opacity-90"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve &amp; Publish
                </button>
              )}
              <button
                type="button"
                disabled={isPending}
                onClick={() => setShowRevisionBox((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ochre)] bg-[#FBF2E4] text-[#8C5416] px-3.5 py-1.5 text-xs font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Request Revision
              </button>
              {entry.status !== "archived" && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleStatusChange("archived")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink-soft)] px-3 py-1.5 text-xs font-medium hover:text-[var(--brick)]"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Archive
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {showRevisionBox && reviewable && (
        <div className="no-print rounded-2xl border border-[var(--ochre)] bg-[#FBF2E4]/70 p-4 space-y-3">
          <label className="block text-xs font-semibold text-[#8C5416]">
            Clinical Revision Feedback (returns entry to Draft)
          </label>
          <textarea
            value={revisionNote}
            onChange={(e) => setRevisionNote(e.target.value)}
            rows={2}
            placeholder="Specify dosage corrections, contraindication warnings, or missing citations..."
            className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-3 text-sm focus:border-[var(--ochre)] focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRevisionBox(false)}
              className="rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-1.5 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleStatusChange("draft", revisionNote)}
              className="rounded-lg bg-[var(--ochre)] text-white px-3.5 py-1.5 text-xs font-medium"
            >
              Return to Draft with Note
            </button>
          </div>
        </div>
      )}

      {/* Two-Column Monograph Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-8 items-start">
        {/* Sticky Sidebar TOC */}
        <aside className="no-print hidden lg:block sticky top-24 space-y-4">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-4 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
              Protocol Sections
            </div>
            <nav className="space-y-1">
              {entry.sections.map((sec, idx) => (
                <a
                  key={idx}
                  href={`#section-${idx}`}
                  className={`block rounded-lg px-2.5 py-1.5 text-xs leading-snug transition-colors ${
                    activeIdx === idx
                      ? "bg-[var(--paper-subtle)] font-semibold text-[var(--ink)] border-l-2 border-[var(--ochre)]"
                      : "text-[var(--ink-soft)] hover:text-[var(--ink)] hover:bg-[var(--paper)]"
                  }`}
                >
                  {sec.title}
                </a>
              ))}
            </nav>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-4 space-y-3 text-xs">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-soft)] mb-1.5">
                Dosha / Pathophysiology
              </div>
              <div className="flex flex-wrap gap-1">
                {entry.dosha_tags.length ? (
                  entry.dosha_tags.map((d) => (
                    <span
                      key={d}
                      className="rounded-full border border-[#6E7A4C]/35 bg-[#EFF2E6] px-2 py-0.5 text-[11px] text-[#43502D]"
                    >
                      {d}
                    </span>
                  ))
                ) : (
                  <span className="text-[var(--ink-soft)] italic">General</span>
                )}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-soft)] mb-1.5">
                Target Species
              </div>
              <div className="flex flex-wrap gap-1">
                {entry.species_tags.map((s) => (
                  <span
                    key={s}
                    className="rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2 py-0.5 text-[11px] text-[var(--ink)]"
                  >
                    {s}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* Main Clinical Monograph */}
        <article className="print-full rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 sm:p-9 shadow-xs">
          <header className="pb-6 border-b border-[var(--line-strong)] space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[var(--ochre)] bg-[#FBF2E4] px-3 py-0.5 text-xs font-medium text-[#8C5416]">
                {entry.category}
              </span>
              {entry.sanskrit_name && (
                <span className="text-xs font-medium text-[var(--sage-deep)]">
                  {entry.sanskrit_name}
                </span>
              )}
              <span
                className={`ml-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusMeta.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.label}
              </span>
            </div>

            <h1 className="font-serif text-2xl sm:text-4xl font-semibold tracking-tight text-[var(--ink)] flex items-center gap-3">
              <span className="text-3xl sm:text-4xl">{entry.icon}</span>
              <span>{entry.title}</span>
            </h1>

            {entry.summary && (
              <p className="text-base text-[var(--ink-soft)] leading-relaxed max-w-3xl">
                {entry.summary}
              </p>
            )}
          </header>

          <div className="divide-y divide-[var(--line)]">
            {entry.sections.map((sec, idx) => (
              <section
                key={idx}
                id={`section-${idx}`}
                className="section-block py-7 scroll-mt-24"
              >
                <h2 className="font-serif text-xl font-semibold text-[var(--ink)] mb-3.5">
                  {sec.title}
                </h2>
                <div
                  className="clinical-prose"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeClinicalHtml(sec.html),
                  }}
                />
                {Array.isArray(sec.sources) && sec.sources.length > 0 && (
                  <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--paper)]/80 px-3.5 py-2.5 space-y-1.5 text-xs">
                    <div className="font-semibold uppercase tracking-wider text-[10px] text-[var(--ink-soft)] flex items-center gap-1.5">
                      <FileText className="w-3 h-3 text-[var(--sage-deep)]" />
                      <span>Section Source Provenance</span>
                    </div>
                    {sec.sources.map((src, sIdx) => (
                      <div key={sIdx} className="space-y-1 text-[var(--ink-soft)]">
                        <div className="font-medium text-[var(--ink)]">
                          {src.document_title || "Verified Source Document"}
                          {src.page_range
                            ? ` · ${src.page_range}`
                            : src.page_numbers && src.page_numbers.length > 0
                            ? ` · p. ${src.page_numbers.join(", ")}`
                            : ""}
                        </div>
                        {src.excerpt && (
                          <p className="italic flex items-start gap-1.5 text-[11px] text-[var(--ink-soft)]">
                            <Quote className="w-3 h-3 shrink-0 mt-0.5 text-[var(--ochre)]" />
                            <span>&ldquo;{src.excerpt}&rdquo;</span>
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>

          {entry.images.length > 0 && (
            <section className="section-block pt-7 border-t border-[var(--line)] space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[var(--ink)]">
                Clinical Photographs
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {entry.images.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setLightboxUrl(img.url)}
                    className="group rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-1.5 text-left overflow-hidden hover:border-[var(--ink)] transition-colors"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt={img.caption || `${entry.title} clinical photo ${i + 1}`}
                      className="w-full h-36 object-cover rounded-lg group-hover:scale-[1.02] transition-transform"
                    />
                    {img.caption && (
                      <p className="text-[11px] text-[var(--ink-soft)] pt-1.5 px-1 truncate">
                        {img.caption}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          {entrySources.length > 0 && (
            <section className="section-block pt-7 mt-7 border-t border-[var(--line)] space-y-3">
              <h2 className="font-serif text-xl font-semibold text-[var(--ink)] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[var(--sage-deep)]" />
                <span>Verified Source Documents &amp; Citations</span>
              </h2>
              <div className="space-y-2.5">
                {entrySources.map((src) => (
                  <div
                    key={src.id}
                    className="rounded-xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-[var(--ink)]">
                        {src.document_filename}
                      </span>
                      <span className="rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2 py-0.5 text-[10px] font-medium capitalize text-[var(--ink-soft)]">
                        {src.relationship_type.replace(/_/g, " ")}
                      </span>
                    </div>
                    {src.page_range_label && (
                      <div className="text-[11px] text-[var(--ochre)] font-medium">
                        {src.page_range_label}
                      </div>
                    )}
                    {src.verified_at && (
                      <p className="text-[11px] text-[var(--ink-soft)]">
                        Verified on {new Date(src.verified_at).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <footer className="mt-8 pt-5 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-soft)] italic">
            <span>Compiled / added by {entry.author_name || "Dr. Ravi Bhat"}</span>
            <span>
              Last updated {new Date(entry.updated_at).toLocaleDateString()}
            </span>
          </footer>
        </article>
      </div>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 rounded-full bg-white/90 p-2 text-black"
            aria-label="Close photo"
          >
            <X className="w-5 h-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt="Clinical enlargement"
            className="max-h-[85vh] max-w-[92vw] rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
