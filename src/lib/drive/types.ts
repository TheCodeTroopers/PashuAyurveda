import type { SourceMimeType } from "../types";

export const SUPPORTED_DRIVE_MIME_TYPES: Record<
  SourceMimeType,
  { label: "PDF" | "DOCX"; extensions: string[] }
> = {
  "application/pdf": {
    label: "PDF",
    extensions: [".pdf"],
  },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    label: "DOCX",
    extensions: [".docx"],
  },
};

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string;
  webViewLink: string;
  parents: string[];
  trashed: boolean;
  md5Checksum?: string;
}

export interface DriveBrowseFolder {
  id: string;
  name: string;
  modifiedTime: string;
}

export interface DriveBrowseFile {
  id: string;
  name: string;
  mimeType: SourceMimeType;
  formatLabel: "PDF" | "DOCX" | "Google Doc";
  size: number;
  modifiedTime: string;
  webViewLink: string;
  existingImport: {
    id: string;
    processing_status: string;
    filename: string;
    checksum: string;
    created_at: string;
  } | null;
}

export interface DriveConnectionStatus {
  configured: boolean;
  connected: boolean;
  folderSelected: boolean;
  googleEmail: string | null;
  rootFolderId: string | null;
  rootFolderName: string | null;
  maxFileSizeMb: number;
  migrationRequired?: boolean;
  error?: string;
}

export interface DriveBrowseResult {
  folder: {
    id: string;
    name: string;
  };
  rootFolderId: string;
  folders: DriveBrowseFolder[];
  files: DriveBrowseFile[];
  nextPageToken: string | null;
}

export type DocumentImportOutcome =
  | "imported"
  | "duplicate_drive_id"
  | "duplicate_checksum"
  | "archived_exists"
  | "rejected"
  | "failed";

export interface DocumentImportResult {
  driveFileId: string;
  filename: string;
  outcome: DocumentImportOutcome;
  message: string;
  sourceDocumentId?: string;
  storagePath?: string;
  checksum?: string;
  fileSize?: number;
  previouslyArchivedMatch?: boolean;
}
