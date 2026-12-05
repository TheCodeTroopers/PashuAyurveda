import type {
  AuthSessionState,
  ClinicalEntry,
  EntryCategory,
  EntrySourceRelationship,
  KnowledgeCategory,
  ReviewedStagedPayload,
  StagedAction,
  StagedReviewStatus,
} from "../types";
import { canReviewEntry } from "../types";
import { slugifyTitle } from "../sanitize";
import type {
  ReviewDecisionAction,
  ReviewProposalDetailResponse,
  ReviewProposalSummary,
  ReviewedDraftInput,
} from "./review-service";

export const DOCX_MISSING_PAGE_MESSAGE =
  "Fixed page number unavailable for DOCX source.";

export type ReviewAccessDecision =
  | "redirect_login"
  | "forbidden_role"
  | "authorized";

/**
 * Mirrors server-side `/review` page gating cleanly so both SSR page & tests share one rule.
 */
export function getReviewPageAccessDecision(
  session: AuthSessionState
): ReviewAccessDecision {
  if (!session.configured || !session.user || session.isDemoPreview) {
    return "redirect_login";
  }
  if (!canReviewEntry(session.role)) {
    return "forbidden_role";
  }
  return "authorized";
}

export function buildReviewQueueQueryString(params: {
  status: StagedReviewStatus | "all";
  knowledgeCategory: KnowledgeCategory | "all";
  sourceDocumentId?: string | null;
  proposedAction?: StagedAction | "all";
  limit: number;
  offset: number;
}): string {
  const sp = new URLSearchParams();
  sp.set("status", params.status);
  if (params.knowledgeCategory !== "all") {
    sp.set("knowledge_category", params.knowledgeCategory);
  }
  if (params.sourceDocumentId) {
    sp.set("source_document_id", params.sourceDocumentId);
  }
  if (params.proposedAction && params.proposedAction !== "all") {
    sp.set("proposed_action", params.proposedAction);
  }
  sp.set("limit", String(params.limit));
  sp.set("offset", String(params.offset));
  return sp.toString();
}

export function filterProposalSummariesByQuery(
  items: ReviewProposalSummary[],
  searchQuery: string
): ReviewProposalSummary[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => {
    const originalTerm = (
      item.proposal.original_term ||
      item.proposal.extracted_payload?.original_term ||
      ""
    ).toLowerCase();
    const proposedTitle = (item.proposal.proposed_title || "").toLowerCase();
    const docName = (item.sourceDocument?.filename || "").toLowerCase();
    return (
      originalTerm.includes(q) ||
      proposedTitle.includes(q) ||
      docName.includes(q)
    );
  });
}

export function formatSourcePageDisplay(
  pageInfo: ReviewProposalDetailResponse["pageInfo"] | ReviewProposalSummary["pageInfo"],
  mimeType?: string | null
): string {
  if (pageInfo.hasFixedPages && pageInfo.startPage !== null) {
    return pageInfo.endPage && pageInfo.endPage !== pageInfo.startPage
      ? `Pages ${pageInfo.startPage}–${pageInfo.endPage}`
      : `Page ${pageInfo.startPage}`;
  }
  if (
    !mimeType ||
    mimeType.includes("wordprocessingml") ||
    mimeType.includes("docx")
  ) {
    return DOCX_MISSING_PAGE_MESSAGE;
  }
  return DOCX_MISSING_PAGE_MESSAGE;
}

export interface EditableReviewFormState {
  title: string;
  slug: string;
  category: EntryCategory;
  icon: string;
  sanskrit_name: string;
  summary: string;
  dosha_tags_text: string;
  species_tags_text: string;
  sections: Array<{ title: string; html: string }>;
  relationship_type: EntrySourceRelationship;
  clinical_notes: string;
}

function parseCommaList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Initializes the editable review form strictly from `reviewedPayload` if present,
 * otherwise seeds from `proposal` / `originalExtractedPayload` WITHOUT ever mutating
 * the immutable Stage 5A payload.
 */
