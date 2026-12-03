import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { DriveClientError, isValidDriveId } from "@/lib/drive/client";
import { getAdminDriveClientFromDb } from "@/lib/drive/oauth";
import { importDriveDocumentsBatch } from "@/lib/ingestion/import-service";
import { createSupabaseIngestionStore } from "@/lib/ingestion/supabase-store";

export const dynamic = "force-dynamic";

const MAX_FILES_PER_BATCH = 10;

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const userId = auth.session.user!.id;
  const userEmail = auth.session.user!.email;

  const rl = checkRateLimit({
    key: `drive_import:${userId}`,
    maxRequests: 10,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Import rate limit exceeded. Please retry shortly." },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const fileIdsRaw = (body as { fileIds?: unknown })?.fileIds;
  if (!Array.isArray(fileIdsRaw) || fileIdsRaw.length === 0) {
    return NextResponse.json(
      { error: "Provide a non-empty fileIds array." },
      { status: 400 }
    );
  }

  if (fileIdsRaw.length > MAX_FILES_PER_BATCH) {
    return NextResponse.json(
      {
        error: `Batch size cannot exceed ${MAX_FILES_PER_BATCH} documents per request.`,
      },
      { status: 400 }
    );
  }

  const fileIds = fileIdsRaw.map((id) => String(id ?? "").trim());
  if (fileIds.some((id) => !isValidDriveId(id))) {
    return NextResponse.json(
      { error: "One or more Drive file IDs have an invalid format." },
      { status: 400 }
    );
  }

  try {
    const { client: drive } = await getAdminDriveClientFromDb({
      db: auth.db,
      adminUserId: userId,
    });
    const store = createSupabaseIngestionStore(auth.db);
    const results = await importDriveDocumentsBatch({
      fileIds,
      actorId: userId,
      actorEmail: userEmail,
      drive,
      store,
    });

    return NextResponse.json({ results }, { status: 200 });
  } catch (err) {
    if (err instanceof DriveClientError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: "Failed to import selected documents." },
      { status: 500 }
    );
  }
}
