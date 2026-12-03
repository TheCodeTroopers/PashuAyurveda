import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { getEntryById, listEntries } from "@/lib/repository";
import { canEditEntry } from "@/lib/types";
import { SiteShell } from "@/components/SiteShell";
import { EntryEditorClient } from "@/components/EntryEditorClient";

export const dynamic = "force-dynamic";

export default async function EditEntryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getServerSessionState();
  const entry = await getEntryById(id);

  if (!entry) {
    notFound();
  }

  const { entries } = await listEntries({ includeNonPublished: false });

  if (!canEditEntry(session.role, entry)) {
    return (
      <SiteShell session={session} entriesForSearch={entries}>
        <div className="max-w-lg mx-auto rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-8 text-center space-y-4">
          <Lock className="w-8 h-8 text-[var(--brick)] mx-auto" />
          <h2 className="font-serif text-2xl font-semibold">
            Permission Restricted
          </h2>
          <p className="text-sm text-[var(--ink-soft)]">
            Your role (<strong>{session.role}</strong>) cannot edit this entry in its current{" "}
            <strong>{entry.status}</strong> state.
          </p>
          <Link
            href={`/entries/${entry.slug}`}
            className="inline-block rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-5 py-2 text-sm font-medium"
          >
            View Protocol
          </Link>
        </div>
      </SiteShell>
    );
  }

  return (
    <SiteShell session={session} entriesForSearch={entries}>
      <EntryEditorClient initialEntry={entry} session={session} />
    </SiteShell>
  );
}
