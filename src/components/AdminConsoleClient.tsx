"use client";

import React, { useMemo, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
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
  FileText,
  ClipboardCheck,
  BookOpen,
  LayoutDashboard,
  ArrowRight,
  Plus,
} from "lucide-react";
import Link from "next/link";
import {
  AuditLog,
  AuthSessionState,
  ClinicalEntry,
  ROLE_META,
  SourceDocument,
  UserProfile,
  UserRole,
} from "@/lib/types";
import type { ExtractionViewerInitialData } from "@/lib/extraction-viewer-server";
import {
  importBackupEntriesAction,
  seedDefaultEntriesAction,
  updateUserRoleAction,
} from "@/app/actions";
import { useToast } from "./ToastContext";

function TabLoadingPanel({ label }: { label: string }) {
  return (
    <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-8 text-center text-sm text-[var(--ink-soft)] animate-pulse">
      {label}
    </div>
  );
}

const DriveImportManager = dynamic(
  () => import("./DriveImportManager").then((m) => m.DriveImportManager),
  { loading: () => <TabLoadingPanel label="Loading Documents workspace..." /> }
);

const ExtractionResultsViewerClient = dynamic(
  () =>
    import("./ExtractionResultsViewerClient").then(
      (m) => m.ExtractionResultsViewerClient
    ),
  { loading: () => <TabLoadingPanel label="Loading Extracted Knowledge..." /> }
);

const ReviewDashboardClient = dynamic(
  () =>
    import("./review/ReviewDashboardClient").then(
      (m) => m.ReviewDashboardClient
    ),
  { loading: () => <TabLoadingPanel label="Loading Review & Approval..." /> }
);

const StudioDashboardClient = dynamic(
  () =>
    import("./StudioDashboardClient").then((m) => m.StudioDashboardClient),
  { loading: () => <TabLoadingPanel label="Loading Published Repository..." /> }
);

export type AdminTabKey =
  | "overview"
  | "documents"
  | "extractions"
  | "review"
  | "repository"
  | "access";

interface AdminConsoleClientProps {
  session: AuthSessionState;
  profiles: UserProfile[];
  entries: ClinicalEntry[];
  auditLogs: AuditLog[];
  sourceDocuments: SourceDocument[];
  dbEmpty: boolean;
  initialTab?: AdminTabKey;
  extractionViewerData: ExtractionViewerInitialData;
}

const ROLES: UserRole[] = ["user", "admin"];

