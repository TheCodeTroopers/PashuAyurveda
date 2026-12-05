"use client";

import React, { useRef, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Users,
  Database,
  Download,
  Upload,
  History,
  Check,
  Sparkles,
} from "lucide-react";
import {
  AuditLog,
  AuthSessionState,
  ClinicalEntry,
  ROLE_META,
  SourceDocument,
  UserProfile,
  UserRole,
} from "@/lib/types";
import { DriveImportManager } from "./DriveImportManager";
import {
  importBackupEntriesAction,
  seedDefaultEntriesAction,
  updateUserRoleAction,
} from "@/app/actions";
import { useToast } from "./ToastContext";

interface AdminConsoleClientProps {
  session: AuthSessionState;
  profiles: UserProfile[];
  entries: ClinicalEntry[];
  auditLogs: AuditLog[];
  sourceDocuments: SourceDocument[];
  dbEmpty: boolean;
}

const ROLES: UserRole[] = ["viewer", "editor", "reviewer", "admin"];

export function AdminConsoleClient({
  session,
  profiles,
  entries,
  auditLogs,
  sourceDocuments,
  dbEmpty,
}: AdminConsoleClientProps) {
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();
  const router = useRouter();

  const handleRoleChange = (userId: string, newRole: UserRole) => {
    startTransition(async () => {
      const res = await updateUserRoleAction(userId, newRole);
      showToast(res.message, res.ok ? "success" : "error");
      if (res.ok) router.refresh();
    });
  };

  const handleSeedDefaults = () => {
    startTransition(async () => {
      const res = await seedDefaultEntriesAction();
      showToast(res.message, res.ok ? "success" : "error");
      if (res.ok) router.refresh();
    });
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pashu-ayurveda-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup exported (.json).", "success");
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    startTransition(async () => {
      const res = await importBackupEntriesAction(text);
      showToast(res.message, res.ok ? "success" : "error");
      if (res.ok) router.refresh();
    });
    e.target.value = "";
  };

  return (
    <div className="space-y-7">
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--brick)]">
              <ShieldCheck className="w-4 h-4" />
              <span>Administrator Governance</span>
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold">
              RBAC &amp; Repository Administration
            </h2>
            <p className="text-sm text-[var(--ink-soft)] max-w-2xl">
              Manage clinician access roles, seed or back up the clinical ledger in Supabase Postgres, and inspect system audit history.
            </p>
          </div>
          <Link
            href="/admin/extractions"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)] shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--sage-deep)]" />
            <span>AI Extraction Results Viewer</span>
          </Link>
        </div>
      </div>

      {/* RBAC Matrix */}
      <section className="space-y-3">
        <h3 className="font-serif text-xl font-semibold">
          Role Permission Matrix
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {ROLES.map((r) => {
            const meta = ROLE_META[r];
            return (
              <div
                key={r}
                className="rounded-2xl border border-[var(--line)] bg-[var(--paper-raised)] p-4 space-y-2.5"
              >
                <span
                  className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
                <ul className="space-y-1.5 pt-1">
                  {meta.capabilities.map((cap) => (
                    <li
                      key={cap}
                      className="flex items-start gap-1.5 text-xs text-[var(--ink-soft)]"
                    >
                      <Check className="w-3.5 h-3.5 text-[var(--sage-deep)] shrink-0 mt-0.5" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* Google Drive Document Import */}
      <DriveImportManager
        session={session}
        initialDocuments={sourceDocuments}
      />

      {/* Database Seed & Backup Controls */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-[var(--sage-deep)]" />
          <h3 className="font-serif text-xl font-semibold">
            Database Seeding &amp; JSON Backups
          </h3>
        </div>
        <p className="text-xs sm:text-sm text-[var(--ink-soft)]">
          {dbEmpty
            ? "Your Supabase entries table is currently empty (displaying seeded preview data). Click below to persist the 8 clinical monographs into Postgres."
            : "Export all clinical protocols to JSON or import a backup archive (compatible with legacy Pashu Ayurveda backups)."}
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isPending || !session.configured}
            onClick={handleSeedDefaults}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--sage-deep)] text-white px-4 py-2 text-xs sm:text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            <Database className="w-4 h-4" />
            <span>Seed / Sync Default 8 Entries to Supabase</span>
          </button>

          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--paper-subtle)]"
          >
            <Download className="w-4 h-4" />
            <span>Export Backup (.json)</span>
          </button>

          <button
            type="button"
            disabled={isPending || !session.configured}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--paper-subtle)] disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            <span>Import Backup (.json)</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </section>

      {/* User Role Management */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-[var(--ochre)]" />
          <h3 className="font-serif text-xl font-semibold">
            Registered Clinicians &amp; Users
          </h3>
        </div>

        {!session.configured ? (
          <p className="text-xs text-[var(--ink-soft)] italic">
            Connect Supabase in <code className="font-mono">.env.local</code> to manage live user accounts and database roles.
          </p>
        ) : profiles.length === 0 ? (
          <p className="text-xs text-[var(--ink-soft)] italic">
            No profiles found yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--line-strong)] text-xs uppercase text-[var(--ink-soft)]">
                  <th className="py-2.5 pr-4">Clinician</th>
                  <th className="py-2.5 pr-4">Email</th>
                  <th className="py-2.5 pr-4">Current Role</th>
                  <th className="py-2.5">Assign Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {profiles.map((p) => {
                  const isSelf = p.id === session.user?.id;
                  return (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 font-medium">
                        {p.full_name || "Unnamed User"}
                        {isSelf && (
                          <span className="ml-2 text-[11px] text-[var(--sage-deep)]">
                            (You)
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-[var(--ink-soft)] font-mono">
                        {p.email}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${ROLE_META[p.role].badgeClass}`}
                        >
                          {ROLE_META[p.role].shortLabel}
                        </span>
                      </td>
                      <td className="py-3">
                        <select
                          disabled={isPending}
                          value={p.role}
                          onChange={(e) =>
                            handleRoleChange(p.id, e.target.value as UserRole)
                          }
                          className="rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-xs font-medium focus:border-[var(--sage)] focus:outline-none"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_META[r].label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Audit Log */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-[var(--ink-soft)]" />
          <h3 className="font-serif text-xl font-semibold">
            Recent System Audit Trail
          </h3>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-[var(--ink-soft)] italic">
            {session.configured
              ? "No audit events recorded yet."
              : "Audit logs are recorded in Postgres once Supabase is connected."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--line-strong)] uppercase text-[var(--ink-soft)]">
                  <th className="py-2 pr-4">Timestamp</th>
                  <th className="py-2 pr-4">Actor</th>
                  <th className="py-2 pr-4">Action</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-[var(--ink-soft)]">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4 font-mono">{log.actor_email}</td>
                    <td className="py-2.5 pr-4 font-semibold text-[var(--sage-deep)]">
                      {log.action}
                    </td>
                    <td className="py-2.5 font-mono text-[11px] text-[var(--ink-soft)] max-w-md truncate">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
