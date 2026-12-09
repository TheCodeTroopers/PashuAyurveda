"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Users,
  Download,
  History,
  Check,
  LayoutDashboard,
  FileEdit,
  BookOpen,
} from "lucide-react";
import Link from "next/link";
import {
  AuditLog,
  AuthSessionState,
  ROLE_META,
  UserProfile,
  UserRole,
} from "@/lib/types";
import type { CompendiumDocument } from "@/lib/compendium-types";
import { AdminCompendiumEditor } from "./AdminCompendiumEditor";
import { updateUserRoleAction } from "@/app/actions";
import { useToast } from "./ToastContext";

export type AdminTabKey = "articles" | "overview" | "access";

interface AdminConsoleClientProps {
  session: AuthSessionState;
  compendium: CompendiumDocument;
  profiles: UserProfile[];
  auditLogs: AuditLog[];
  initialTab?: AdminTabKey;
  initialSectionId?: string;
  initialArticleId?: string;
}

const ROLES: UserRole[] = ["user", "admin"];

export function AdminConsoleClient({
  session,
  compendium,
  profiles,
  auditLogs,
  initialTab = "articles",
  initialSectionId,
  initialArticleId,
}: AdminConsoleClientProps) {
  const [activeTab, setActiveTab] = useState<AdminTabKey>(initialTab);
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const router = useRouter();

  const totalArticles = useMemo(
    () => compendium.sections.reduce((acc, s) => acc + s.entries.length, 0),
    [compendium.sections]
  );

  const tabs: Array<{
    key: AdminTabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string | number;
  }> = [
    {
      key: "articles",
      label: "Sections & Articles",
      icon: FileEdit,
      badge: totalArticles,
    },
    {
      key: "overview",
      label: "Compendium Overview",
      icon: LayoutDashboard,
      badge: compendium.sections.length,
    },
    {
      key: "access",
      label: "Access & Backups",
      icon: Users,
      badge: profiles.length,
    },
  ];

  const handleRoleChange = (userId: string, newRole: UserRole) => {
    startTransition(async () => {
      const res = await updateUserRoleAction(userId, newRole);
      showToast(res.message, res.ok ? "success" : "error");
      if (res.ok) router.refresh();
    });
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(compendium, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pashu-ayurveda-compendium-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Compendium backup exported (.json).", "success");
  };

  return (
    <div className="space-y-6">
      {/* Admin Workspace Header & Tabs */}
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
              <ShieldCheck className="w-4 h-4" />
              <span>Admin Content Workspace</span>
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold">
              Pashu Ayurveda Prabodhana &mdash; Editor
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-soft)] max-w-2xl">
              Add or rename main sections, create or edit subsection articles,
              paste formatted content, and upload &amp; place images anywhere
              inside your articles.
            </p>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--paper-subtle)] transition-colors shrink-0"
          >
            <BookOpen className="w-4 h-4" />
            <span>View Public Site</span>
          </Link>
        </div>

        {/* Workspace Section Tabs */}
        <nav
          aria-label="Admin workspace sections"
          className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--line)]"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                    : "border border-[var(--line)] bg-[var(--paper)] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-[var(--paper-subtle)]"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Section 1: Sections & Articles Editor */}
      {activeTab === "articles" && (
        <AdminCompendiumEditor
          initialDocument={compendium}
          configured={session.configured}
          initialSectionId={initialSectionId}
          initialArticleId={initialArticleId}
        />
      )}

      {/* Section 2: Compendium Overview */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {compendium.sections.map((sec) => (
              <div
                key={sec.id}
                className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 space-y-2"
                style={{ borderLeftWidth: "5px", borderLeftColor: sec.color }}
              >
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
                  Main Section
                </div>
                <h3 className="font-serif text-lg font-semibold">{sec.name}</h3>
                <div className="text-2xl font-serif font-semibold">
                  {sec.entries.length}{" "}
                  <span className="text-xs font-sans font-normal text-[var(--ink-soft)]">
                    {sec.entries.length === 1 ? "topic" : "topics"}
                  </span>
                </div>
                <div className="pt-2">
                  <Link
                    href={`/admin?section=${encodeURIComponent(sec.id)}`}
                    onClick={() => setActiveTab("articles")}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sage-deep)] hover:underline"
                  >
                    <FileEdit className="w-3.5 h-3.5" />
                    <span>Edit section articles</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Section 3: Access, Backups & Audit Trail */}
      {activeTab === "access" && (
        <div className="space-y-6">
          {/* Two-Role RBAC Overview */}
          <section className="space-y-3">
            <h3 className="font-serif text-xl font-semibold">
              Access Roles (Public User &amp; Admin)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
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

          {/* Compendium JSON Export */}
          <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-4">
            <h3 className="font-serif text-xl font-semibold">
              Compendium Backup Export
            </h3>
            <p className="text-xs sm:text-sm text-[var(--ink-soft)]">
              Download all compendium sections and articles as a JSON archive.
            </p>
            <div>
              <button
                type="button"
                onClick={handleExportBackup}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--paper-subtle)] cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export Compendium Backup (.json)</span>
              </button>
            </div>
          </section>

          {/* User Role Management */}
          <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[var(--ochre)]" />
              <h3 className="font-serif text-xl font-semibold">
                Registered Accounts ({profiles.length})
              </h3>
            </div>

            {!session.configured ? (
              <p className="text-xs text-[var(--ink-soft)] italic">
                Connect Supabase in <code className="font-mono">.env.local</code>{" "}
                to manage live user accounts and database roles.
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
                      <th className="py-2.5 pr-4">Name</th>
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
                        <td className="py-2.5 pr-4 font-mono">
                          {log.actor_email}
                        </td>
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
      )}
    </div>
  );
}
