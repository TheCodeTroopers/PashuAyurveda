import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { queueBatchAIExtractionJobs } from "@/lib/ingestion/ai-job-service";
import { createSupabaseAIJobQueueStore } from "@/lib/ingestion/supabase-ai-job-store";
import { triggerExtractorWakeup } from "@/lib/ingestion/wake-worker";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  let requestedIds: string[] | undefined;
  const rawBody = await request.text();
  if (rawBody.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const rawIds = (parsed as { documentIds?: unknown })?.documentIds;
    if (rawIds !== undefined) {
      if (!Array.isArray(rawIds)) {
        return NextResponse.json(
          { error: "documentIds must be an array of UUIDs." },
          { status: 400 }
        );
      }
      requestedIds = rawIds.map((id) => String(id ?? "").trim());
      if (requestedIds.some((id) => !UUID_REGEX.test(id))) {
        return NextResponse.json(
          { error: "One or more documentIds have an invalid UUID format." },
          { status: 400 }
        );
      }
    }
  }

  const db = auth.db;
  let targetIds = requestedIds;

  if (!targetIds) {
    const { data, error } = await db
      .from("source_documents")
      .select("id")
      .eq("processing_status", "extracted")
      .order("created_at", { ascending: true })
      .limit(250);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    targetIds = ((data ?? []) as Array<{ id: string }>).map((row) => row.id);
  }

  const store = createSupabaseAIJobQueueStore(db);
  const result = await queueBatchAIExtractionJobs({
    documentIds: targetIds,
    skipAlreadySucceeded: true,
    actorId: auth.session.user!.id,
    actorEmail: auth.session.user!.email,
    store,
  });

  if (result.queuedCount > 0) {
    await triggerExtractorWakeup();
  }

  return NextResponse.json(result, { status: 200 });
}
