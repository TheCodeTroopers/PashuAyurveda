"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Cloud,
  Folder,
  FileText,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  RotateCcw,
  ExternalLink,
  ChevronRight,
  Lock,
  Link2,
  Unlink,
  FolderCheck,
  Search,
} from "lucide-react";
import type {
  DocumentImportResult,
  DriveBrowseFile,
  DriveBrowseFolder,
  DriveBrowseResult,
  DriveConnectionStatus,
} from "@/lib/drive/types";
import type { AuthSessionState, SourceDocument } from "@/lib/types";
import { useToast } from "./ToastContext";

interface DriveImportManagerProps {
  session: AuthSessionState;
  initialDocuments: SourceDocument[];
}

interface Breadcrumb {
  id: string;
  name: string;
}

type ImportProgressState = Record<
  string,
  {
    filename: string;
    state: "importing" | "done";
    result?: DocumentImportResult;
  }
>;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function DriveImportManager({
  session,
  initialDocuments,
}: DriveImportManagerProps) {
  const [status, setStatus] = useState<DriveConnectionStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [oauthBannerError, setOauthBannerError] = useState<string | null>(null);

  // Folder picker state (for selecting designated Drive folder after OAuth)
  const [pickingFolder, setPickingFolder] = useState(false);
  const [folderSearch, setFolderSearch] = useState("");
  const [selectableFolders, setSelectableFolders] = useState<DriveBrowseFolder[]>([]);
  const [foldersLoading, setFoldersLoading] = useState(false);
  const [folderUrlInput, setFolderUrlInput] = useState("");
  const [savingFolder, setSavingFolder] = useState(false);

  // File browser state
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([]);
  const [folders, setFolders] = useState<DriveBrowseFolder[]>([]);
  const [files, setFiles] = useState<DriveBrowseFile[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);

  // Selection & import progress
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgressState>({});

  // Imported documents ledger
  const [importedDocs, setImportedDocs] =
    useState<SourceDocument[]>(initialDocuments);
  const [docsLoading, setDocsLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const { showToast } = useToast();
  const canUseLiveApi = session.configured && !session.isDemoPreview;

  const refreshImportedDocs = useCallback(async () => {
    if (!canUseLiveApi) return;
    setDocsLoading(true);
    try {
      const res = await fetch("/api/drive/documents", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { documents?: SourceDocument[] };
        if (Array.isArray(data.documents)) {
          setImportedDocs(data.documents);
        }
      }
    } finally {
      setDocsLoading(false);
    }
  }, [canUseLiveApi]);

  const loadSelectableFolders = useCallback(
    async (searchText?: string) => {
      if (!canUseLiveApi) return;
      setFoldersLoading(true);
      try {
        const params = new URLSearchParams();
        if (searchText?.trim()) params.set("search", searchText.trim());
        const res = await fetch(`/api/drive/folders?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error ?? "Failed to list Drive folders.", "error");
          return;
        }
        setSelectableFolders((data.folders ?? []) as DriveBrowseFolder[]);
      } finally {
        setFoldersLoading(false);
      }
    },
    [canUseLiveApi, showToast]
  );

  const loadFolder = useCallback(
    async (opts?: {
      folderId?: string;
      pageToken?: string;
      append?: boolean;
      pushCrumb?: Breadcrumb;
      resetCrumbsTo?: Breadcrumb[];
    }) => {
      if (!canUseLiveApi) return;
      setBrowseLoading(true);
      setBrowseError(null);
      try {
        const params = new URLSearchParams();
        if (opts?.folderId) params.set("folderId", opts.folderId);
        if (opts?.pageToken) params.set("pageToken", opts.pageToken);

        const res = await fetch(`/api/drive/files?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setBrowseError(data.error ?? "Failed to load Google Drive folder.");
          return;
        }

        const payload = data as DriveBrowseResult;
        if (opts?.resetCrumbsTo) {
          setBreadcrumbs(opts.resetCrumbsTo);
        } else if (opts?.pushCrumb) {
          setBreadcrumbs((prev) => [...prev, opts.pushCrumb!]);
        } else if (!opts?.append) {
          setBreadcrumbs([{ id: payload.folder.id, name: payload.folder.name }]);
        }

        if (opts?.append) {
          setFiles((prev) => [...prev, ...payload.files]);
        } else {
          setFolders(payload.folders);
          setFiles(payload.files);
          setSelectedIds([]);
        }
        setNextPageToken(payload.nextPageToken);
      } catch {
        setBrowseError("Network error while contacting Google Drive endpoint.");
      } finally {
        setBrowseLoading(false);
      }
    },
    [canUseLiveApi]
  );

  const checkDriveStatus = useCallback(async () => {
    if (!canUseLiveApi) return;
    setStatusLoading(true);
    try {
      const res = await fetch("/api/drive/status", { cache: "no-store" });
      const data = (await res.json()) as DriveConnectionStatus;
      setStatus(data);
      if (data.connected && data.folderSelected) {
        await loadFolder();
      } else if (data.connected && !data.folderSelected) {
        setPickingFolder(true);
        await loadSelectableFolders();
      }
    } catch {
      setStatus({
        configured: false,
        connected: false,
        folderSelected: false,
        googleEmail: null,
        rootFolderId: null,
        rootFolderName: null,
        maxFileSizeMb: 25,
        error: "Unable to check Google Drive status.",
      });
    } finally {
      setStatusLoading(false);
    }
  }, [canUseLiveApi, loadFolder, loadSelectableFolders]);

  useEffect(() => {
    if (!canUseLiveApi) return;
    let cancelled = false;

    const urlParams = new URLSearchParams(window.location.search);
    const driveParam = urlParams.get("drive");
    const driveErrorParam = urlParams.get("drive_error");

    void (async () => {
      if (driveErrorParam && !cancelled) {
        setOauthBannerError(driveErrorParam);
      } else if (driveParam === "connected" && !cancelled) {
        showToast("Google Drive connected successfully.", "success");
      }

      try {
        const res = await fetch("/api/drive/status", { cache: "no-store" });
        const data = (await res.json()) as DriveConnectionStatus;
        if (cancelled) return;
        setStatus(data);

        if (data.connected && data.folderSelected) {
          const filesRes = await fetch("/api/drive/files", { cache: "no-store" });
          const filesJson = await filesRes.json();
          if (cancelled) return;
          if (!filesRes.ok) {
            setBrowseError(filesJson.error ?? "Failed to load Google Drive folder.");
            return;
          }
          const payload = filesJson as DriveBrowseResult;
          setBreadcrumbs([{ id: payload.folder.id, name: payload.folder.name }]);
          setFolders(payload.folders);
          setFiles(payload.files);
          setNextPageToken(payload.nextPageToken);
        } else if (data.connected && !data.folderSelected) {
          setPickingFolder(true);
          const fRes = await fetch("/api/drive/folders", { cache: "no-store" });
          const fJson = await fRes.json();
          if (!cancelled && fRes.ok) {
            setSelectableFolders((fJson.folders ?? []) as DriveBrowseFolder[]);
          }
        }
      } catch {
        if (cancelled) return;
        setStatus({
          configured: false,
          connected: false,
          folderSelected: false,
          googleEmail: null,
          rootFolderId: null,
          rootFolderName: null,
          maxFileSizeMb: 25,
          error: "Unable to check Google Drive status.",
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [canUseLiveApi, showToast]);

  const handleSelectFolder = async (folderInput: string) => {
    if (!folderInput.trim()) return;
    setSavingFolder(true);
    try {
      const res = await fetch("/api/drive/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "Unable to set Drive folder.", "error");
        return;
      }
      showToast(`Designated folder set to "${data.folder.name}".`, "success");
      setPickingFolder(false);
      setFolderUrlInput("");
      await checkDriveStatus();
    } finally {
      setSavingFolder(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm("Disconnect your Google Drive account from Pashu Ayurveda?")) return;
    setDisconnecting(true);
    try {
      const res = await fetch("/api/drive/oauth/disconnect", {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json();
        showToast(d.error ?? "Failed to disconnect Google Drive.", "error");
        return;
      }
      setFiles([]);
      setFolders([]);
      setBreadcrumbs([]);
      setSelectedIds([]);
      setPickingFolder(false);
      showToast("Google Drive disconnected.", "info");
      await checkDriveStatus();
    } finally {
      setDisconnecting(false);
    }
  };

  const selectableFiles = useMemo(
    () => files.filter((f) => !f.existingImport),
    [files]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (
      selectableFiles.length > 0 &&
      selectableFiles.every((f) => selectedIds.includes(f.id))
    ) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableFiles.map((f) => f.id));
    }
  };

  const runImportForIds = async (idsToImport: string[]) => {
    if (idsToImport.length === 0 || !canUseLiveApi) return;
    setImporting(true);

    const initialMap: ImportProgressState = {};
    for (const id of idsToImport) {
      const match = files.find((f) => f.id === id);
      initialMap[id] = {
        filename: match?.name ?? id,
        state: "importing",
      };
    }
    setImportProgress((prev) => ({ ...prev, ...initialMap }));

    const chunkSize = 5;
    let importedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < idsToImport.length; i += chunkSize) {
        const batch = idsToImport.slice(i, i + chunkSize);
        const res = await fetch("/api/drive/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileIds: batch }),
        });

        const payload = await res.json();
        if (!res.ok) {
          for (const id of batch) {
            failedCount += 1;
            setImportProgress((prev) => ({
              ...prev,
              [id]: {
                filename: prev[id]?.filename ?? id,
                state: "done",
                result: {
                  driveFileId: id,
                  filename: prev[id]?.filename ?? id,
                  outcome: "failed",
                  message: payload.error ?? "Batch import failed.",
                },
              },
            }));
          }
          continue;
        }

        const results = (payload.results ?? []) as DocumentImportResult[];
        for (const r of results) {
          if (r.outcome === "imported") importedCount += 1;
          else if (r.outcome === "failed" || r.outcome === "rejected")
            failedCount += 1;

          setImportProgress((prev) => ({
            ...prev,
            [r.driveFileId]: {
              filename: r.filename,
              state: "done",
              result: r,
            },
          }));
        }
      }

      if (importedCount > 0) {
        showToast(
          `Imported ${importedCount} document(s) into private storage.`,
          "success"
        );
      } else if (failedCount > 0) {
        showToast(`${failedCount} document(s) failed or were rejected.`, "error");
      } else {
        showToast("No new documents imported (duplicates skipped).", "info");
      }

      setSelectedIds([]);
      const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id;
      await Promise.all([
        refreshImportedDocs(),
        currentFolderId
          ? loadFolder({
              folderId: currentFolderId,
              resetCrumbsTo: breadcrumbs,
            })
          : Promise.resolve(),
      ]);
    } finally {
      setImporting(false);
    }
  };

  const failedIds = useMemo(
    () =>
      Object.values(importProgress)
        .filter(
          (item) =>
            item.state === "done" &&
            (item.result?.outcome === "failed" ||
              item.result?.outcome === "rejected")
        )
        .map((item) => item.result!.driveFileId),
    [importProgress]
  );

  const handleSecureDownload = async (docId: string) => {
    setDownloadingId(docId);
    try {
      const res = await fetch(`/api/drive/documents/${docId}/download`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.signedUrl) {
        showToast(data.error ?? "Unable to create signed download URL.", "error");
        return;
      }
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } finally {
      setDownloadingId(null);
    }
  };

  const progressEntries = Object.values(importProgress);
  const completedCount = progressEntries.filter((p) => p.state === "done").length;

  return (
    <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-6">
      {/* Header & OAuth Connection Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-[var(--sage-deep)]" />
            <h3 className="font-serif text-xl font-semibold">
              Google Drive Document Import
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[var(--ink-soft)]">
            Connect your Google Drive account (read-only OAuth 2.0), pick your source folder, and import PDF or DOCX documents into private Storage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {status?.connected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6E7A4C]/45 bg-[#EFF2E6] px-3 py-1 text-xs font-medium text-[#44502A]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                Connected{status.googleEmail ? `: ${status.googleEmail}` : ""}
              </span>
            </span>
          ) : status?.configured ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BE7A2B]/45 bg-[#FBF2E4] px-3 py-1 text-xs font-medium text-[#8C5416]">
              <XCircle className="w-3.5 h-3.5" />
              <span>Not Connected</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A2503C]/45 bg-[#FBEFE8] px-3 py-1 text-xs font-medium text-[#843826]">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>OAuth Not Configured</span>
            </span>
          )}

          {canUseLiveApi && status?.configured && !status.connected && !status.migrationRequired && (
            <a
              href="/api/drive/oauth/start"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-4 py-1.5 text-xs font-medium hover:opacity-90"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Connect Google Drive</span>
            </a>
          )}

          {canUseLiveApi && status?.connected && (
            <>
              <button
                type="button"
                onClick={() => {
                  setPickingFolder((v) => !v);
                  if (!pickingFolder) void loadSelectableFolders();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)]"
              >
                <FolderCheck className="w-3.5 h-3.5 text-[var(--ochre)]" />
                <span>{status.folderSelected ? "Change Folder" : "Select Folder"}</span>
              </button>

              <button
                type="button"
                disabled={statusLoading || browseLoading}
                onClick={checkDriveStatus}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${statusLoading || browseLoading ? "animate-spin" : ""}`}
                />
                <span>Refresh</span>
              </button>

              <button
                type="button"
                disabled={disconnecting}
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brick)]/40 bg-[#FBEFE8] text-[var(--brick)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--brick)] hover:text-white transition-colors"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>{disconnecting ? "Disconnecting..." : "Disconnect"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {oauthBannerError && (
        <div className="rounded-xl border border-[#A2503C]/40 bg-[#FBEFE8] px-4 py-3 text-xs text-[#843826] flex items-center justify-between gap-2">
          <span>{oauthBannerError}</span>
          <button
            type="button"
            onClick={() => setOauthBannerError(null)}
            className="underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Preview Mode / Missing OAuth Env / Missing Migration Notices */}
      {!canUseLiveApi ? (
        <div className="rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--paper)]/70 p-4 text-xs text-[var(--ink-soft)]">
          Connect Supabase Auth and sign in as an Administrator to connect your Google Drive account and import PDF/DOCX documents.
        </div>
      ) : status && !status.configured ? (
        <div className="rounded-xl border border-[#BE7A2B]/45 bg-[#FBF3E4] p-4 space-y-1.5 text-xs text-[#613A0F]">
          <p className="font-semibold">Google OAuth 2.0 Client Not Configured</p>
          <p>{status.error}</p>
          <p className="opacity-85">
            Add{" "}
            <code className="font-mono bg-white/70 px-1 rounded">
              GOOGLE_OAUTH_CLIENT_ID
            </code>{" "}
            and{" "}
            <code className="font-mono bg-white/70 px-1 rounded">
              GOOGLE_OAUTH_CLIENT_SECRET
            </code>{" "}
            to <code className="font-mono bg-white/70 px-1 rounded">.env.local</code>, and authorize{" "}
            <code className="font-mono bg-white/70 px-1 rounded">
              /api/drive/oauth/callback
            </code>{" "}
            as a redirect URI in Google Cloud Console.
          </p>
        </div>
      ) : status?.migrationRequired ? (
        <div className="rounded-xl border border-[#BE7A2B]/45 bg-[#FBF3E4] p-4 space-y-1 text-xs text-[#613A0F]">
          <p className="font-semibold">Database Migration Required</p>
          <p>
            Run{" "}
            <code className="font-mono bg-white/70 px-1 rounded">
              supabase/migrations/003_drive_oauth_connections.sql
            </code>{" "}
            in the Supabase SQL Editor, then click Refresh.
          </p>
        </div>
      ) : status && !status.connected ? (
        <div className="rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--paper)]/60 p-6 text-center space-y-3">
          <p className="text-sm text-[var(--ink)] font-medium">
            Connect your Google Drive to browse and import Pashu Ayurveda documents
          </p>
          <p className="text-xs text-[var(--ink-soft)] max-w-md mx-auto">
            Only read-only Drive permission (<code className="font-mono">drive.readonly</code>) is requested. After connecting, you will choose the specific folder allowed for browsing and imports.
          </p>
          {status.error && (
            <p className="text-xs text-[var(--brick)]">{status.error}</p>
          )}
          <a
            href="/api/drive/oauth/start"
            className="inline-flex items-center gap-2 rounded-full bg-[var(--sage-deep)] text-white px-5 py-2 text-xs sm:text-sm font-medium hover:opacity-90"
          >
            <Link2 className="w-4 h-4" />
            <span>Connect Google Drive</span>
          </a>
        </div>
      ) : null}

      {/* Designated Folder Picker */}
      {canUseLiveApi && status?.connected && pickingFolder && (
        <div className="rounded-xl border border-[var(--ochre)]/50 bg-[#FBF3E4]/55 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="font-serif text-base font-semibold">
                Select Designated Google Drive Folder
              </h4>
              <p className="text-xs text-[var(--ink-soft)]">
                Browsing and document imports are strictly restricted to this folder and its subfolders.
              </p>
            </div>
            {status.folderSelected && (
              <button
                type="button"
                onClick={() => setPickingFolder(false)}
                className="text-xs underline text-[var(--ink-soft)] self-start sm:self-center"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[var(--ink-soft)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void loadSelectableFolders(folderSearch);
                }}
                placeholder="Search your Drive folders..."
                className="w-full rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] pl-8 pr-3 py-1.5 text-xs focus:border-[var(--sage)] focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={foldersLoading}
              onClick={() => loadSelectableFolders(folderSearch)}
              className="rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)]"
            >
              {foldersLoading ? "Searching..." : "Search Folders"}
            </button>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-[var(--line)] rounded-lg border border-[var(--line)] bg-[var(--paper-raised)]">
            {selectableFolders.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--ink-soft)] italic">
                {foldersLoading
                  ? "Loading folders..."
                  : "No folders found. Paste a folder URL or ID below."}
              </div>
            ) : (
              selectableFolders.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[var(--paper)]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Folder className="w-4 h-4 text-[var(--ochre)] shrink-0" />
                    <span className="font-medium truncate">{f.name}</span>
                    <span className="font-mono text-[10px] text-[var(--ink-soft)] hidden sm:inline">
                      {f.id}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={savingFolder}
                    onClick={() => handleSelectFolder(f.id)}
                    className="rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-3 py-1 text-[11px] font-medium hover:bg-[var(--sage-deep)] shrink-0"
                  >
                    Use Folder
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="text"
              value={folderUrlInput}
              onChange={(e) => setFolderUrlInput(e.target.value)}
              placeholder="Or paste Drive Folder URL / Folder ID directly..."
              className="flex-1 rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-1.5 text-xs focus:border-[var(--sage)] focus:outline-none"
            />
            <button
              type="button"
              disabled={!folderUrlInput.trim() || savingFolder}
              onClick={() => handleSelectFolder(folderUrlInput)}
              className="rounded-lg bg-[var(--sage-deep)] text-white px-4 py-1.5 text-xs font-medium disabled:opacity-50"
            >
              {savingFolder ? "Saving..." : "Bind Folder"}
            </button>
          </div>
        </div>
      )}

      {/* Drive Browser */}
      {canUseLiveApi && status?.connected && status.folderSelected && !pickingFolder && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--paper)]/70 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  {idx > 0 && (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-soft)]" />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      loadFolder({
                        folderId: crumb.id,
                        resetCrumbsTo: breadcrumbs.slice(0, idx + 1),
                      })
                    }
                    className={`rounded px-1.5 py-0.5 hover:bg-[var(--paper-subtle)] ${
                      idx === breadcrumbs.length - 1
                        ? "font-semibold text-[var(--ink)]"
                        : "text-[var(--ink-soft)]"
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[var(--ink-soft)]">
                Max file size: {status.maxFileSizeMb} MB
              </span>
              <button
                type="button"
                disabled={selectedIds.length === 0 || importing}
                onClick={() => runImportForIds(selectedIds)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-4 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50"
              >
                {importing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {importing
                    ? "Importing..."
                    : `Import Selected (${selectedIds.length})`}
                </span>
              </button>
            </div>
          </div>

          {browseError && (
            <div className="rounded-xl border border-[#A2503C]/40 bg-[#FBEFE8] px-4 py-3 text-xs text-[#843826]">
              {browseError}
            </div>
          )}

          {folders.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {folders.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() =>
                    loadFolder({
                      folderId: sub.id,
                      pushCrumb: { id: sub.id, name: sub.name },
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-xs font-medium hover:bg-[var(--paper-subtle)]"
                >
                  <Folder className="w-4 h-4 text-[var(--ochre)]" />
                  <span>{sub.name}</span>
                </button>
              ))}
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--line-strong)] bg-[var(--paper)] text-[11px] uppercase text-[var(--ink-soft)]">
                  <th className="py-2.5 pl-3 pr-2 w-9">
                    <input
                      type="checkbox"
                      aria-label="Select all unimported files"
                      checked={
                        selectableFiles.length > 0 &&
                        selectableFiles.every((f) => selectedIds.includes(f.id))
                      }
                      onChange={toggleSelectAll}
                      disabled={selectableFiles.length === 0 || importing}
                    />
                  </th>
                  <th className="py-2.5 pr-4">Document</th>
                  <th className="py-2.5 pr-4">Format</th>
                  <th className="py-2.5 pr-4">Size</th>
                  <th className="py-2.5 pr-4">Modified</th>
                  <th className="py-2.5 pr-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {files.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-xs text-[var(--ink-soft)] italic"
                    >
                      {browseLoading
                        ? "Loading Drive folder..."
                        : "No PDF or DOCX documents found in this folder."}
                    </td>
                  </tr>
                ) : (
                  files.map((file) => {
                    const isExisting = Boolean(file.existingImport);
                    const isArchived =
                      file.existingImport?.processing_status === "archived";
                    const checked = selectedIds.includes(file.id);

                    return (
                      <tr
                        key={file.id}
                        className={
                          isExisting
                            ? "bg-[var(--paper)]/45"
                            : "hover:bg-[var(--paper)]/60"
                        }
                      >
                        <td className="py-3 pl-3 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${file.name}`}
                            checked={checked}
                            disabled={isExisting || importing}
                            onChange={() => toggleSelect(file.id)}
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-[var(--ink-soft)] shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--ink)] truncate max-w-xs sm:max-w-sm">
                                {file.name}
                              </div>
                              <div className="font-mono text-[10px] text-[var(--ink-soft)]">
                                {file.id}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <span className="rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2 py-0.5 text-[11px] font-medium">
                            {file.formatLabel}
                          </span>
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap text-xs text-[var(--ink-soft)]">
                          {formatBytes(file.size)}
                        </td>
                        <td className="py-3 pr-4 whitespace-nowrap text-xs text-[var(--ink-soft)]">
                          {file.modifiedTime
                            ? new Date(file.modifiedTime).toLocaleDateString()
                            : "—"}
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          {isArchived ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#BE7A2B]/45 bg-[#FBF2E4] px-2.5 py-0.5 text-[11px] font-medium text-[#8C5416]">
                              Archived Duplicate
                            </span>
                          ) : isExisting ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#6E7A4C]/45 bg-[#EFF2E6] px-2.5 py-0.5 text-[11px] font-medium text-[#44502A]">
                              <CheckCircle2 className="w-3 h-3" />
                              Imported ({file.existingImport?.processing_status})
                            </span>
                          ) : (
                            <span className="text-[11px] text-[var(--ink-soft)]">
                              Ready
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {nextPageToken && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={browseLoading}
                onClick={() =>
                  loadFolder({
                    folderId: breadcrumbs[breadcrumbs.length - 1]?.id,
                    pageToken: nextPageToken,
                    append: true,
                    resetCrumbsTo: breadcrumbs,
                  })
                }
                className="rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)]"
              >
                {browseLoading ? "Loading..." : "Load Next Page"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Import Progress & Results */}
      {progressEntries.length > 0 && (
        <div className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]/75 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[var(--ink)]">
              Import Queue Progress ({completedCount}/{progressEntries.length})
            </div>
            {failedIds.length > 0 && !importing && (
              <button
                type="button"
                onClick={() => runImportForIds(failedIds)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brick)]/50 bg-[#FBEFE8] text-[var(--brick)] px-3 py-1 text-xs font-medium hover:bg-[var(--brick)] hover:text-white transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Retry Failed ({failedIds.length})</span>
              </button>
            )}
          </div>

          <div className="h-1.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
            <div
              className="h-full bg-[var(--sage-deep)] transition-all"
              style={{
                width: `${Math.round((completedCount / progressEntries.length) * 100)}%`,
              }}
            />
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {progressEntries.map((item, idx) => {
              const r = item.result;
              const isSuccess = r?.outcome === "imported";
              const isDup =
                r?.outcome === "duplicate_drive_id" ||
                r?.outcome === "duplicate_checksum" ||
                r?.outcome === "archived_exists";
              const isFail =
                r?.outcome === "failed" || r?.outcome === "rejected";

              return (
                <div
                  key={`${item.filename}-${idx}`}
                  className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-3 py-2 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{item.filename}</div>
                    <div className="text-[var(--ink-soft)] mt-0.5">
                      {item.state === "importing"
                        ? "Validating, hashing SHA-256, and uploading to private Storage..."
                        : r?.message}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      item.state === "importing"
                        ? "border-stone-400 bg-stone-100 text-stone-700"
                        : isSuccess
                          ? "border-[#6E7A4C]/45 bg-[#EFF2E6] text-[#44502A]"
                          : isDup
                            ? "border-[#BE7A2B]/45 bg-[#FBF2E4] text-[#8C5416]"
                            : isFail
                              ? "border-[#A2503C]/45 bg-[#FBEFE8] text-[#843826]"
                              : ""
                    }`}
                  >
                    {item.state === "importing"
                      ? "Importing"
                      : r?.outcome.replace(/_/g, " ")}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Imported Source Documents Ledger */}
      <div className="space-y-3 pt-2 border-t border-[var(--line)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--sage-deep)]" />
            <h4 className="font-serif text-base font-semibold">
              Imported Source Documents ({importedDocs.length})
            </h4>
          </div>
          {canUseLiveApi && (
            <button
              type="button"
              disabled={docsLoading}
              onClick={refreshImportedDocs}
              className="text-xs text-[var(--ink-soft)] hover:text-[var(--ink)] underline"
            >
              {docsLoading ? "Refreshing..." : "Sync list"}
            </button>
          )}
        </div>

        {importedDocs.length === 0 ? (
          <p className="text-xs text-[var(--ink-soft)] italic">
            No source documents have been imported yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--line-strong)] bg-[var(--paper)] uppercase text-[var(--ink-soft)]">
                  <th className="py-2.5 pl-3 pr-4">Filename</th>
                  <th className="py-2.5 pr-4">Size</th>
                  <th className="py-2.5 pr-4">SHA-256</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {importedDocs.map((doc) => (
                  <tr key={doc.id}>
                    <td className="py-2.5 pl-3 pr-4 font-medium">
                      {doc.filename}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-[var(--ink-soft)]">
                      {formatBytes(doc.file_size)}
                    </td>
                    <td
                      className="py-2.5 pr-4 font-mono text-[11px] text-[var(--ink-soft)]"
                      title={doc.checksum}
                    >
                      {doc.checksum.slice(0, 12)}&hellip;
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2 py-0.5 text-[11px]">
                        {doc.processing_status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right whitespace-nowrap space-x-2">
                      {doc.drive_web_view_link && (
                        <a
                          href={doc.drive_web_view_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--ink-soft)] hover:text-[var(--ink)]"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Drive</span>
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={downloadingId === doc.id || !canUseLiveApi}
                        onClick={() => handleSecureDownload(doc.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--paper-subtle)] disabled:opacity-50"
                      >
                        <Download className="w-3 h-3" />
                        <span>
                          {downloadingId === doc.id ? "Signing..." : "Download"}
                        </span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
