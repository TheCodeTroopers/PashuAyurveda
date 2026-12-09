import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { getCompendiumData } from "@/lib/compendium-store";
import { SiteShell } from "@/components/SiteShell";
import { ClinicalLedgerClient } from "@/components/ClinicalLedgerClient";
import type { ClinicalEntry } from "@/lib/types";
import { stripHtmlToText } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [session, compendium] = await Promise.all([
    getServerSessionState(),
    getCompendiumData(),
  ]);

  // Lightweight search index for CommandSearchModal (⌘K) derived strictly from compendium
  const entriesForSearch: ClinicalEntry[] = compendium.sections.flatMap(
    (sec) =>
      sec.entries.map((art) => ({
        id: art.id,
        slug: `${sec.id}::${art.id}`,
        category: "Fundamentals",
        icon: "📜",
        title: art.title,
        sanskrit_name: sec.name,
        dosha_tags: [],
        species_tags: [],
        summary: stripHtmlToText(art.body).slice(0, 180),
        sections: [{ title: art.title, html: art.body }],
        images: [],
        status: "published",
        review_note: "",
        author_id: null,
        author_name: "Pashu Ayurveda Prabodhana",
        reviewed_by: null,
        published_at: compendium.updatedAt,
        sort_order: 0,
        created_at: compendium.updatedAt,
        updated_at: compendium.updatedAt,
      }))
  );

  return (
    <SiteShell session={session} entriesForSearch={entriesForSearch}>
      <ClinicalLedgerClient compendium={compendium} session={session} />
    </SiteShell>
  );
}
