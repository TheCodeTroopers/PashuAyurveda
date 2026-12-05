import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireReviewerApiContext } from "@/lib/supabase/api-auth";
import {
  ReviewServiceHttpError,
  executeBulkApproveProposals,
  type ReviewProposalsFilter,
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

export async function POST(request: Request) {
  const auth = await requireReviewerApiContext();
  if (!auth.ok) return auth.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body.", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object.", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  const obj = raw as Record<string, unknown>;
  const approveAllPending = obj.approveAllPending === true;
  const publishImmediately = obj.publishImmediately !== false;

  let proposalIds: string[] | undefined;
  if (Array.isArray(obj.proposalIds)) {
    const cleaned = obj.proposalIds.map((v) => String(v).trim()).filter(Boolean);
    for (const id of cleaned) {
      if (!UUID_REGEX.test(id)) {
        return NextResponse.json(
          { error: `Invalid proposal UUID: ${id}`, code: "INVALID_UUID" },
          { status: 400 }
        );
      }
    }
    proposalIds = cleaned;
  }

  let filters: ReviewProposalsFilter | undefined;
  if (obj.filters && typeof obj.filters === "object" && !Array.isArray(obj.filters)) {
    const f = obj.filters as Record<string, unknown>;
    filters = {
      status: f.status ? (String(f.status) as StagedReviewStatus | "all") : undefined,
      knowledgeCategory: f.knowledgeCategory
        ? (String(f.knowledgeCategory) as KnowledgeCategory | "all")
        : undefined,
      sourceDocumentId: f.sourceDocumentId ? String(f.sourceDocumentId) : null,
      proposedAction: f.proposedAction
        ? (String(f.proposedAction) as StagedAction | "all")
        : undefined,
    };
  }

  try {
    const store = createSupabaseReviewStore(auth.db);
    const result = await executeBulkApproveProposals(
      store,
      {
        userId: auth.session.user!.id,
        email: auth.session.user!.email,
        role: auth.session.role,
      },
      {
        proposalIds,
        approveAllPending,
        filters,
        publishImmediately,
        reviewerNotes:
          obj.reviewerNotes !== undefined ? String(obj.reviewerNotes) : undefined,
      }
    );

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, code: result.code },
        { status: result.status }
      );
    }

    revalidatePath("/", "layout");
    revalidatePath("/herbs");
    revalidatePath("/admin");
    revalidatePath("/studio");
    revalidatePath("/review");
    revalidatePath("/admin/extractions");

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
            : "Failed to process bulk approval.",
        code: "BULK_APPROVE_FAILED",
      },
      { status: 500 }
    );
  }
}
