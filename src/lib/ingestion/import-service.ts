import crypto from "node:crypto";
import {
  DOCX_MIME_TYPE,
  DriveClientError,
  isGoogleDocMimeType,
  isSupportedDriveMimeType,
  isValidDriveId,
  normalizeImportedFilename,
  validateFilenameExtension,
} from "../drive/client";
import type { DocumentImportResult, DriveItem } from "../drive/types";
import type { SourceMimeType } from "../types";

export const SOURCE_DOCUMENTS_BUCKET = "source-documents";

export interface ExistingSourceRecord {
  id: string;
  filename: string;
  drive_file_id: string | null;
  checksum: string;
  processing_status: string;
  storage_path: string;
}

export interface StorageInsertPort {
  findByDriveFileId(driveFileId: string): Promise<ExistingSourceRecord | null>;
  findActiveByChecksum(checksum: string): Promise<ExistingSourceRecord | null>;
  hasArchivedChecksum(checksum: string): Promise<boolean>;
  uploadBinary(params: {
    path: string;
    buffer: Buffer;
    contentType: string;
  }): Promise<{ error: string | null }>;
  removeBinary(path: string): Promise<void>;
  insertSourceDocument(row: {
    filename: string;
    drive_file_id: string;
    drive_web_view_link: string;
    mime_type: SourceMimeType;
    file_size: number;
    checksum: string;
    storage_path: string;
    processing_status: "pending";
    uploaded_by: string;
  }): Promise<{
    id: string | null;
    errorCode?: string;
    errorMessage?: string;
  }>;
  writeAuditLog(params: {
    actorId: string;
    actorEmail: string;
    action: string;
    targetId: string;
    details: Record<string, unknown>;
  }): Promise<void>;
}

export interface DriveFetchPort {
  getMaxFileSizeBytes(): number;
  assertInsideConfiguredFolder(itemId: string): Promise<DriveItem>;
  downloadFileBuffer(
    fileId: string,
    maxBytes?: number,
    sourceMimeType?: string
  ): Promise<Buffer>;
}

export function sanitizeStorageFilename(filename: string): string {
  const base = filename
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return (base || "document").slice(0, 120);
}

export function buildCollisionResistantStoragePath(
  driveFileId: string,
  filename: string
): string {
  const safeName = sanitizeStorageFilename(filename);
  const suffix = crypto.randomUUID().slice(0, 8);
  return `drive/${driveFileId}/${Date.now()}-${suffix}-${safeName}`;
}

