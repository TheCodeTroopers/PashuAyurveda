import Link from "next/link";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { listAllProfiles, listAuditLogs } from "@/lib/repository";
import { getCompendiumData } from "@/lib/compendium-store";
import { isAdmin, type ClinicalEntry } from "@/lib/types";
import { stripHtmlToText } from "@/lib/sanitize";
import { SiteShell } from "@/components/SiteShell";
import {
  AdminConsoleClient,
  type AdminTabKey,
} from "@/components/AdminConsoleClient";

export const dynamic = "force-dynamic";

const VALID_TABS = new Set<AdminTabKey>(["articles", "overview", "access"]);

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; section?: string; article?: string }>;
}) {
  const [session, compendium] = await Promise.all([
    getServerSessionState(),
    getCompendiumData(),
  ]);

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

  if (!isAdmin(session.role)) {
    return (
      <SiteShell session={session} entriesForSearch={entriesForSearch}>
        <div className="max-w-lg mx-auto rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] mx-auto flex items-center justify-center">
            <Lock className="w-5 h-5 text-[var(--brick)]" />
          </div>
          <h2 className="font-serif text-2xl font-semibold">
            Administrator Access Required
          </h2>
          <p className="text-sm text-[var(--ink-soft)] leading-relaxed">
            Your current role is{" "}
            <strong className="capitalize">{session.role}</strong>. Only{" "}
            <strong>Admin</strong> accounts can manage compendium sections,
            articles, and images.
          </p>
          <Link
            href="/"
            className="inline-block rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-5 py-2 text-sm font-medium"
          >
            Return to Pashu Ayurveda
          </Link>
        </div>
      </SiteShell>
    );
  }

  const sp = await searchParams;
  const initialTab: AdminTabKey =
    sp.tab && VALID_TABS.has(sp.tab as AdminTabKey)
      ? (sp.tab as AdminTabKey)
      : "articles";

  const [profiles, auditLogs] = await Promise.all([
    listAllProfiles(),
    listAuditLogs(40),
  ]);

  return (
    <SiteShell session={session} entriesForSearch={entriesForSearch}>
      <AdminConsoleClient
        session={session}
        compendium={compendium}
        profiles={profiles}
        auditLogs={auditLogs}
        initialTab={initialTab}
        initialSectionId={sp.section}
        initialArticleId={sp.article}
      />
    </SiteShell>
  );
}
