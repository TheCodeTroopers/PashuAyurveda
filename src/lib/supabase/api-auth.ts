import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerSessionState } from "./auth-helpers";
import { createServerSupabaseClient } from "./server";
import { createServiceRoleSupabaseClient } from "./admin";
import { isSupabaseConfigured } from "./config";
import type { AuthSessionState } from "../types";
import { checkReviewerSessionError } from "../review/review-service";

export { checkReviewerSessionError };

export type AdminApiContext =
  | {
      ok: true;
      session: AuthSessionState;
      db: SupabaseClient;
      usingServiceRole: boolean;
    }
  | {
      ok: false;
      response: NextResponse;
    };

export type ReviewerApiContext =
  | {
      ok: true;
      session: AuthSessionState;
      db: SupabaseClient;
    }
  | {
      ok: false;
      response: NextResponse;
    };

export async function requireReviewerApiContext(): Promise<ReviewerApiContext> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
        },
        { status: 503 }
      ),
    };
  }

  const session = await getServerSessionState();
  const err = checkReviewerSessionError(session);
  if (err) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: err.error, code: err.code },
        { status: err.status }
      ),
    };
  }

  // Always use user-scoped SSR client so auth.uid() identifies the clinical reviewer.
  const ssrClient = await createServerSupabaseClient();
  if (!ssrClient) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase client unavailable." },
        { status: 503 }
      ),
    };
  }

  return {
    ok: true,
    session,
    db: ssrClient,
  };
}

export async function requireAdminApiContext(): Promise<AdminApiContext> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
        },
        { status: 503 }
      ),
    };
  }

  const session = await getServerSessionState();
  if (!session.user || session.isDemoPreview) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  if (session.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Administrator role required." },
        { status: 403 }
      ),
    };
  }

  const serviceClient = createServiceRoleSupabaseClient();
  if (serviceClient) {
    return {
      ok: true,
      session,
      db: serviceClient,
      usingServiceRole: true,
    };
  }

  const ssrClient = await createServerSupabaseClient();
  if (!ssrClient) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Supabase client unavailable." },
        { status: 503 }
      ),
    };
  }

  return {
    ok: true,
    session,
    db: ssrClient,
    usingServiceRole: false,
  };
}
