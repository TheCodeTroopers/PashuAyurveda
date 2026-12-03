import Link from "next/link";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { listEntries } from "@/lib/repository";
import { canAccessStudio } from "@/lib/types";
import { SiteShell } from "@/components/SiteShell";
import { StudioDashboardClient } from "@/components/StudioDashboardClient";

export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const session = await getServerSessionState();
  const { entries: publicEntries } = await listEntries({ includeNonPublished: false });

  if (!canAccessStudio(session.role)) {
    return (
      <SiteShell session={session} entriesForSearch={publicEntries}>
        <div className="max-w-lg mx-auto rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] mx-auto flex items-center justify-center">
            <Lock className="w-5 h-5 text-[var(--brick)]" />
          </div>
          <h2 className="font-serif text-2xl font-semibold">
            Editorial Access Required
          </h2>
          <p className="text-sm text-[var(--ink-soft)] leading-relaxed">
            Your current role is <strong className="capitalize">{session.role}</strong>. Only{" "}
            <strong>Editor</strong>, <strong>Reviewer</strong>, and{" "}
            <strong>Admin</strong> roles can access the Editorial Studio.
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

  const { entries: allEntries } = await listEntries({ includeNonPublished: true });

  return (
    <SiteShell session={session} entriesForSearch={publicEntries}>
      <StudioDashboardClient entries={allEntries} session={session} />
    </SiteShell>
  );
}
