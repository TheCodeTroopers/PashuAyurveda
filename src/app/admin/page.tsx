import Link from "next/link";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import {
  listAllProfiles,
  listAuditLogs,
  listEntries,
  listSourceDocuments,
} from "@/lib/repository";
import {
  loadExtractionViewerInitialData,
  loadRecentAIJobs,
} from "@/lib/extraction-viewer-server";
import { isAdmin } from "@/lib/types";
import { SiteShell } from "@/components/SiteShell";
import {
  AdminConsoleClient,
  type AdminTabKey,
} from "@/components/AdminConsoleClient";

export const dynamic = "force-dynamic";

const VALID_TABS = new Set<AdminTabKey>([
  "overview",
  "documents",
  "extractions",
  "review",
  "repository",
  "access",
]);

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; doc?: string }>;
}) {
  const session = await getServerSessionState();

  if (!isAdmin(session.role)) {
    const { entries: publicEntries } = await listEntries({
      includeNonPublished: false,
    });
    return (
      <SiteShell session={session} entriesForSearch={publicEntries}>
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
            <strong>Admin</strong> accounts can manage Drive uploads,
            extraction, knowledge review, and published repository entries.
          </p>
          <Link
            href="/"
            className="inline-block rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-5 py-2 text-sm font-medium"
          >
            Return to Clinical Ledger
          </Link>
        </div>
      </SiteShell>
    );
  }

  const sp = await searchParams;
  const initialTab: AdminTabKey =
    sp.tab && VALID_TABS.has(sp.tab as AdminTabKey)
      ? (sp.tab as AdminTabKey)
      : "overview";
  const shouldPreloadExtractionPayload =
    initialTab === "extractions" || Boolean(sp.doc);

  const [
    { entries: allEntries, dbEmpty },
    profiles,
    auditLogs,
    sourceDocuments,
    recentJobsResult,
  ] = await Promise.all([
    listEntries({ includeNonPublished: true }),
    listAllProfiles(),
    listAuditLogs(40),
    listSourceDocuments(250),
    loadRecentAIJobs(session.configured),
  ]);

  const publicEntries = allEntries.filter((e) => e.status === "published");

  const viewerData = await loadExtractionViewerInitialData(
    session.configured,
    sourceDocuments,
    sp.doc,
    {
      deferPayload: !shouldPreloadExtractionPayload,
      preloadedRecentJobs: recentJobsResult,
    }
  );

  return (
    <SiteShell session={session} entriesForSearch={publicEntries}>
      <AdminConsoleClient
        session={session}
        profiles={profiles}
        entries={allEntries}
        auditLogs={auditLogs}
        sourceDocuments={sourceDocuments}
        dbEmpty={dbEmpty}
        initialTab={initialTab}
        extractionViewerData={viewerData}
      />
    </SiteShell>
  );
}
