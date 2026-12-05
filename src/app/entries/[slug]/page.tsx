import { notFound } from "next/navigation";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import {
  getEntryBySlug,
  getEntrySourcesByEntryId,
  getUserBookmarkIds,
  listEntries,
} from "@/lib/repository";
import { canAccessStudio } from "@/lib/types";
import { SiteShell } from "@/components/SiteShell";
import { EntryDetailClient } from "@/components/EntryDetailClient";

export const dynamic = "force-dynamic";

export default async function EntryDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const session = await getServerSessionState();
  const { entry } = await getEntryBySlug(slug);

  if (!entry) {
    notFound();
  }

  // Enforce RBAC visibility for non-published entries
  if (
    entry.status !== "published" &&
    !canAccessStudio(session.role) &&
    entry.author_id !== session.user?.id
  ) {
    notFound();
  }

  const [{ entries }, bookmarkedIds, entrySources] = await Promise.all([
    listEntries({ includeNonPublished: false }),
    getUserBookmarkIds(session.user?.id ?? null),
    getEntrySourcesByEntryId(entry.id),
  ]);

  return (
    <SiteShell session={session} entriesForSearch={entries}>
      <EntryDetailClient
        entry={entry}
        session={session}
        initiallyBookmarked={bookmarkedIds.includes(entry.id)}
        entrySources={entrySources}
      />
    </SiteShell>
  );
}
