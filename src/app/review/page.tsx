import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { getServerSessionState } from "@/lib/supabase/auth-helpers";
import { listEntries } from "@/lib/repository";
import { getReviewPageAccessDecision } from "@/lib/review/review-ui-helpers";
import { SiteShell } from "@/components/SiteShell";
import { ReviewDashboardClient } from "@/components/review/ReviewDashboardClient";

export const dynamic = "force-dynamic";

export default async function ReviewPage() {
  const session = await getServerSessionState();
  const decision = getReviewPageAccessDecision(session);

  if (decision === "redirect_login") {
    redirect("/?auth=signin&next=/review");
  }

  const { entries: publicEntries } = await listEntries({
    includeNonPublished: false,
  });

  if (decision === "forbidden_role") {
    return (
      <SiteShell session={session} entriesForSearch={publicEntries}>
        <div className="max-w-lg mx-auto rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] mx-auto flex items-center justify-center">
            <Lock className="w-5 h-5 text-[var(--brick)]" />
          </div>
          <h2 className="font-serif text-2xl font-semibold">
            Clinical Reviewer Authorization Required
          </h2>
          <p className="text-sm text-[var(--ink-soft)] leading-relaxed">
            Your signed-in role is{" "}
            <strong className="capitalize">{session.role}</strong>. Reviewing,
            editing, approving, or rejecting AI-extracted knowledge proposals is
            restricted to <strong>Clinical Reviewer</strong> and{" "}
            <strong>Administrator</strong> accounts.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Link
              href="/"
              className="inline-block rounded-full bg-[var(--ink)] text-[var(--paper-raised)] px-5 py-2 text-sm font-medium"
            >
              Return to Clinical Ledger
            </Link>
            {session.role === "editor" && (
              <Link
                href="/studio"
                className="inline-block rounded-full border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink)] px-5 py-2 text-sm font-medium"
              >
                Go to Editorial Studio
              </Link>
            )}
          </div>
        </div>
      </SiteShell>
    );
  }

  // Fetch non-archived encyclopedia entries using the authenticated user's SSR client (under RLS)
  // so doctors can inspect and pick compatible merge targets safely.
  const { entries: staffEntries } = await listEntries({
    includeNonPublished: true,
  });
  const mergeableEntries = staffEntries.filter((e) => e.status !== "archived");

  return (
    <SiteShell session={session} entriesForSearch={publicEntries}>
      <ReviewDashboardClient
        session={session}
        availableEntries={mergeableEntries}
      />
    </SiteShell>
  );
}
