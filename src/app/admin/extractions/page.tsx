import Link from "next/link";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { listEntries, listSourceDocuments } from "@/lib/repository";
import { isAdmin } from "@/lib/types";
import { loadExtractionViewerInitialData } from "@/lib/extraction-viewer-server";
import { SiteShell } from "@/components/SiteShell";
import { ExtractionResultsViewerClient } from "@/components/ExtractionResultsViewerClient";

export const dynamic = "force-dynamic";

export default async function AdminExtractionsPage({
  searchParams,
}: {
  searchParams: Promise<{ doc?: string }>;
}) {
  const session = await getServerSessionState();
  const { entries: publicEntries } = await listEntries({
    includeNonPublished: false,
  });

  if (!isAdmin(session.role) || session.isDemoPreview) {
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
            <strong>Admin</strong> accounts can inspect AI extraction jobs and
            staged proposals.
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

  const params = await searchParams;
  const sourceDocuments = await listSourceDocuments(100);
  const viewerData = await loadExtractionViewerInitialData(
    session.configured,
    sourceDocuments,
    params.doc
  );

  return (
    <SiteShell session={session} entriesForSearch={publicEntries}>
      <ExtractionResultsViewerClient
        configured={session.configured}
        documents={sourceDocuments}
        initialJobs={viewerData.recentJobs}
        initialSelectedDocId={viewerData.selectedDocId}
        initialPayload={viewerData.initialPayload}
        initialLoadError={viewerData.initialLoadError}
      />
    </SiteShell>
  );
}
