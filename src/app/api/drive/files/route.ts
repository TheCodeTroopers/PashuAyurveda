import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  DOCX_MIME_TYPE,
  DriveClientError,
  isGoogleDocMimeType,
  isSupportedDriveMimeType,
  isValidDriveId,
  normalizeImportedFilename,
} from "@/lib/drive/client";
import { getAdminDriveClientFromDb } from "@/lib/drive/oauth";
import {
  SUPPORTED_DRIVE_MIME_TYPES,
  type DriveBrowseFile,
  type DriveBrowseResult,
} from "@/lib/drive/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const userId = auth.session.user!.id;
  const rl = checkRateLimit({
    key: `drive_browse:${userId}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many Drive browse requests. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const folderIdParam = searchParams.get("folderId")?.trim() || undefined;
  const pageToken = searchParams.get("pageToken")?.trim() || undefined;
  const pageSizeRaw = Number(searchParams.get("pageSize") ?? "100");
  const pageSize = Number.isFinite(pageSizeRaw) ? pageSizeRaw : 100;

  if (folderIdParam && !isValidDriveId(folderIdParam)) {
    return NextResponse.json(
      { error: "Invalid folderId parameter." },
      { status: 400 }
    );
  }

  try {
    const { client: drive } = await getAdminDriveClientFromDb({
      db: auth.db,
      adminUserId: userId,
    });

    const listed = await drive.listFolderContents({
      folderId: folderIdParam,
      pageToken,
      pageSize,
    });

    const fileIds = listed.rawFiles.map((f) => f.id);
    const existingMap = new Map<
      string,
      {
        id: string;
        processing_status: string;
        filename: string;
        checksum: string;
        created_at: string;
      }
    >();

    if (fileIds.length > 0) {
      const { data: existingRows } = await auth.db
        .from("source_documents")
        .select(
          "id, drive_file_id, processing_status, filename, checksum, created_at"
        )
        .in("drive_file_id", fileIds);

      for (const row of existingRows ?? []) {
        const r = row as {
          id: string;
          drive_file_id: string | null;
          processing_status: string;
          filename: string;
          checksum: string;
          created_at: string;
        };
        if (r.drive_file_id) {
          existingMap.set(r.drive_file_id, {
            id: r.id,
            processing_status: r.processing_status,
            filename: r.filename,
            checksum: r.checksum,
            created_at: r.created_at,
          });
        }
      }
    }

    const files: DriveBrowseFile[] = listed.rawFiles
      .filter(
        (f) => isSupportedDriveMimeType(f.mimeType) || isGoogleDocMimeType(f.mimeType)
      )
      .map((f) => {
        const isGDoc = isGoogleDocMimeType(f.mimeType);
        const mime = isGDoc
          ? DOCX_MIME_TYPE
          : (f.mimeType as keyof typeof SUPPORTED_DRIVE_MIME_TYPES);
        return {
          id: f.id,
          name: isGDoc ? normalizeImportedFilename(f.name, f.mimeType) : f.name,
          mimeType: mime,
          formatLabel: isGDoc
            ? "Google Doc"
            : SUPPORTED_DRIVE_MIME_TYPES[mime].label,
          size: f.size,
          modifiedTime: f.modifiedTime,
          webViewLink: f.webViewLink,
          existingImport: existingMap.get(f.id) ?? null,
        };
      });

    const payload: DriveBrowseResult = {
      folder: listed.folder,
      rootFolderId: drive.getRootFolderId(),
      folders: listed.folders,
      files,
      nextPageToken: listed.nextPageToken,
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    if (err instanceof DriveClientError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to list Google Drive folder contents." },
      { status: 500 }
    );
  }
}