export function verifyBinaryMagicBytes(
  buffer: Buffer,
  mimeType: SourceMimeType
): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === "application/pdf") {
    return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  // DOCX is an OpenXML ZIP archive starting with PK\x03\x04
  return (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

export function computeSha256Hex(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export async function importSingleDriveDocument(params: {
  driveFileId: string;
  actorId: string;
  actorEmail: string;
  drive: DriveFetchPort;
  store: StorageInsertPort;
}): Promise<DocumentImportResult> {
  const { driveFileId, actorId, actorEmail, drive, store } = params;

  if (!isValidDriveId(driveFileId)) {
    return {
      driveFileId,
      filename: driveFileId,
      outcome: "rejected",
      message: "Invalid Google Drive file ID format.",
    };
  }

  let meta: DriveItem;
  try {
    meta = await drive.assertInsideConfiguredFolder(driveFileId);
  } catch (err) {
    const message =
      err instanceof DriveClientError
        ? err.message
        : "Unable to inspect file in configured Google Drive folder.";
    return {
      driveFileId,
      filename: driveFileId,
      outcome:
        err instanceof DriveClientError &&
        (err.code === "DRIVE_OUTSIDE_ROOT" || err.code === "INVALID_DRIVE_ID")
          ? "rejected"
          : "failed",
      message,
    };
  }

  if (!isSupportedDriveMimeType(meta.mimeType)) {
    return {
      driveFileId,
      filename: meta.name,
      outcome: "rejected",
      message: `Unsupported MIME type (${meta.mimeType}). Only PDF, DOCX, and Google Docs files are accepted.`,
    };
  }

  const isGoogleDoc = isGoogleDocMimeType(meta.mimeType);
  const targetMimeType: SourceMimeType = isGoogleDoc
    ? DOCX_MIME_TYPE
    : (meta.mimeType as SourceMimeType);
  const normalizedFilename = normalizeImportedFilename(meta.name, meta.mimeType);

  if (!isGoogleDoc && !validateFilenameExtension(meta.name, targetMimeType)) {
    return {
      driveFileId,
      filename: normalizedFilename,
      outcome: "rejected",
      message: `Filename extension does not match declared MIME type (${meta.mimeType}).`,
    };
  }

  const maxBytes = drive.getMaxFileSizeBytes();
  if (meta.size > maxBytes) {
    return {
      driveFileId,
      filename: normalizedFilename,
      outcome: "rejected",
      message: `File size (${(meta.size / (1024 * 1024)).toFixed(1)} MB) exceeds the configured ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
    };
  }

  // Case 1 & 3: Check existing drive_file_id before downloading binary
  const existingByDriveId = await store.findByDriveFileId(driveFileId);
  if (existingByDriveId) {
    if (existingByDriveId.processing_status === "archived") {
      return {
        driveFileId,
        filename: normalizedFilename,
        outcome: "archived_exists",
        sourceDocumentId: existingByDriveId.id,
        checksum: existingByDriveId.checksum,
        message: `This Drive file was previously archived (${existingByDriveId.filename}). Restore or inspect it instead of silently overwriting.`,
      };
    }
    return {
      driveFileId,
      filename: normalizedFilename,
      outcome: "duplicate_drive_id",
      sourceDocumentId: existingByDriveId.id,
      checksum: existingByDriveId.checksum,
      message: `Already imported as "${existingByDriveId.filename}" (status: ${existingByDriveId.processing_status}).`,
    };
  }

  let buffer: Buffer;
  try {
    buffer = await drive.downloadFileBuffer(driveFileId, maxBytes, meta.mimeType);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Download from Google Drive failed.";
    return {
      driveFileId,
      filename: normalizedFilename,
      outcome:
        err instanceof DriveClientError && err.code === "FILE_TOO_LARGE"
          ? "rejected"
          : "failed",
      message,
    };
  }

  if (buffer.length === 0) {
    return {
      driveFileId,
      filename: normalizedFilename,
      outcome: "rejected",
      message: "Downloaded document is empty (0 bytes).",
    };
  }

  if (!verifyBinaryMagicBytes(buffer, targetMimeType)) {
    return {
      driveFileId,
      filename: normalizedFilename,
      outcome: "rejected",
      message: `File signature bytes do not match declared format (${targetMimeType}).`,
    };
  }

  const checksum = computeSha256Hex(buffer);

  // Case 2: Check active duplicate by SHA-256 checksum across all Drive files
  const existingByChecksum = await store.findActiveByChecksum(checksum);
  if (existingByChecksum) {
    return {
      driveFileId,
      filename: normalizedFilename,
      outcome: "duplicate_checksum",
      sourceDocumentId: existingByChecksum.id,
      checksum,
      fileSize: buffer.length,
      message: `Identical content (SHA-256) already exists as "${existingByChecksum.filename}".`,
    };
  }

  const previouslyArchivedMatch = await store.hasArchivedChecksum(checksum);

  const storagePath = buildCollisionResistantStoragePath(
    driveFileId,
    normalizedFilename
  );
  const uploadRes = await store.uploadBinary({
    path: storagePath,
    buffer,
    contentType: targetMimeType,
  });

  if (uploadRes.error) {
    await store.writeAuditLog({
      actorId,
      actorEmail,
      action: "source_document.import_failed",
      targetId: driveFileId,
      details: {
        filename: normalizedFilename,
        stage: "storage_upload",
        error: uploadRes.error,
      },
    });
    return {
      driveFileId,
      filename: normalizedFilename,
      outcome: "failed",
      checksum,
      fileSize: buffer.length,
      message: `Private storage upload failed: ${uploadRes.error}`,
    };
  }

  const insertRes = await store.insertSourceDocument({
    filename: normalizedFilename,
    drive_file_id: driveFileId,
    drive_web_view_link: meta.webViewLink,
    mime_type: targetMimeType,
    file_size: buffer.length,
    checksum,
    storage_path: storagePath,
    processing_status: "pending",
    uploaded_by: actorId,
  });

  if (insertRes.errorMessage || !insertRes.id) {
    // Always clean up orphaned storage object when DB insert fails
    await store.removeBinary(storagePath);

    // Case 4: Concurrent duplicate caught by Postgres unique constraint (23505)
    if (insertRes.errorCode === "23505") {
      const winnerByDrive = await store.findByDriveFileId(driveFileId);
      if (winnerByDrive) {
        return {
          driveFileId,
          filename: normalizedFilename,
          outcome:
            winnerByDrive.processing_status === "archived"
              ? "archived_exists"
              : "duplicate_drive_id",
          sourceDocumentId: winnerByDrive.id,
          checksum,
          message: "Concurrent import detected: this Drive file was just imported by another session.",
        };
      }
      const winnerByChecksum = await store.findActiveByChecksum(checksum);
      return {
        driveFileId,
        filename: normalizedFilename,
        outcome: "duplicate_checksum",
        sourceDocumentId: winnerByChecksum?.id,
        checksum,
        message: "Concurrent import detected: identical document checksum was just committed.",
      };
    }

    await store.writeAuditLog({
      actorId,
      actorEmail,
      action: "source_document.import_failed",
      targetId: driveFileId,
      details: {
        filename: normalizedFilename,
        stage: "database_insert",
        error: insertRes.errorMessage ?? "Insert failed",
      },
    });

    return {
      driveFileId,
      filename: normalizedFilename,
      outcome: "failed",
      checksum,
      fileSize: buffer.length,
      message: `Database record insert failed (orphaned storage object removed): ${insertRes.errorMessage ?? "Unknown error"}`,
    };
  }

  await store.writeAuditLog({
    actorId,
    actorEmail,
    action: "source_document.import",
    targetId: insertRes.id,
    details: {
      filename: normalizedFilename,
      drive_file_id: driveFileId,
      mime_type: targetMimeType,
      source_mime_type: meta.mimeType,
      file_size: buffer.length,
      checksum,
      storage_path: storagePath,
      previously_archived_match: previouslyArchivedMatch,
    },
  });

  return {
    driveFileId,
    filename: normalizedFilename,
    outcome: "imported",
    sourceDocumentId: insertRes.id,
    storagePath,
    checksum,
    fileSize: buffer.length,
    previouslyArchivedMatch,
    message: previouslyArchivedMatch
      ? "Imported successfully (matched checksum of a previously archived document)."
      : "Imported securely into private storage.",
  };
}

export async function importDriveDocumentsBatch(params: {
  fileIds: string[];
  actorId: string;
  actorEmail: string;
  drive: DriveFetchPort;
  store: StorageInsertPort;
}): Promise<DocumentImportResult[]> {
  const { drive } = params;
  const uniqueIds = Array.from(new Set(params.fileIds.map((id) => id.trim()).filter(Boolean)));
  const results: DocumentImportResult[] = [];

  for (const driveFileId of uniqueIds) {
    const res = await importSingleDriveDocument({
      driveFileId,
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      drive,
      store: params.store,
    });
    results.push(res);
  }

  return results;
}
