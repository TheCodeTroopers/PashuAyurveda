import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import {
  DriveClientError,
  extractDriveIdFromInput,
} from "@/lib/drive/client";
import { getAdminDriveClientFromDb } from "@/lib/drive/oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim() || undefined;
  const pageToken = searchParams.get("pageToken")?.trim() || undefined;

  try {
    const { client } = await getAdminDriveClientFromDb({
      db: auth.db,
      adminUserId: auth.session.user!.id,
    });
    const res = await client.listSelectableFolders({
      search,
      pageToken,
      pageSize: 30,
    });
    return NextResponse.json(res, { status: 200 });
  } catch (err) {
    if (err instanceof DriveClientError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to list Google Drive folders." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawInput = String(
    (body as { folderInput?: unknown; folderId?: unknown })?.folderInput ??
      (body as { folderId?: unknown })?.folderId ??
      ""
  );
  const folderId = extractDriveIdFromInput(rawInput);

  if (!folderId) {
    return NextResponse.json(
      { error: "Provide a valid Google Drive folder ID or folder URL." },
      { status: 400 }
    );
  }

  try {
    const { client, connection } = await getAdminDriveClientFromDb({
      db: auth.db,
      adminUserId: auth.session.user!.id,
    });

    const verified = await client.verifyDesignatedFolder(folderId);

    const { error: updateErr } = await auth.db
      .from("drive_connections")
      .update({
        root_folder_id: verified.id,
        root_folder_name: verified.name,
      })
      .eq("id", connection.id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    await auth.db.from("audit_logs").insert({
      actor_id: auth.session.user!.id,
      actor_email: auth.session.user!.email,
      action: "drive.folder_selected",
      target_type: "drive_connection",
      target_id: connection.id,
      details: { folder_id: verified.id, folder_name: verified.name },
    });

    return NextResponse.json({ folder: verified }, { status: 200 });
  } catch (err) {
    if (err instanceof DriveClientError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to bind Google Drive folder." },
      { status: 500 }
    );
  }
}
