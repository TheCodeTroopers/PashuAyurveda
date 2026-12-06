import { getDriveOAuthServerConfig } from "./config";
import {
  SUPPORTED_DRIVE_MIME_TYPES,
  type DriveBrowseFolder,
  type DriveItem,
} from "./types";
import type { SourceMimeType } from "../types";

const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";
export const GOOGLE_DOC_MIME_TYPE = "application/vnd.google-apps.document";
export const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

export class DriveClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = "DRIVE_ERROR") {
    super(message);
    this.name = "DriveClientError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isValidDriveId(id: string): boolean {
  return DRIVE_ID_REGEX.test(id);
}

/**
 * Extracts a Google Drive folder/file ID from either a raw ID or a Drive URL.
 */
export function extractDriveIdFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (isValidDriveId(trimmed)) return trimmed;

  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{8,128})/);
  if (folderMatch && isValidDriveId(folderMatch[1])) return folderMatch[1];

  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{8,128})/);
  if (idParamMatch && isValidDriveId(idParamMatch[1])) return idParamMatch[1];

  return null;
}

export function isSupportedDriveMimeType(
  mimeType: string
): mimeType is SourceMimeType | typeof GOOGLE_DOC_MIME_TYPE {
  return (
    mimeType === GOOGLE_DOC_MIME_TYPE ||
    Object.prototype.hasOwnProperty.call(SUPPORTED_DRIVE_MIME_TYPES, mimeType)
  );
}

export function isGoogleDocMimeType(mimeType: string): boolean {
  return mimeType === GOOGLE_DOC_MIME_TYPE;
}

export function normalizeImportedFilename(
  filename: string,
  mimeType: string
): string {
  const trimmed = filename.trim() || "document";
  if (mimeType === GOOGLE_DOC_MIME_TYPE) {
    return trimmed.toLowerCase().endsWith(".docx")
      ? trimmed
      : `${trimmed}.docx`;
  }
  return trimmed;
}

export function validateFilenameExtension(
  filename: string,
  mimeType: SourceMimeType
): boolean {
  const lower = filename.trim().toLowerCase();
  const allowed = SUPPORTED_DRIVE_MIME_TYPES[mimeType]?.extensions ?? [];
  return allowed.some((ext) => lower.endsWith(ext));
}

export interface DriveClientDeps {
  accessToken: string;
  rootFolderId?: string;
  maxFileSizeBytes?: number;
  maxFileSizeMb?: number;
  fetchImpl?: typeof fetch;
}

export class GoogleDriveClient {
  private readonly fetchImpl: typeof fetch;
  private readonly accessToken: string;
  private readonly rootFolderId: string;
  private readonly maxFileSizeBytes: number;
  private readonly maxFileSizeMb: number;

  constructor(deps: DriveClientDeps) {
    const envCfg = getDriveOAuthServerConfig();
    this.fetchImpl = deps.fetchImpl ?? fetch;
    this.accessToken = deps.accessToken;
    this.rootFolderId = (deps.rootFolderId ?? "").trim();
    this.maxFileSizeBytes = deps.maxFileSizeBytes ?? envCfg.maxFileSizeBytes;
    this.maxFileSizeMb = deps.maxFileSizeMb ?? envCfg.maxFileSizeMb;
  }

  public getRootFolderId(): string {
    return this.rootFolderId;
  }

  public getMaxFileSizeBytes(): number {
    return this.maxFileSizeBytes;
  }

  public getMaxFileSizeMb(): number {
    return this.maxFileSizeMb;
  }

  private async driveGetJson<T>(pathAndQuery: string): Promise<T> {
    if (!this.accessToken) {
      throw new DriveClientError(
        "Google Drive access token is missing. Please connect Google Drive.",
        401,
        "DRIVE_NOT_CONNECTED"
      );
    }

    const res = await this.fetchImpl(`${DRIVE_API_BASE}${pathAndQuery}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
      cache: "no-store",
    });

    if (res.status === 401) {
      throw new DriveClientError(
        "Google Drive session expired. Please reconnect Google Drive.",
        401,
        "DRIVE_UNAUTHORIZED"
      );
    }
    if (res.status === 404 || res.status === 410) {
      throw new DriveClientError(
        "Requested Google Drive file or folder was not found or has been deleted.",
        404,
        "DRIVE_NOT_FOUND"
      );
    }
    if (res.status === 403) {
      throw new DriveClientError(
        "Google account does not have read permission for this Google Drive resource.",
        403,
        "DRIVE_FORBIDDEN"
      );
    }
    if (!res.ok) {
      throw new DriveClientError(
        `Google Drive API request failed (${res.status}).`,
        502,
        "DRIVE_API_ERROR"
      );
    }
    return (await res.json()) as T;
  }

  public async fetchRawItem(itemId: string): Promise<DriveItem> {
    if (!isValidDriveId(itemId)) {
      throw new DriveClientError(
        "Invalid Google Drive ID format.",
        400,
        "INVALID_DRIVE_ID"
      );
    }

    const fields =
      "id,name,mimeType,size,modifiedTime,webViewLink,parents,trashed,md5Checksum";
    const raw = await this.driveGetJson<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      modifiedTime?: string;
      webViewLink?: string;
      parents?: string[];
      trashed?: boolean;
      md5Checksum?: string;
    }>(
      `/files/${encodeURIComponent(itemId)}?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`
    );

    return {
      id: raw.id,
      name: raw.name,
      mimeType: raw.mimeType,
      size: Number(raw.size ?? 0),
      modifiedTime: raw.modifiedTime ?? "",
      webViewLink:
        raw.webViewLink ?? `https://drive.google.com/file/d/${raw.id}/view`,
      parents: Array.isArray(raw.parents) ? raw.parents : [],
      trashed: Boolean(raw.trashed),
      md5Checksum: raw.md5Checksum,
    };
  }

