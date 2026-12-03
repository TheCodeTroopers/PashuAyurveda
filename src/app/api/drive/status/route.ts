import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { getDriveOAuthServerConfig } from "@/lib/drive/config";
import { DriveClientError } from "@/lib/drive/client";
import { getAdminDriveClientFromDb } from "@/lib/drive/oauth";
import type { DriveConnectionStatus } from "@/lib/drive/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const cfg = getDriveOAuthServerConfig();
  if (!cfg.configured) {
    const status: DriveConnectionStatus = {
      configured: false,
      connected: false,
      folderSelected: false,
      googleEmail: null,
      rootFolderId: null,
      rootFolderName: null,
      maxFileSizeMb: cfg.maxFileSizeMb,
      error:
        "Configure GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in .env.local.",
    };
    return NextResponse.json(status, { status: 200 });
  }

  try {
    const { client, connection } = await getAdminDriveClientFromDb({
      db: auth.db,
      adminUserId: auth.session.user!.id,
    });

    const rootId = client.getRootFolderId();
    if (!rootId) {
      const status: DriveConnectionStatus = {
        configured: true,
        connected: true,
        folderSelected: false,
        googleEmail: connection.google_email || null,
        rootFolderId: null,
        rootFolderName: null,
        maxFileSizeMb: cfg.maxFileSizeMb,
      };
      return NextResponse.json(status, { status: 200 });
    }

    const folder = await client.verifyDesignatedFolder(rootId);
    const status: DriveConnectionStatus = {
      configured: true,
      connected: true,
      folderSelected: true,
      googleEmail: connection.google_email || null,
      rootFolderId: folder.id,
      rootFolderName: folder.name,
      maxFileSizeMb: cfg.maxFileSizeMb,
    };
    return NextResponse.json(status, { status: 200 });
  } catch (err) {
    const code = err instanceof DriveClientError ? err.code : "";
    const status: DriveConnectionStatus = {
      configured: true,
      connected:
        code !== "DRIVE_NOT_CONNECTED" &&
        code !== "DRIVE_UNAUTHORIZED" &&
        code !== "MIGRATION_REQUIRED",
      folderSelected: false,
      googleEmail: null,
      rootFolderId: null,
      rootFolderName: null,
      maxFileSizeMb: cfg.maxFileSizeMb,
      migrationRequired: code === "MIGRATION_REQUIRED",
      error: err instanceof Error ? err.message : "Failed to inspect Google Drive status.",
    };
    return NextResponse.json(status, { status: 200 });
  }
}
