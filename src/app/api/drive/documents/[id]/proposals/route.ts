import { NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Invalid document UUID." },
      { status: 400 }
    );
  }

  const { data: doc, error: docError } = await auth.db
    .from("source_documents")
    .select("id, filename, processing_status, page_count, created_at")
    .eq("id", id)
    .maybeSingle();

  if (docError || !doc) {
    return NextResponse.json(
      { error: "Source document not found." },
      { status: 404 }
    );
  }

  const [{ data: jobs, error: jobsError }, { data: proposals, error: propError }] =
    await Promise.all([
      auth.db
        .from("ai_extraction_jobs")
        .select("*")
        .eq("source_document_id", id)
        .order("created_at", { ascending: false })
        .limit(20),
      auth.db
        .from("staged_entries")
        .select("*")
        .eq("source_document_id", id)
        .order("created_at", { ascending: true })
        .limit(500),
    ]);

  if (jobsError) {
    return NextResponse.json({ error: jobsError.message }, { status: 500 });
  }
  if (propError) {
    return NextResponse.json({ error: propError.message }, { status: 500 });
  }

  const proposalRows = (proposals ?? []) as Array<{
    matched_entry_id?: string | null;
  }>;
  const matchedIds = Array.from(
    new Set(
      proposalRows
        .map((p) => p.matched_entry_id)
        .filter((val): val is string => Boolean(val))
    )
  );

  let matchedEntries: Record<
    string,
    { id: string; title: string; slug: string; category: string; status: string }
  > = {};

  if (matchedIds.length > 0) {
    const { data: entryRows } = await auth.db
      .from("entries")
      .select("id, title, slug, category, status")
      .in("id", matchedIds);
    matchedEntries = Object.fromEntries(
      ((entryRows ?? []) as Array<{
        id: string;
        title: string;
        slug: string;
        category: string;
        status: string;
      }>).map((e) => [e.id, e])
    );
  }

  return NextResponse.json(
    {
      document: doc,
      latestAIJob: (jobs ?? [])[0] ?? null,
      jobs: jobs ?? [],
      proposals: proposals ?? [],
      matchedEntries,
    },
    { status: 200 }
  );
}