export function AdminConsoleClient({
  session,
  profiles,
  entries,
  auditLogs,
  sourceDocuments,
  dbEmpty,
  initialTab = "overview",
  extractionViewerData,
}: AdminConsoleClientProps) {
  const [activeTab, setActiveTab] = useState<AdminTabKey>(initialTab);
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();
  const router = useRouter();

  const switchTab = (next: AdminTabKey) => {
    setActiveTab(next);
    if (next !== "review") {
      router.refresh();
    }
  };

  const publishedCount = useMemo(
    () => entries.filter((e) => e.status === "published").length,
    [entries]
  );
  const inReviewCount = useMemo(
    () => entries.filter((e) => e.status === "in_review").length,
    [entries]
  );
  const mergeableEntries = useMemo(
    () => entries.filter((e) => e.status !== "archived"),
    [entries]
  );
  const extractedCount =
    extractionViewerData.initialPayload?.proposals.length ??
    extractionViewerData.initialProposalCount ??
    0;

  const tabs: Array<{
    key: AdminTabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string | number;
  }> = [
    { key: "overview", label: "Dashboard", icon: LayoutDashboard },
    {
      key: "documents",
      label: "Documents",
      icon: FileText,
      badge: sourceDocuments.length,
    },
    {
      key: "extractions",
      label: "Extracted Knowledge",
      icon: Sparkles,
      badge: extractedCount > 0 ? extractedCount : undefined,
    },
    { key: "review", label: "Review & Approval", icon: ClipboardCheck },
    {
      key: "repository",
      label: "Published Repository",
      icon: BookOpen,
      badge: publishedCount,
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
    <div className="space-y-6">
      {/* Unified Admin Workspace Header & Navigation */}
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
              <ShieldCheck className="w-4 h-4" />
              <span>Unified Admin Workspace</span>
            </div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold">
              Pashu Ayurveda Knowledge Pipeline
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-soft)] max-w-2xl">
              Upload veterinary documents from Google Drive, extract and segment
              text, review AI knowledge proposals, and publish curated entries.
            </p>
          </div>

          <Link
            href="/studio/new"
            className="inline-flex items-center gap-2 rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--sage-deep)] transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Monograph</span>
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
                onClick={() => switchTab(tab.key)}
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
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
                      active ? "bg-white/20 text-white" : "bg-[var(--paper-subtle)]"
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

      {/* Section 1: Dashboard Overview */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => setActiveTab("documents")}
              className="text-left rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 hover:border-[var(--sage-deep)] transition-colors"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
                Source Documents
              </div>
              <div className="mt-1 font-serif text-3xl font-semibold">
                {sourceDocuments.length}
              </div>
              <div className="mt-1 text-xs text-[var(--sage-deep)] inline-flex items-center gap-1">
                <span>Drive import &amp; segmentation</span>
                <ArrowRight className="w-3 h-3" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("extractions")}
              className="text-left rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 hover:border-[var(--sage-deep)] transition-colors"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]">
                AI Extraction Runs
              </div>
              <div className="mt-1 font-serif text-3xl font-semibold">
                {extractionViewerData.recentJobs.length}
              </div>
              <div className="mt-1 text-xs text-[var(--sage-deep)] inline-flex items-center gap-1">
                <span>Inspect extracted concepts</span>
                <ArrowRight className="w-3 h-3" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("review")}
              className="text-left rounded-2xl border border-[#BE7A2B]/45 bg-[#FBF2E4]/75 p-5 hover:border-[#8C5416] transition-colors"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-[#8C5416]">
                Review &amp; Approval
              </div>
              <div className="mt-1 font-serif text-3xl font-semibold text-[#6E4011]">
                {inReviewCount} in review
              </div>
              <div className="mt-1 text-xs text-[#8C5416] inline-flex items-center gap-1">
                <span>Approve, edit, or merge</span>
                <ArrowRight className="w-3 h-3" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("repository")}
              className="text-left rounded-2xl border border-[#6E7A4C]/45 bg-[#EFF2E6]/80 p-5 hover:border-[var(--sage-deep)] transition-colors"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-[#44502A]">
                Published Knowledge
              </div>
              <div className="mt-1 font-serif text-3xl font-semibold text-[#2E381D]">
                {publishedCount}
              </div>
              <div className="mt-1 text-xs text-[#44502A] inline-flex items-center gap-1">
                <span>Live in public ledger</span>
                <ArrowRight className="w-3 h-3" />
              </div>
            </button>
          </div>

          <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-4">
            <h3 className="font-serif text-xl font-semibold">
              Simple End-to-End Pipeline
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              {[
                {
                  step: "1. Documents",
                  desc: "Connect Google Drive, import PDF/DOCX files, extract text & compress images.",
                  tab: "documents" as AdminTabKey,
                },
                {
                  step: "2. Segment & Extract",
                  desc: "Split text into clinical segments and generate structured AI proposals.",
                  tab: "extractions" as AdminTabKey,
                },
                {
                  step: "3. Review & Approve",
                  desc: "Edit proposals, verify source quotations, and publish new entries or merge.",
                  tab: "review" as AdminTabKey,
                },
                {
                  step: "4. Published Ledger",
                  desc: "Manage live entries, images, and citations shown to public visitors.",
                  tab: "repository" as AdminTabKey,
                },
              ].map((item) => (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setActiveTab(item.tab)}
                  className="text-left rounded-xl border border-[var(--line)] bg-[var(--paper)] p-4 space-y-1.5 hover:border-[var(--sage-deep)] transition-colors"
                >
                  <div className="font-semibold text-[var(--ink)]">
                    {item.step}
                  </div>
                  <p className="text-[var(--ink-soft)] leading-relaxed">
                    {item.desc}
                  </p>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Section 2: Documents */}
      {activeTab === "documents" && (
        <DriveImportManager
          session={session}
          initialDocuments={sourceDocuments}
        />
      )}

      {/* Section 3: Extracted Knowledge */}
      {activeTab === "extractions" && (
        <ExtractionResultsViewerClient
          embedded
          configured={session.configured}
          documents={sourceDocuments}
          initialJobs={extractionViewerData.recentJobs}
          initialSelectedDocId={extractionViewerData.selectedDocId}
          initialPayload={extractionViewerData.initialPayload}
          initialLoadError={extractionViewerData.initialLoadError}
        />
      )}

      {/* Section 4: Review & Approval */}
      {activeTab === "review" && (
        <ReviewDashboardClient
          embedded
          session={session}
          availableEntries={mergeableEntries}
        />
      )}

      {/* Section 5: Published Repository */}
      {activeTab === "repository" && (
        <StudioDashboardClient
          embedded
          entries={entries}
          session={session}
        />
      )}

      {/* Section 6: Access, Backups & Audit Trail */}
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
                : "Export all clinical protocols to JSON or import a backup archive."}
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
