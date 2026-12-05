import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { requireReviewerApiContext } from "@/lib/supabase/api-auth";
import {
  ReviewServiceHttpError,
  VALID_ENTRY_CATEGORIES,
  VALID_RELATIONSHIP_TYPES,
  executeReviewDecision,
  type ReviewDecisionAction,
  type ReviewDecisionRequest,
  type ReviewedDraftInput,
} from "@/lib/review/review-service";
import { createSupabaseReviewStore } from "@/lib/review/supabase-review-store";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_ACTIONS: ReadonlySet<string> = new Set<ReviewDecisionAction>([
  "save_edits",
  "request_revision",
  "reject",
  "approve_create",
  "approve_merge",
]);

function parseDecisionBody(raw: unknown): {
  ok: true;
  data: ReviewDecisionRequest;
} | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = raw as Record<string, unknown>;
  const action = String(obj.action ?? "");
  if (!VALID_ACTIONS.has(action)) {
    return { ok: false, error: `Unsupported decision action: ${action}` };
  }

  let targetEntryId: string | null | undefined;
  if (obj.targetEntryId !== undefined && obj.targetEntryId !== null) {
    const val = String(obj.targetEntryId).trim();
    if (val) {
      if (!UUID_REGEX.test(val)) {
        return { ok: false, error: "targetEntryId must be a valid UUID." };
      }
      targetEntryId = val;
    } else {
      targetEntryId = null;
    }
  }

  let relationshipType: ReviewDecisionRequest["relationshipType"];
  if (obj.relationshipType !== undefined && obj.relationshipType !== null) {
    const rel = String(obj.relationshipType);
    if (!(VALID_RELATIONSHIP_TYPES as readonly string[]).includes(rel)) {
      return { ok: false, error: `Invalid relationshipType: ${rel}` };
    }
    relationshipType = rel as ReviewDecisionRequest["relationshipType"];
  }

  let draft: ReviewedDraftInput | undefined;
  if (obj.draft !== undefined && obj.draft !== null) {
    if (typeof obj.draft !== "object" || Array.isArray(obj.draft)) {
      return { ok: false, error: "draft must be a JSON object." };
    }
    const rawDraft = obj.draft as Record<string, unknown>;
    if (
      rawDraft.category !== undefined &&
      !(VALID_ENTRY_CATEGORIES as readonly string[]).includes(
        String(rawDraft.category)
      )
    ) {
      return {
        ok: false,
        error: `Invalid draft.category: ${String(rawDraft.category)}`,
      };
    }
    draft = {
      ...(rawDraft.title !== undefined ? { title: String(rawDraft.title) } : {}),
      ...(rawDraft.slug !== undefined ? { slug: String(rawDraft.slug) } : {}),
      ...(rawDraft.category !== undefined
        ? { category: rawDraft.category as ReviewedDraftInput["category"] }
        : {}),
      ...(rawDraft.icon !== undefined ? { icon: String(rawDraft.icon) } : {}),
      ...(rawDraft.sanskrit_name !== undefined
        ? { sanskrit_name: String(rawDraft.sanskrit_name) }
        : {}),
      ...(rawDraft.summary !== undefined
        ? { summary: String(rawDraft.summary) }
        : {}),
      ...(Array.isArray(rawDraft.dosha_tags)
        ? { dosha_tags: rawDraft.dosha_tags.map((v) => String(v)) }
        : {}),
      ...(Array.isArray(rawDraft.species_tags)
        ? { species_tags: rawDraft.species_tags.map((v) => String(v)) }
        : {}),
      ...(Array.isArray(rawDraft.sections)
        ? {
            sections: rawDraft.sections.map((sec) => {
              const s = (sec ?? {}) as Record<string, unknown>;
              return {
                title: String(s.title ?? ""),
                html: String(s.html ?? ""),
                ...(Array.isArray(s.sources) ? { sources: s.sources } : {}),
              };
            }),
          }
        : {}),
      ...(Array.isArray(rawDraft.images)
        ? {
            images: rawDraft.images
              .map((img) => {
                const im = (img ?? {}) as Record<string, unknown>;
                const url = String(im.url ?? "").trim();
                const caption = im.caption ? String(im.caption) : undefined;
                return url ? (caption ? { url, caption } : { url }) : null;
              })
              .filter((v): v is { url: string; caption?: string } => Boolean(v)),
          }
        : {}),
      ...(rawDraft.relationship_type !== undefined
        ? {
            relationship_type:
              rawDraft.relationship_type as ReviewedDraftInput["relationship_type"],
          }
        : {}),
      ...(rawDraft.clinical_notes !== undefined
        ? { clinical_notes: String(rawDraft.clinical_notes) }
        : {}),
    };
  }

  let expectedVersion: number | undefined;
  if (obj.expectedVersion !== undefined && obj.expectedVersion !== null) {
    const ver = Number(obj.expectedVersion);
    if (!Number.isInteger(ver) || ver < 1) {
      return {
        ok: false,
        error: "expectedVersion must be a positive integer.",
      };
    }
    expectedVersion = ver;
  }

  return {
    ok: true,
    data: {
      action: action as ReviewDecisionAction,
      draft,
      reviewerNotes:
        obj.reviewerNotes !== undefined
          ? String(obj.reviewerNotes ?? "")
          : undefined,
      targetEntryId,
      relationshipType,
      publishImmediately: obj.publishImmediately === true,
      confirmPublishedTarget:
        obj.publishImmediately === true || obj.confirmPublishedTarget === true,
      expectedVersion,
    },
  };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireReviewerApiContext();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Invalid proposal UUID.", code: "INVALID_UUID" },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body.", code: "INVALID_JSON" },
      { status: 400 }
    );
  }

  const parsed = parseDecisionBody(rawBody);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error, code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  try {
    const store = createSupabaseReviewStore(auth.db);
    const result = await executeReviewDecision(
      store,
      {
        userId: auth.session.user!.id,
        email: auth.session.user!.email,
        role: auth.session.role,
      },
      id,
      parsed.data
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
            : "Failed to process review decision.",
        code: "REVIEW_DECISION_FAILED",
      },
      { status: 500 }
    );
  }
}
