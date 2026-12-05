import { NextResponse } from "next/server";
import { requireReviewerApiContext } from "@/lib/supabase/api-auth";
import {
  KNOWLEDGE_CATEGORY_VALUES,
  ReviewServiceHttpError,
  listReviewProposals,
} from "@/lib/review/review-service";
import { createSupabaseReviewStore } from "@/lib/review/supabase-review-store";
import type {
  KnowledgeCategory,
  StagedAction,
  StagedReviewStatus,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_REVIEW_STATUSES: ReadonlySet<string> = new Set<StagedReviewStatus>([
  "pending",
  "needs_revision",
  "approved",
  "rejected",
  "published",
]);

export async function GET(request: Request) {
  const auth = await requireReviewerApiContext();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);

  const rawStatus = searchParams.get("status") ?? "pending";
  if (rawStatus !== "all" && !VALID_REVIEW_STATUSES.has(rawStatus)) {
    return NextResponse.json(
      { error: "Invalid review status filter.", code: "INVALID_FILTER" },
      { status: 400 }
    );
  }

  const rawKnowledgeCategory =
    searchParams.get("knowledge_category") ??
    searchParams.get("knowledgeCategory") ??
    "all";
  if (
    rawKnowledgeCategory !== "all" &&
    !(KNOWLEDGE_CATEGORY_VALUES as readonly string[]).includes(
      rawKnowledgeCategory
    )
  ) {
    return NextResponse.json(
      { error: "Invalid knowledge_category filter.", code: "INVALID_FILTER" },
      { status: 400 }
    );
  }

  const rawSourceDocId =
    searchParams.get("source_document_id") ??
    searchParams.get("sourceDocumentId");
  if (rawSourceDocId && !UUID_REGEX.test(rawSourceDocId)) {
    return NextResponse.json(
      { error: "Invalid source_document_id UUID.", code: "INVALID_UUID" },
      { status: 400 }
    );
  }

  const rawAction =
    searchParams.get("proposed_action") ??
    searchParams.get("proposedAction") ??
    "all";
  if (rawAction !== "all" && rawAction !== "create" && rawAction !== "merge") {
    return NextResponse.json(
      { error: "Invalid proposed_action filter.", code: "INVALID_FILTER" },
      { status: 400 }
    );
  }

  const rawLimit = Number(searchParams.get("limit") ?? 25);
  const rawOffset = Number(searchParams.get("offset") ?? 0);
  const limit = Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 25;
  const offset = Number.isFinite(rawOffset) ? Math.trunc(rawOffset) : 0;

  try {
    const store = createSupabaseReviewStore(auth.db);
    const result = await listReviewProposals(store, auth.session.role, {
      status: rawStatus as StagedReviewStatus | "all",
      knowledgeCategory: rawKnowledgeCategory as KnowledgeCategory | "all",
      sourceDocumentId: rawSourceDocId || null,
      proposedAction: rawAction as StagedAction | "all",
      limit,
      offset,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json(result.data, { status: 200 });
  } catch (err) {
    if (err instanceof ReviewServiceHttpError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load review proposals.",
        code: "REVIEW_LIST_FAILED",
      },
      { status: 500 }
    );
  }
}
