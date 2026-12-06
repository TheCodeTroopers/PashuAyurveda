import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import { queueExtractionJob } from "@/lib/ingestion/job-service";
import { createSupabaseJobQueueStore } from "@/lib/ingestion/supabase-job-store";
import { triggerExtractorWakeup } from "@/lib/ingestion/wake-worker";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Invalid document UUID.", code: "INVALID_UUID" },
      { status: 400 }
    );
  }

  const store = createSupabaseJobQueueStore(auth.db);

  const result = await queueExtractionJob({
    documentId: id,
    actorId: auth.session.user!.id,
    actorEmail: auth.session.user!.email,
    store,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        code: result.code,
        existingJob: result.existingJob ?? null,
      },
      { status: result.httpStatus }
    );
  }

  await triggerExtractorWakeup();
  return NextResponse.json({ job: result.job }, { status: 201 });
}
