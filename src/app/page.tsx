import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { getUserBookmarkIds, listEntries } from "@/lib/repository";
import { buildHerbIndex } from "@/lib/herb-index";
import { SiteShell } from "@/components/SiteShell";
import { ClinicalLedgerClient } from "@/components/ClinicalLedgerClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [session, { entries, source }] = await Promise.all([
    getServerSessionState(),
    listEntries({ includeNonPublished: false }),
  ]);
  const bookmarkedIds = await getUserBookmarkIds(session.user?.id ?? null);
  const herbs = buildHerbIndex(entries);

  return (
    <SiteShell session={session} entriesForSearch={entries}>
      <ClinicalLedgerClient
        entries={entries}
        bookmarkedIds={bookmarkedIds}
        session={session}
        herbCount={herbs.length}
        dbSource={source}
      />
    </SiteShell>
  );
}
