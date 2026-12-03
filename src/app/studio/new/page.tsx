import Link from "next/link";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { listEntries } from "@/lib/repository";
import { canCreateEntry } from "@/lib/types";
import { SiteShell } from "@/components/SiteShell";
import { EntryEditorClient } from "@/components/EntryEditorClient";

export const dynamic = "force-dynamic";

export default async function NewEntryPage() {
  const session = await getServerSessionState();
  const { entries } = await listEntries({ includeNonPublished: false });

  if (!canCreateEntry(session.role)) {
    return (
      <SiteShell session={session} entriesForSearch={entries}>
        <div className="max-w-lg mx-auto rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-8 text-center space-y-4">
          <Lock className="w-8 h-8 text-[var(--brick)] mx-auto" />
          <h2 className="font-serif text-2xl font-semibold">
            Editor Role Required
          </h2>
          <p className="text-sm text-[var(--ink-soft)]">
            Only <strong>Editor</strong> and <strong>Admin</strong> accounts can create new clinical protocols.
          </p>
          <Link
            href="/studio"
            className="inline-block rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-5 py-2 text-sm font-medium"
          >
            Back to Studio
          </Link>
        </div>
      </SiteShell>
    );
  }

  return (
    <SiteShell session={session} entriesForSearch={entries}>
      <EntryEditorClient initialEntry={null} session={session} />
    </SiteShell>
  );
}
