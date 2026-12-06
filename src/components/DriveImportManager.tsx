"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
  ChevronLeft,
  ChevronRight,
  Lock,
  Link2,
  Unlink,
  FolderCheck,
  Search,
  Play,
  Eye,
  X,
  ScanText,
  Layers,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  DocumentImportResult,
  DriveBrowseFile,
  DriveBrowseFolder,
  DriveBrowseResult,
  DriveConnectionStatus,
} from "@/lib/drive/types";
import type {
  AuthSessionState,
  DocumentSegment,
  IngestionJob,
  SourceDocument,
  SourceDocumentWithJob,
} from "@/lib/types";
import { useToast } from "./ToastContext";

interface DriveImportManagerProps {
  session: AuthSessionState;
  initialDocuments: SourceDocumentWithJob[];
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

function PaginationBar({
  itemLabel,
  currentPage,
  totalPages,
  pageSize,
  totalLoaded,
  hasMoreRemote = false,
  loading = false,
  onPageSizeChange,
  onPrev,
  onNext,
}: {
  itemLabel: string;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  totalLoaded: number;
  hasMoreRemote?: boolean;
  loading?: boolean;
  onPageSizeChange: (nextSize: number) => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const startIdx = totalLoaded === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(currentPage * pageSize, totalLoaded);
  const needsRemoteFetch = currentPage >= totalPages && hasMoreRemote;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--paper)]/65 px-3.5 py-2.5 text-xs text-[var(--ink-soft)]">
      <div>
        Showing{" "}
        <strong className="text-[var(--ink)]">
          {startIdx}&ndash;{endIdx}
        </strong>{" "}
        of{" "}
        <strong className="text-[var(--ink)]">
          {totalLoaded}
          {hasMoreRemote ? "+" : ""}
        </strong>{" "}
        {itemLabel}
        {hasMoreRemote && (
          <span className="ml-1.5 text-[11px] text-[var(--sage-deep)]">
            &middot; More in Google Drive
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5">
          <span>Rows:</span>
          <select
            aria-label={`Rows per page for ${itemLabel}`}
            value={pageSize}
            disabled={loading}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2 py-1 text-xs text-[var(--ink)]"
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
          </select>
        </label>

        <button
          type="button"
          disabled={currentPage <= 1 || loading}
          onClick={onPrev}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)] disabled:opacity-45"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span>Previous</span>
        </button>

        <span className="px-1 font-medium text-[var(--ink)]">
          Page {currentPage} of {totalPages}
          {hasMoreRemote ? "+" : ""}
        </span>

