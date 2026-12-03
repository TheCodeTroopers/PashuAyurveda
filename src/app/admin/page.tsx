import Link from "next/link";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import {
  listAllProfiles,
  listAuditLogs,
  listEntries,
  listSourceDocuments,
} from "@/lib/repository";
import { canManageUsers } from "@/lib/types";
import { SiteShell } from "@/components/SiteShell";
import { AdminConsoleClient } from "@/components/AdminConsoleClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await getServerSessionState();
  const { entries: publicEntries } = await listEntries({ includeNonPublished: false });

  if (!canManageUsers(session.role)) {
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
            Your current role is <strong className="capitalize">{session.role}</strong>. Only{" "}
            <strong>Admin</strong> accounts can manage user RBAC roles, database backups, and audit logs.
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

  const [{ entries: allEntries, dbEmpty }, profiles, auditLogs, sourceDocuments] =
    await Promise.all([
      listEntries({ includeNonPublished: true }),
      listAllProfiles(),
      listAuditLogs(40),
      listSourceDocuments(100),
    ]);

  return (
    <SiteShell session={session} entriesForSearch={publicEntries}>
      <AdminConsoleClient
        session={session}
        profiles={profiles}
        entries={allEntries}
        auditLogs={auditLogs}
        sourceDocuments={sourceDocuments}
        dbEmpty={dbEmpty}
      />
    </SiteShell>
  );
}
