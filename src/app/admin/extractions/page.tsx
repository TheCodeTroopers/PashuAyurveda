import Link from "next/link";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { createServiceRoleSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listEntries, listSourceDocuments } from "@/lib/repository";
import {
  canManageUsers,
  type AIExtractionJob,
  type StagedEntry,
} from "@/lib/types";
import { SiteShell } from "@/components/SiteShell";
import {
  ExtractionResultsViewerClient,
  type ProposalsApiResponse,
} from "@/components/ExtractionResultsViewerClient";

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

  if (!canManageUsers(session.role) || session.isDemoPreview) {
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
            <strong>Admin</strong> accounts can inspect Stage 5A AI extraction
            jobs and staged proposals.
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
  const selectedDocId = params.doc ?? sourceDocuments[0]?.id ?? null;

  let recentJobs: AIExtractionJob[] = [];
  let initialPayload: ProposalsApiResponse | null = null;
  let initialLoadError: string | null = null;

  if (session.configured) {
    const db =
      createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());
    if (db) {
      const { data, error } = await db
        .from("ai_extraction_jobs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) {
        initialLoadError = error.message;
      } else {
        recentJobs = (data ?? []) as AIExtractionJob[];
      }

      const selectedDoc = sourceDocuments.find((d) => d.id === selectedDocId);
      if (selectedDoc) {
        const [{ data: docJobs }, { data: proposals, error: propErr }] =
          await Promise.all([
            db
              .from("ai_extraction_jobs")
              .select("*")
              .eq("source_document_id", selectedDoc.id)
              .order("created_at", { ascending: false })
              .limit(20),
            db
              .from("staged_entries")
              .select("*")
              .eq("source_document_id", selectedDoc.id)
              .order("created_at", { ascending: true })
              .limit(500),
          ]);

        if (propErr) {
          initialLoadError = propErr.message;
        } else {
          const proposalRows = (proposals ?? []) as StagedEntry[];
          const matchedIds = Array.from(
            new Set(
              proposalRows
                .map((p) => p.matched_entry_id)
                .filter((val): val is string => Boolean(val))
            )
          );

          let matchedEntries: ProposalsApiResponse["matchedEntries"] = {};
          if (matchedIds.length > 0) {
            const { data: entryRows } = await db
              .from("entries")
              .select("id, title, slug, category, status")
              .in("id", matchedIds);
            matchedEntries = Object.fromEntries(
              ((entryRows ?? []) as Array<{
                id: string;
                title: string;
                slug: string;
                category: string;
                status: string;
              }>).map((e) => [e.id, e])
            );
          }

          initialPayload = {
            document: {
              id: selectedDoc.id,
              filename: selectedDoc.filename,
              processing_status: selectedDoc.processing_status,
              page_count: selectedDoc.page_count,
            },
            latestAIJob: ((docJobs ?? []) as AIExtractionJob[])[0] ?? null,
            jobs: (docJobs ?? []) as AIExtractionJob[],
            proposals: proposalRows,
            matchedEntries,
          };
        }
      }
    }
  }

  return (
    <SiteShell session={session} entriesForSearch={publicEntries}>
      <ExtractionResultsViewerClient
        configured={session.configured}
        documents={sourceDocuments}
        initialJobs={recentJobs}
        initialSelectedDocId={selectedDocId}
        initialPayload={initialPayload}
        initialLoadError={initialLoadError}
      />
    </SiteShell>
  );
}