        <button
          type="button"
          disabled={loading || (currentPage >= totalPages && !hasMoreRemote)}
          onClick={onNext}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper-subtle)] disabled:opacity-45"
        >
          <span>
            {loading && needsRemoteFetch
              ? "Loading..."
              : needsRemoteFetch
                ? "Next (Load More)"
                : "Next"}
          </span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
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
  const [drivePage, setDrivePage] = useState(1);
  const [drivePageSize, setDrivePageSize] = useState(10);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);

  // Selection & import progress
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgressState>({});

  // Imported documents ledger
  const [importedDocs, setImportedDocs] =
    useState<SourceDocumentWithJob[]>(initialDocuments);
  const [docsPage, setDocsPage] = useState(1);
  const [docsPageSize, setDocsPageSize] = useState(10);
  const [docsLoading, setDocsLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [purgingId, setPurgingId] = useState<string | null>(null);
  const [processingDocId, setProcessingDocId] = useState<string | null>(null);
  const [processingAll, setProcessingAll] = useState(false);
  const [aiExtractingDocId, setAiExtractingDocId] = useState<string | null>(null);
  const [aiExtractingAll, setAiExtractingAll] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  // Segments inspection modal
  const [segmentsModalOpen, setSegmentsModalOpen] = useState(false);
  const [segmentsModalLoading, setSegmentsModalLoading] = useState(false);
  const [segmentsModalError, setSegmentsModalError] = useState<string | null>(null);
  const [segmentsModalData, setSegmentsModalData] = useState<{
    document: SourceDocument;
    latestJob: IngestionJob | null;
    segments: DocumentSegment[];
  } | null>(null);

  const { showToast } = useToast();
  const canUseLiveApi = session.configured && !session.isDemoPreview;

  const refreshImportedDocs = useCallback(async () => {
    if (!canUseLiveApi) return;
    setDocsLoading(true);
    try {
      const res = await fetch("/api/drive/documents", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          documents?: SourceDocumentWithJob[];
        };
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
    }): Promise<{ ok: boolean; addedFiles: number }> => {
      if (!canUseLiveApi) return { ok: false, addedFiles: 0 };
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
          return { ok: false, addedFiles: 0 };
        }

        const payload = data as DriveBrowseResult;
        if (opts?.resetCrumbsTo) {
          setBreadcrumbs(opts.resetCrumbsTo);
        } else if (opts?.pushCrumb) {
          setBreadcrumbs((prev) => [...prev, opts.pushCrumb!]);
        } else if (!opts?.append) {
          setBreadcrumbs([{ id: payload.folder.id, name: payload.folder.name }]);
        }

        let addedFiles = payload.files.length;
        if (opts?.append) {
          setFolders((prev) => {
            const seen = new Set(prev.map((folder) => folder.id));
            return [
              ...prev,
              ...payload.folders.filter((folder) => !seen.has(folder.id)),
            ];
          });
          setFiles((prev) => {
            const seen = new Set(prev.map((file) => file.id));
            const uniqueNew = payload.files.filter((file) => !seen.has(file.id));
            addedFiles = uniqueNew.length;
            return [...prev, ...uniqueNew];
          });
        } else {
          setFolders(payload.folders);
          setFiles(payload.files);
          setSelectedIds([]);
          setDrivePage(1);
        }
        setNextPageToken(payload.nextPageToken);
        return { ok: true, addedFiles };
      } catch {
        setBrowseError("Network error while contacting Google Drive endpoint.");
        return { ok: false, addedFiles: 0 };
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
      setDrivePage(1);
      setNextPageToken(null);
      setPickingFolder(false);
      showToast("Google Drive disconnected.", "info");
      await checkDriveStatus();
    } finally {
      setDisconnecting(false);
    }
  };

  const totalDrivePages = Math.max(1, Math.ceil(files.length / drivePageSize));
  const safeDrivePage = Math.min(drivePage, totalDrivePages);

  const paginatedDriveFiles = useMemo(
    () =>
      files.slice(
        (safeDrivePage - 1) * drivePageSize,
        safeDrivePage * drivePageSize
      ),
    [files, safeDrivePage, drivePageSize]
  );

  const paginatedSelectableFiles = useMemo(
    () => paginatedDriveFiles.filter((f) => !f.existingImport),
    [paginatedDriveFiles]
  );

  const totalDocsPages = Math.max(
    1,
    Math.ceil(importedDocs.length / docsPageSize)
  );
  const safeDocsPage = Math.min(docsPage, totalDocsPages);

  const paginatedImportedDocs = useMemo(
    () =>
      importedDocs.slice(
        (safeDocsPage - 1) * docsPageSize,
        safeDocsPage * docsPageSize
      ),
    [importedDocs, safeDocsPage, docsPageSize]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    const pageIds = paginatedSelectableFiles.map((f) => f.id);
    if (pageIds.length === 0) return;
    const allSelectedOnPage = pageIds.every((id) => selectedIds.includes(id));

    if (allSelectedOnPage) {
      const pageIdSet = new Set(pageIds);
      setSelectedIds((prev) => prev.filter((id) => !pageIdSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleDriveNextPage = async () => {
    if (safeDrivePage < totalDrivePages) {
      setDrivePage(safeDrivePage + 1);
      return;
    }
    if (!nextPageToken) return;
    const res = await loadFolder({
      folderId: breadcrumbs[breadcrumbs.length - 1]?.id,
      pageToken: nextPageToken,
      append: true,
      resetCrumbsTo: breadcrumbs,
    });
    if (res.ok && res.addedFiles > 0) {
      setDrivePage(safeDrivePage + 1);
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

  const handlePurgeStoredFile = async (docId: string, filename: string) => {
    setPurgingId(docId);
    try {
      const res = await fetch(`/api/drive/documents/${docId}/purge`, {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error ?? "Unable to discard stored file.", "error");
        return;
      }
      setImportedDocs((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, storage_path: "" } : d))
      );
      showToast(
        `Discarded raw file for "${filename}" from Storage (extracted data & citations kept).`,
        "success"
      );
    } finally {
      setPurgingId(null);
    }
  };

  const hasActiveJobs = useMemo(
    () =>
      importedDocs.some(
        (doc) =>
          doc.processing_status === "queued" ||
          doc.processing_status === "processing" ||
          doc.latest_job?.status === "queued" ||
          doc.latest_job?.status === "running" ||
          doc.latest_ai_job?.status === "queued" ||
          doc.latest_ai_job?.status === "running"
      ),
    [importedDocs]
  );

  // Hydrate latest job telemetry and segment counts on mount
  useEffect(() => {
    if (!canUseLiveApi) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/drive/documents", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          documents?: SourceDocumentWithJob[];
        };
        if (!cancelled && Array.isArray(data.documents)) {
          setImportedDocs(data.documents);
        }
      } catch {
        // Ignore transient background refresh failure on initial mount
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canUseLiveApi]);

  // Poll every 5s only while at least one extraction job is queued or running
  useEffect(() => {
    if (!canUseLiveApi || !hasActiveJobs) return;
    const timer = window.setInterval(() => {
      void refreshImportedDocs();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [canUseLiveApi, hasActiveJobs, refreshImportedDocs]);

  const handleQueueProcess = async (docId: string, filename: string) => {
    if (!canUseLiveApi) return;
    setProcessingDocId(docId);
    try {
      const res = await fetch(`/api/drive/documents/${docId}/process`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "Failed to queue document extraction.", "error");
        await refreshImportedDocs();
        return;
      }
      showToast(`Queued extraction job for "${filename}".`, "success");
      await refreshImportedDocs();
    } catch {
      showToast("Network error while queueing extraction job.", "error");
    } finally {
      setProcessingDocId(null);
    }
  };

  const processableDocs = useMemo(
    () =>
      importedDocs.filter(
        (doc) =>
          Boolean(doc.storage_path) &&
          (doc.processing_status === "pending" ||
            doc.processing_status === "failed") &&
          doc.latest_job?.status !== "queued" &&
          doc.latest_job?.status !== "running"
      ),
    [importedDocs]
  );

  const handleQueueProcessAll = async () => {
    if (!canUseLiveApi || processableDocs.length === 0) return;
    setProcessingAll(true);
    try {
      const res = await fetch("/api/drive/documents/process-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentIds: processableDocs.map((doc) => doc.id),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          data.error ?? "Failed to queue batch extraction.",
          "error"
        );
        await refreshImportedDocs();
        return;
      }

      const queuedCount = Number(data.queuedCount ?? 0);
      const failedCount = Number(data.failedCount ?? 0);
      if (queuedCount > 0) {
        showToast(
          `Queued ${queuedCount} document(s) for extraction${
            failedCount > 0 ? ` (${failedCount} failed)` : ""
          }.`,
          "success"
        );
      } else if (failedCount > 0) {
        showToast(
          `Unable to queue ${failedCount} document(s).`,
          "error"
        );
      } else {
        showToast("All eligible documents are already queued or extracted.", "info");
      }
      await refreshImportedDocs();
    } catch {
      showToast("Network error while queueing batch extraction.", "error");
    } finally {
      setProcessingAll(false);
    }
  };

  const handleQueueAIExtract = async (docId: string, filename: string) => {
    if (!canUseLiveApi) return;
    setAiExtractingDocId(docId);
    try {
      const res = await fetch(`/api/drive/documents/${docId}/ai-extract`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error ?? "Failed to queue AI knowledge extraction.", "error");
        return;
      }
      showToast(
        `Queued AI extraction job for "${filename}". View progress in AI Extraction Results.`,
        "success"
      );
      await refreshImportedDocs();
    } catch {
      showToast("Network error while queueing AI extraction job.", "error");
    } finally {
      setAiExtractingDocId(null);
    }
  };

  const aiExtractableDocs = useMemo(
    () =>
      importedDocs.filter(
        (doc) =>
          doc.processing_status === "extracted" &&
          (doc.segment_count ?? 0) > 0 &&
          doc.latest_ai_job?.status !== "queued" &&
          doc.latest_ai_job?.status !== "running" &&
          doc.latest_ai_job?.status !== "succeeded"
      ),
    [importedDocs]
  );

  const handleQueueAIExtractAll = async () => {
    if (!canUseLiveApi || aiExtractableDocs.length === 0) return;
    setAiExtractingAll(true);
    try {
      const res = await fetch("/api/drive/documents/ai-extract-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentIds: aiExtractableDocs.map((doc) => doc.id),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(
          data.error ?? "Failed to queue batch AI extraction.",
          "error"
        );
        await refreshImportedDocs();
        return;
      }

      const queuedCount = Number(data.queuedCount ?? 0);
      const failedCount = Number(data.failedCount ?? 0);
      if (queuedCount > 0) {
        showToast(
          `Queued AI extraction for ${queuedCount} document(s)${
            failedCount > 0 ? ` (${failedCount} failed)` : ""
          }. Worker will run them one at a time.`,
          "success"
        );
      } else if (failedCount > 0) {
        showToast(
          `Unable to queue AI extraction for ${failedCount} document(s).`,
          "error"
        );
      } else {
        showToast(
          "All extracted documents already have queued or completed AI jobs.",
          "info"
        );
      }
      await refreshImportedDocs();
    } catch {
      showToast("Network error while queueing batch AI extraction.", "error");
    } finally {
      setAiExtractingAll(false);
    }
  };

  const handleOpenSegments = async (docId: string) => {
    if (!canUseLiveApi) return;
    setSegmentsModalOpen(true);
    setSegmentsModalLoading(true);
    setSegmentsModalError(null);
    setSegmentsModalData(null);
    try {
      const res = await fetch(`/api/drive/documents/${docId}/segments`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setSegmentsModalError(data.error ?? "Failed to load extracted segments.");
        return;
      }
      setSegmentsModalData({
        document: data.document as SourceDocument,
        latestJob: (data.latestJob as IngestionJob | null) ?? null,
        segments: (data.segments ?? []) as DocumentSegment[],
      });
    } catch {
      setSegmentsModalError("Network error while loading extracted segments.");
    } finally {
      setSegmentsModalLoading(false);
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
                      aria-label="Select all unimported files on this page"
                      checked={
                        paginatedSelectableFiles.length > 0 &&
                        paginatedSelectableFiles.every((f) =>
                          selectedIds.includes(f.id)
                        )
                      }
                      onChange={toggleSelectAll}
                      disabled={paginatedSelectableFiles.length === 0 || importing}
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
                        : "No PDF, DOCX, or Google Docs found in this folder."}
                    </td>
                  </tr>
                ) : (
                  paginatedDriveFiles.map((file) => {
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
                          {file.formatLabel === "Google Doc" && file.size <= 0
                            ? "Export as DOCX"
                            : formatBytes(file.size)}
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

          {(files.length > 0 || Boolean(nextPageToken)) && (
            <PaginationBar
              itemLabel="documents"
              currentPage={safeDrivePage}
              totalPages={totalDrivePages}
              pageSize={drivePageSize}
              totalLoaded={files.length}
              hasMoreRemote={Boolean(nextPageToken)}
              loading={browseLoading}
              onPageSizeChange={(nextSize) => {
                setDrivePageSize(nextSize);
                setDrivePage(1);
              }}
              onPrev={() => setDrivePage(Math.max(1, safeDrivePage - 1))}
              onNext={handleDriveNextPage}
            />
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--sage-deep)]" />
            <h4 className="font-serif text-base font-semibold">
              Imported Source Documents ({importedDocs.length})
            </h4>
          </div>
          {canUseLiveApi && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={processingAll || processableDocs.length === 0}
                onClick={handleQueueProcessAll}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-45"
                title="Queue extraction for all pending or failed documents"
              >
                {processingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>
                  {processingAll
                    ? "Queueing All..."
                    : `Process All (${processableDocs.length})`}
                </span>
              </button>
              <button
                type="button"
                disabled={aiExtractingAll || aiExtractableDocs.length === 0}
                onClick={handleQueueAIExtractAll}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sage-deep)]/40 bg-[#EFF2E6] text-[#44502A] px-3.5 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-45"
                title="Queue sequential AI extraction for extracted documents that have not yet run"
              >
                {aiExtractingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {aiExtractingAll
                    ? "Queueing AI..."
                    : `AI Extract All (${aiExtractableDocs.length})`}
                </span>
              </button>
              <button
                type="button"
                disabled={docsLoading}
                onClick={refreshImportedDocs}
                className="text-xs text-[var(--ink-soft)] hover:text-[var(--ink)] underline"
              >
                {docsLoading ? "Refreshing..." : "Sync list"}
              </button>
            </div>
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
                  <th className="py-2.5 pr-4">Extraction &amp; Progress</th>
                  <th className="py-2.5 pr-4">Segments</th>
                  <th className="py-2.5 pr-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {paginatedImportedDocs.map((doc) => {
                  const job = doc.latest_job ?? null;
                  const segCount = doc.segment_count ?? 0;
                  const meta = (job?.extraction_metadata ?? {}) as {
                    ocr_used?: boolean;
                    ocr_page_count?: number;
                  };
                  const errMsg =
                    typeof job?.error_details?.message === "string"
                      ? job.error_details.message
                      : null;
                  const isQueuedOrRunning =
                    doc.processing_status === "queued" ||
                    doc.processing_status === "processing" ||
                    job?.status === "queued" ||
                    job?.status === "running";
                  const canQueue =
                    Boolean(doc.storage_path) &&
                    !isQueuedOrRunning &&
                    doc.processing_status !== "archived" &&
                    (doc.processing_status === "pending" ||
                      doc.processing_status === "failed" ||
                      doc.processing_status === "extracted");

                  return (
                    <tr key={doc.id} className="align-top">
                      <td className="py-3 pl-3 pr-4">
                        <div className="font-medium text-[var(--ink)]">
                          {doc.filename}
                        </div>
                        <div
                          className="font-mono text-[10px] text-[var(--ink-soft)] mt-0.5"
                          title={doc.checksum}
                        >
                          sha256: {doc.checksum.slice(0, 12)}&hellip;
                        </div>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-[var(--ink-soft)]">
                        <div>{formatBytes(doc.file_size)}</div>
                        {doc.page_count != null && (
                          <div className="text-[10px]">{doc.page_count} page(s)</div>
                        )}
                      </td>
                      <td className="py-3 pr-4 min-w-[210px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              doc.processing_status === "extracted"
                                ? "border-[#6E7A4C]/45 bg-[#EFF2E6] text-[#44502A]"
                                : doc.processing_status === "failed"
                                  ? "border-[#A2503C]/45 bg-[#FBEFE8] text-[#843826]"
                                  : isQueuedOrRunning
                                    ? "border-[#BE7A2B]/45 bg-[#FBF2E4] text-[#8C5416]"
                                    : "border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)]"
                            }`}
                          >
                            {doc.processing_status}
                          </span>
                          {meta.ocr_used && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-[#6E7A4C]/45 bg-[#EFF2E6] px-2 py-0.5 text-[10px] font-medium text-[#44502A]"
                              title="Tesseract OCR fallback was applied to low-text pages"
                            >
                              <ScanText className="w-3 h-3" />
                              <span>
                                OCR
                                {typeof meta.ocr_page_count === "number" &&
                                meta.ocr_page_count > 0
                                  ? ` (${meta.ocr_page_count}p)`
                                  : ""}
                              </span>
                            </span>
                          )}
                          {job && job.retry_count > 0 && (
                            <span className="text-[10px] text-[var(--ink-soft)]">
                              retry {job.retry_count}/{job.max_retries ?? 3}
                            </span>
                          )}
                          {doc.latest_ai_job && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                doc.latest_ai_job.status === "succeeded"
                                  ? "border-[#6E7A4C]/45 bg-[#EFF2E6] text-[#44502A]"
                                  : doc.latest_ai_job.status === "failed"
                                    ? "border-[#A2503C]/45 bg-[#FBEFE8] text-[#843826]"
                                    : "border-[#BE7A2B]/45 bg-[#FBF2E4] text-[#8C5416]"
                              }`}
                            >
                              <Sparkles className="w-2.5 h-2.5" />
                              <span>
                                AI:{" "}
                                {doc.latest_ai_job.status === "running"
                                  ? `${doc.latest_ai_job.progress}%`
                                  : doc.latest_ai_job.status === "succeeded"
                                    ? `${doc.latest_ai_job.proposals_created} proposals`
                                    : doc.latest_ai_job.status}
                              </span>
                            </span>
                          )}
                        </div>

                        {isQueuedOrRunning && job && (
                          <div className="mt-1.5 space-y-1">
                            <div className="flex items-center justify-between text-[10px] text-[var(--ink-soft)]">
                              <span>Stage: {job.current_stage}</span>
                              <span>{job.progress}%</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
                              <div
                                className="h-full bg-[var(--sage-deep)] transition-all"
                                style={{
                                  width: `${Math.max(5, Math.min(100, job.progress))}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}

                        {doc.processing_status === "failed" && errMsg && (
                          <div className="mt-1 text-[11px] text-[#843826] max-w-xs">
                            {job?.failure_stage ? `[${job.failure_stage}] ` : ""}
                            {errMsg}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-[var(--ink-soft)]">
                        {segCount > 0 ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--ink)]">
                            <Layers className="w-3.5 h-3.5 text-[var(--sage-deep)]" />
                            <span>{segCount}</span>
                          </span>
                        ) : (
                          <span>—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {canQueue && canUseLiveApi && (
                            <button
                              type="button"
                              disabled={
                                processingDocId === doc.id || processingAll
                              }
                              onClick={() =>
                                handleQueueProcess(doc.id, doc.filename)
                              }
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 ${
                                doc.processing_status === "failed"
                                  ? "border border-[var(--brick)]/50 bg-[#FBEFE8] text-[var(--brick)] hover:bg-[var(--brick)] hover:text-white"
                                  : doc.processing_status === "extracted"
                                    ? "border border-[var(--line-strong)] bg-[var(--paper)] hover:bg-[var(--paper-subtle)]"
                                    : "bg-[var(--sage-deep)] text-white hover:opacity-90"
                              }`}
                            >
                              {processingDocId === doc.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : doc.processing_status === "failed" ||
                                doc.processing_status === "extracted" ? (
                                <RotateCcw className="w-3 h-3" />
                              ) : (
                                <Play className="w-3 h-3" />
                              )}
                              <span>
                                {processingDocId === doc.id
                                  ? "Queueing..."
                                  : doc.processing_status === "failed"
                                    ? "Retry"
                                    : doc.processing_status === "extracted"
                                      ? "Re-run"
                                      : "Process"}
                              </span>
                            </button>
                          )}

                          {(segCount > 0 ||
                            doc.processing_status === "extracted") &&
                            canUseLiveApi && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenSegments(doc.id)}
                                  className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--paper-subtle)]"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Segments</span>
                                </button>
                                {doc.processing_status === "extracted" && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={
                                        aiExtractingDocId === doc.id ||
                                        aiExtractingAll ||
                                        doc.latest_ai_job?.status === "queued" ||
                                        doc.latest_ai_job?.status === "running"
                                      }
                                      onClick={() =>
                                        handleQueueAIExtract(doc.id, doc.filename)
                                      }
                                      className="inline-flex items-center gap-1 rounded-full border border-[var(--sage-deep)]/40 bg-[#EFF2E6] text-[#44502A] px-2.5 py-1 text-[11px] font-medium hover:opacity-90 disabled:opacity-50"
                                    >
                                      {aiExtractingDocId === doc.id ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Sparkles className="w-3 h-3" />
                                      )}
                                      <span>
                                        {aiExtractingDocId === doc.id
                                          ? "Queueing AI..."
                                          : "AI Extract"}
                                      </span>
                                    </button>
                                    <Link
                                      href={`/admin/extractions?doc=${doc.id}`}
                                      className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--paper-subtle)]"
                                    >
                                      <span>AI Results</span>
                                    </Link>
                                  </>
                                )}
                              </>
                            )}

                          {doc.drive_web_view_link && (
                            <a
                              href={doc.drive_web_view_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-1.5 py-1 text-[var(--ink-soft)] hover:text-[var(--ink)]"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Drive</span>
                            </a>
                          )}
                          {doc.storage_path ? (
                            <>
                              {doc.processing_status === "extracted" &&
                                canUseLiveApi && (
                                  <button
                                    type="button"
                                    disabled={purgingId === doc.id}
                                    onClick={() =>
                                      handlePurgeStoredFile(doc.id, doc.filename)
                                    }
                                    className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-soft)] hover:text-[var(--brick)] hover:border-[var(--brick)]/40 disabled:opacity-50"
                                    title="Discard raw binary from Storage while keeping extracted segments & citations"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>
                                      {purgingId === doc.id
                                        ? "Discarding..."
                                        : "Discard File"}
                                    </span>
                                  </button>
                                )}
                              <button
                                type="button"
                                disabled={downloadingId === doc.id || !canUseLiveApi}
                                onClick={() => handleSecureDownload(doc.id)}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--paper-subtle)] disabled:opacity-50"
                              >
                                <Download className="w-3 h-3" />
                                <span>
                                  {downloadingId === doc.id
                                    ? "Signing..."
                                    : "Download"}
                                </span>
                              </button>
                            </>
                          ) : (
                            <span
                              className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 text-[10px] text-[var(--ink-soft)]"
                              title="Raw binary discarded from Storage after extraction; open in Google Drive if needed."
                            >
                              Raw file purged
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {importedDocs.length > 0 && (
          <PaginationBar
            itemLabel="imported documents"
            currentPage={safeDocsPage}
            totalPages={totalDocsPages}
            pageSize={docsPageSize}
            totalLoaded={importedDocs.length}
            onPageSizeChange={(nextSize) => {
              setDocsPageSize(nextSize);
              setDocsPage(1);
            }}
            onPrev={() => setDocsPage(Math.max(1, safeDocsPage - 1))}
            onNext={() => setDocsPage(Math.min(totalDocsPages, safeDocsPage + 1))}
          />
        )}
      </div>

      {/* Extracted Segments Viewer Modal */}
      {segmentsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Extracted Document Segments"
        >
          <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] shadow-xl overflow-hidden">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] bg-[var(--paper)] px-6 py-4">
              <div>
                <h4 className="font-serif text-lg font-semibold text-[var(--ink)]">
                  {segmentsModalData?.document.filename ??
                    "Extracted Document Segments"}
                </h4>
                {segmentsModalData && (
                  <p className="text-xs text-[var(--ink-soft)] mt-0.5">
                    {segmentsModalData.segments.length} segment(s)
                    {" · "}
                    {segmentsModalData.document.page_count != null
                      ? `${segmentsModalData.document.page_count} page(s)`
                      : "Reflowable layout (no fixed pages)"}
                    {Boolean(
                      segmentsModalData.latestJob?.extraction_metadata?.ocr_used
                    ) && " · OCR fallback applied"}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSegmentsModalOpen(false)}
                className="rounded-full p-1.5 text-[var(--ink-soft)] hover:bg-[var(--paper-subtle)] hover:text-[var(--ink)]"
                aria-label="Close segments modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {segmentsModalLoading ? (
                <div className="flex items-center justify-center py-12 text-xs text-[var(--ink-soft)] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading extracted segments...</span>
                </div>
              ) : segmentsModalError ? (
                <div className="rounded-xl border border-[#A2503C]/40 bg-[#FBEFE8] px-4 py-3 text-xs text-[#843826]">
                  {segmentsModalError}
                </div>
              ) : segmentsModalData && segmentsModalData.segments.length === 0 ? (
                <p className="text-xs text-[var(--ink-soft)] italic">
                  No extracted segments found for this document yet.
                </p>
              ) : (
                segmentsModalData?.segments.map((seg) => {
                  const blocks = Array.isArray(
                    (seg.structured_extraction as { blocks?: unknown[] })
                      ?.blocks
                  )
                    ? ((
                        seg.structured_extraction as {
                          blocks: Array<{
                            type?: string;
                            rows?: string[][];
                          }>;
                        }
                      ).blocks ?? [])
                    : [];
                  const tables = blocks.filter(
                    (b) => b.type === "table" && Array.isArray(b.rows)
                  );
                  const pageLabel =
                    seg.start_page != null && seg.end_page != null
                      ? seg.start_page === seg.end_page
                        ? `Page ${seg.start_page}`
                        : `Pages ${seg.start_page}–${seg.end_page}`
                      : "DOCX (no fixed page)";

                  return (
                    <div
                      key={seg.id}
                      className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[var(--paper-subtle)] px-2 py-0.5 font-mono text-[11px] font-semibold">
                            #{seg.segment_order + 1}
                          </span>
                          <span className="font-serif text-sm font-semibold text-[var(--ink)]">
                            {seg.detected_heading || "Untitled Section"}
                          </span>
                        </div>
                        <span className="rounded-full border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-0.5 text-[11px] text-[var(--ink-soft)]">
                          {pageLabel}
                        </span>
                      </div>

                      <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] p-3 text-xs leading-relaxed whitespace-pre-wrap text-[var(--ink)]">
                        {seg.extracted_text}
                      </div>

                      {tables.map((tbl, tIdx) => (
                        <div
                          key={tIdx}
                          className="overflow-x-auto rounded-lg border border-[var(--line)]"
                        >
                          <table className="w-full text-left border-collapse text-[11px]">
                            <tbody>
                              {(tbl.rows ?? []).map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={
                                    rIdx === 0
                                      ? "bg-[var(--paper-subtle)] font-semibold border-b border-[var(--line)]"
                                      : "border-b border-[var(--line)] last:border-b-0"
                                  }
                                >
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="px-2.5 py-1.5">
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}

                      <details className="text-[11px] text-[var(--ink-soft)]">
                        <summary className="cursor-pointer hover:text-[var(--ink)]">
                          Inspect structured JSON payload
                        </summary>
                        <pre className="mt-2 max-h-48 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] p-2.5 font-mono text-[10px]">
                          {JSON.stringify(seg.structured_extraction, null, 2)}
                        </pre>
                      </details>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
