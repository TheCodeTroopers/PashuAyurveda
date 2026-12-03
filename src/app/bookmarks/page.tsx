import Link from "next/link";
import { Bookmark, ArrowRight } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { getUserBookmarkIds, listEntries } from "@/lib/repository";
import { SiteShell } from "@/components/SiteShell";

export const dynamic = "force-dynamic";

export default async function BookmarksPage() {
  const session = await getServerSessionState();
  const { entries } = await listEntries({ includeNonPublished: false });
  const bookmarkIds = await getUserBookmarkIds(session.user?.id ?? null);
  const savedEntries = entries.filter((e) => bookmarkIds.includes(e.id));

  return (
    <SiteShell session={session} entriesForSearch={entries}>
      <div className="space-y-6">
        <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ochre)]">
            <Bookmark className="w-3.5 h-3.5" />
            <span>Personal Field Kit</span>
          </div>
          <h2 className="font-serif text-2xl font-semibold">Saved Protocols</h2>
          <p className="text-sm text-[var(--ink-soft)]">
            Quick access to clinical monographs you have bookmarked for field reference.
          </p>
        </div>

        {!session.configured ? (
          <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper-raised)]/70 p-8 text-center space-y-2">
            <p className="text-sm text-[var(--ink-soft)]">
              Personal bookmarks persist in Supabase Postgres. Configure{" "}
              <code className="font-mono text-xs bg-[var(--paper-subtle)] px-1.5 py-0.5 rounded">
                .env.local
              </code>{" "}
              and sign in to save protocols across devices.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-4 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)]"
            >
              Browse Clinical Ledger
            </Link>
          </div>
        ) : !session.user ? (
          <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper-raised)]/70 p-8 text-center text-sm text-[var(--ink-soft)]">
            Sign in using the top-right account button to view and manage your saved protocols.
          </div>
        ) : savedEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--paper-raised)]/70 p-10 text-center space-y-3">
            <p className="text-sm text-[var(--ink-soft)] italic">
              You haven&apos;t saved any clinical protocols yet.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-4 py-2 text-xs font-medium"
            >
              Explore Clinical Ledger
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {savedEntries.map((entry) => (
              <Link
                key={entry.id}
                href={`/entries/${entry.slug}`}
                className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-5 flex items-center justify-between gap-4 hover:border-[var(--line-strong)] transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-11 h-11 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] flex items-center justify-center text-2xl shrink-0">
                    {entry.icon}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-serif text-lg font-semibold truncate">
                      {entry.title}
                    </h3>
                    <p className="text-xs text-[var(--ink-soft)] truncate">
                      {entry.summary}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </SiteShell>
  );
}