export function buildInitialReviewFormState(
  detail: ReviewProposalDetailResponse
): EditableReviewFormState {
  const prop = detail.proposal;
  const orig = detail.originalExtractedPayload;
  const reviewed =
    detail.reviewedPayload &&
    typeof detail.reviewedPayload === "object" &&
    !Array.isArray(detail.reviewedPayload)
      ? (detail.reviewedPayload as Partial<ReviewedStagedPayload>)
      : null;

  const title = reviewed?.title ?? prop.proposed_title ?? "";
  const slug =
    reviewed?.slug ?? (prop.proposed_slug || slugifyTitle(title) || "clinical-entry");
  const category = reviewed?.category ?? prop.proposed_category ?? "Disease";
  const sanskritName =
    reviewed?.sanskrit_name ?? orig?.sanskrit_name ?? detail.originalTerm ?? "";
  const summary = reviewed?.summary ?? orig?.summary ?? orig?.description ?? "";
  const doshaTags = reviewed?.dosha_tags ?? orig?.dosha_tags ?? [];
  const speciesTags =
    reviewed?.species_tags ??
    (orig?.species_tags?.length ? orig.species_tags : ["Cattle", "Buffalo"]);

  const rawSections =
    reviewed?.sections?.length
      ? reviewed.sections
      : orig?.sections?.length
      ? orig.sections
      : [
          {
            title: detail.knowledgeCategory
              ? `${detail.knowledgeCategory.replace(/_/g, " ")} note`
              : "Clinical Note",
            html: `<p>${summary || detail.originalTerm}</p>`,
          },
        ];

  return {
    title,
    slug,
    category,
    icon: reviewed?.icon ?? "📜",
    sanskrit_name: sanskritName,
    summary,
    dosha_tags_text: doshaTags.join(", "),
    species_tags_text: speciesTags.join(", "),
    sections: rawSections.map((s) => ({
      title: String(s.title ?? ""),
      html: String(s.html ?? ""),
    })),
    relationship_type: reviewed?.relationship_type ?? "primary_source",
    clinical_notes: reviewed?.clinical_notes ?? "",
  };
}

export function serializeFormToDraftInput(
  form: EditableReviewFormState
): ReviewedDraftInput {
  return {
    title: form.title.trim(),
    slug: slugifyTitle(form.slug.trim() || form.title.trim()) || "clinical-entry",
    category: form.category,
    icon: form.icon.trim() || "📜",
    sanskrit_name: form.sanskrit_name.trim(),
    summary: form.summary.trim(),
    dosha_tags: parseCommaList(form.dosha_tags_text),
    species_tags: parseCommaList(form.species_tags_text),
    sections: form.sections.map((s) => ({
      title: s.title.trim(),
      html: s.html,
    })),
    relationship_type: form.relationship_type,
    clinical_notes: form.clinical_notes.trim(),
  };
}

export function isReviewFormDirty(
  initial: EditableReviewFormState | null,
  current: EditableReviewFormState | null
): boolean {
  if (!initial || !current) return false;
  return JSON.stringify(initial) !== JSON.stringify(current);
}

export function validateReviewDecisionClient(params: {
  action: ReviewDecisionAction;
  form: EditableReviewFormState;
  reviewerNotes: string;
  targetEntry?: Pick<ClinicalEntry, "id" | "title" | "status"> | null;
  confirmMerge: boolean;
  confirmPublishedTarget: boolean;
}): { ok: true } | { ok: false; error: string } {
  const notes = params.reviewerNotes.trim();

  if (params.action === "request_revision" && !notes) {
    return {
      ok: false,
      error: "Please enter a reviewer note explaining what revision is needed.",
    };
  }

  if (params.action === "reject" && !notes) {
    return {
      ok: false,
      error: "Please provide a clear clinical reason before rejecting this proposal.",
    };
  }

  if (
    params.action === "save_edits" ||
    params.action === "approve_create" ||
    params.action === "approve_merge"
  ) {
    if (!params.form.title.trim()) {
      return { ok: false, error: "Entry title cannot be empty." };
    }
    const nonEmptySections = params.form.sections.filter(
      (s) => s.title.trim() || s.html.trim()
    );
    if (nonEmptySections.length === 0) {
      return {
        ok: false,
        error: "Include at least one non-empty clinical section before saving or approving.",
      };
    }
  }

  if (params.action === "approve_merge") {
    if (!params.targetEntry) {
      return {
        ok: false,
        error: "Select an existing non-archived encyclopedia entry to merge into.",
      };
    }
    if (params.targetEntry.status === "archived") {
      return {
        ok: false,
        error: "Archived entries cannot be selected as merge targets.",
      };
    }
    if (!params.confirmMerge) {
      return {
        ok: false,
        error: "Confirm the side-by-side comparison before appending this content.",
      };
    }
    if (
      params.targetEntry.status === "published" &&
      !params.confirmPublishedTarget
    ) {
      return {
        ok: false,
        error:
          "Target entry is currently published. Acknowledge moving it into 'in_review' for re-verification before merging.",
      };
    }
  }

  return { ok: true };
}

export function formatReviewApiErrorMessage(
  status: number,
  body: { error?: string; code?: string } | null
): string {
  const code = body?.code ?? "";
  const raw = body?.error ?? "";

  if (status === 401 || code === "UNAUTHENTICATED") {
    return "Your session has expired. Please sign in again to continue reviewing.";
  }
  if (status === 403 || code === "FORBIDDEN") {
    return "Access denied: only Clinical Reviewer or Administrator accounts can perform review actions.";
  }
  if (status === 409 && code === "VERSION_CONFLICT") {
    return "This proposal was updated by another session while you were editing. Refresh the proposal to review the latest version before submitting.";
  }
  if (status === 409 && code === "PUBLISHED_TARGET_CONFIRMATION_REQUIRED") {
    return "This merge targets a live published entry. Check the explicit confirmation box before merging.";
  }
  return raw || `Request failed (HTTP ${status}). No changes were saved.`;
}
