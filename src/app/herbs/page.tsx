import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { listEntries } from "@/lib/repository";
import { buildHerbIndex } from "@/lib/herb-index";
import { SiteShell } from "@/components/SiteShell";
import { MateriaMedicaClient } from "@/components/MateriaMedicaClient";

export const dynamic = "force-dynamic";

export default async function HerbsPage() {
  const [session, { entries }] = await Promise.all([
    getServerSessionState(),
    listEntries({ includeNonPublished: false }),
  ]);
  const herbs = buildHerbIndex(entries);

  return (
    <SiteShell session={session} entriesForSearch={entries}>
      <MateriaMedicaClient herbs={herbs} />
    </SiteShell>
  );
}