  /**
   * Lists folders visible to the connected admin so they can designate
   * the Pashu Ayurveda source folder inside the Admin panel.
   */
  public async listSelectableFolders(params?: {
    search?: string;
    pageToken?: string;
    pageSize?: number;
  }): Promise<{ folders: DriveBrowseFolder[]; nextPageToken: string | null }> {
    const safePageSize = Math.min(Math.max(params?.pageSize ?? 25, 1), 100);
    const clauses = [
      `mimeType = '${FOLDER_MIME_TYPE}'`,
      "trashed = false",
    ];
    const searchClean = (params?.search ?? "").trim().replace(/'/g, "\\'");
    if (searchClean) {
      clauses.push(`name contains '${searchClean}'`);
    }

    const queryParams = new URLSearchParams({
      q: clauses.join(" and "),
      fields: "nextPageToken,files(id,name,modifiedTime)",
      orderBy: "name",
      pageSize: String(safePageSize),
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (params?.pageToken) {
      queryParams.set("pageToken", params.pageToken);
    }

    const res = await this.driveGetJson<{
      nextPageToken?: string;
      files?: Array<{ id: string; name: string; modifiedTime?: string }>;
    }>(`/files?${queryParams.toString()}`);

    return {
      folders: (res.files ?? []).map((f) => ({
        id: f.id,
        name: f.name,
        modifiedTime: f.modifiedTime ?? "",
      })),
      nextPageToken: res.nextPageToken ?? null,
    };
  }

  public async verifyDesignatedFolder(folderId: string): Promise<{
    id: string;
    name: string;
  }> {
    const folder = await this.fetchRawItem(folderId);
    if (folder.trashed) {
      throw new DriveClientError(
        "Designated Google Drive folder is in the trash.",
        404,
        "DRIVE_TRASHED"
      );
    }
    if (folder.mimeType !== FOLDER_MIME_TYPE) {
      throw new DriveClientError(
        "Selected Google Drive item is not a folder.",
        400,
        "DRIVE_NOT_A_FOLDER"
      );
    }
    return { id: folder.id, name: folder.name };
  }

  /**
   * Walks Drive parent links upward from `itemId` to verify it is equal to or
   * nested inside the admin's designated `rootFolderId`.
   */
  public async assertInsideConfiguredFolder(
    itemId: string
  ): Promise<DriveItem> {
    if (!this.rootFolderId) {
      throw new DriveClientError(
        "No designated Google Drive folder is selected yet.",
        400,
        "DRIVE_FOLDER_NOT_SELECTED"
      );
    }

    const target = await this.fetchRawItem(itemId);
    if (target.trashed) {
      throw new DriveClientError(
        "Target Google Drive file or folder is in the trash.",
        404,
        "DRIVE_TRASHED"
      );
    }

    if (target.id === this.rootFolderId) {
      return target;
    }

    const visited = new Set<string>([target.id]);
    let frontier = [...target.parents];
    let depth = 0;

    while (frontier.length > 0 && depth < 12) {
      if (frontier.includes(this.rootFolderId)) {
        return target;
      }

      const nextFrontier: string[] = [];
      for (const parentId of frontier) {
        if (visited.has(parentId)) continue;
        visited.add(parentId);

        const parent = await this.fetchRawItem(parentId).catch(() => null);
        if (!parent || parent.trashed) continue;
        if (parent.id === this.rootFolderId) {
          return target;
        }
        nextFrontier.push(...parent.parents);
      }
      frontier = nextFrontier;
      depth += 1;
    }

    throw new DriveClientError(
      "Access denied: requested resource is outside the designated Google Drive folder.",
      403,
      "DRIVE_OUTSIDE_ROOT"
    );
  }

  public async listFolderContents(params?: {
    folderId?: string;
    pageToken?: string;
    pageSize?: number;
  }): Promise<{
    folder: { id: string; name: string };
    folders: DriveBrowseFolder[];
    rawFiles: DriveItem[];
    nextPageToken: string | null;
  }> {
    if (!this.rootFolderId) {
      throw new DriveClientError(
        "Please select a designated Google Drive folder in the Admin panel first.",
        400,
        "DRIVE_FOLDER_NOT_SELECTED"
      );
    }

    const targetFolderId = params?.folderId?.trim() || this.rootFolderId;
    const folder = await this.assertInsideConfiguredFolder(targetFolderId);
    if (folder.mimeType !== FOLDER_MIME_TYPE) {
      throw new DriveClientError(
        "Requested folderId is not a folder.",
        400,
        "DRIVE_NOT_A_FOLDER"
      );
    }

    const safePageSize = Math.min(Math.max(params?.pageSize ?? 100, 1), 100);
    const q = [
      `'${targetFolderId}' in parents`,
      "trashed = false",
      `(mimeType = '${FOLDER_MIME_TYPE}' or mimeType = 'application/pdf' or mimeType = '${DOCX_MIME_TYPE}' or mimeType = '${GOOGLE_DOC_MIME_TYPE}')`,
    ].join(" and ");

    const queryParams = new URLSearchParams({
      q,
      fields:
        "nextPageToken,files(id,name,mimeType,size,modifiedTime,webViewLink,parents,trashed,md5Checksum)",
      orderBy: "folder,name",
      pageSize: String(safePageSize),
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });

    if (params?.pageToken) {
      queryParams.set("pageToken", params.pageToken);
    }

    const res = await this.driveGetJson<{
      nextPageToken?: string;
      files?: Array<{
        id: string;
        name: string;
        mimeType: string;
        size?: string;
        modifiedTime?: string;
        webViewLink?: string;
        parents?: string[];
        trashed?: boolean;
        md5Checksum?: string;
      }>;
    }>(`/files?${queryParams.toString()}`);

    const folders: DriveBrowseFolder[] = [];
    const rawFiles: DriveItem[] = [];

    for (const f of res.files ?? []) {
      if (f.mimeType === FOLDER_MIME_TYPE) {
        folders.push({
          id: f.id,
          name: f.name,
          modifiedTime: f.modifiedTime ?? "",
        });
      } else {
        rawFiles.push({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          size: Number(f.size ?? 0),
          modifiedTime: f.modifiedTime ?? "",
          webViewLink:
            f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`,
          parents: Array.isArray(f.parents) ? f.parents : [],
          trashed: Boolean(f.trashed),
          md5Checksum: f.md5Checksum,
        });
      }
    }

    return {
      folder: { id: folder.id, name: folder.name },
      folders,
      rawFiles,
      nextPageToken: res.nextPageToken ?? null,
    };
  }

  public async downloadFileBuffer(
    fileId: string,
    maxBytes = this.maxFileSizeBytes,
    sourceMimeType?: string
  ): Promise<Buffer> {
    const endpoint =
      sourceMimeType === GOOGLE_DOC_MIME_TYPE
        ? `${DRIVE_API_BASE}/files/${encodeURIComponent(
            fileId
          )}/export?mimeType=${encodeURIComponent(
            DOCX_MIME_TYPE
          )}&supportsAllDrives=true`
        : `${DRIVE_API_BASE}/files/${encodeURIComponent(
            fileId
          )}?alt=media&supportsAllDrives=true`;

    const res = await this.fetchImpl(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
      },
      cache: "no-store",
    });

    if (res.status === 404 || res.status === 410) {
      throw new DriveClientError(
        "Document is unavailable or was deleted from Google Drive.",
        404,
        "DRIVE_NOT_FOUND"
      );
    }
    if (!res.ok) {
      throw new DriveClientError(
        `Failed to download file from Google Drive (${res.status}).`,
        502,
        "DRIVE_DOWNLOAD_FAILED"
      );
    }

    const contentLengthHeader = res.headers.get("content-length");
    if (contentLengthHeader && Number(contentLengthHeader) > maxBytes) {
      throw new DriveClientError(
        `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
        413,
        "FILE_TOO_LARGE"
      );
    }

    if (!res.body) {
      const ab = await res.arrayBuffer();
      if (ab.byteLength > maxBytes) {
        throw new DriveClientError(
          `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
          413,
          "FILE_TOO_LARGE"
        );
      }
      return Buffer.from(ab);
    }

    const reader = res.body.getReader();
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new DriveClientError(
          `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`,
          413,
          "FILE_TOO_LARGE"
        );
      }
      chunks.push(Buffer.from(value));
    }

    return Buffer.concat(chunks, totalBytes);
  }
}
