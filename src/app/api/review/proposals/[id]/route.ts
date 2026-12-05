import { NextResponse } from "next/server";
import { requireReviewerApiContext } from "@/lib/supabase/api-auth";
import {
  ReviewServiceHttpError,
  getReviewProposalDetail,
} from "@/lib/review/review-service";
import { createSupabaseReviewStore } from "@/lib/review/supabase-review-store";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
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

  try {
    const store = createSupabaseReviewStore(auth.db);
    const result = await getReviewProposalDetail(store, auth.session.role, id);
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
            : "Failed to load proposal detail.",
        code: "REVIEW_DETAIL_FAILED",
      },
      { status: 500 }
    );
  }
}
