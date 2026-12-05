import {
  normalizeSectionSourceRefs,
  sanitizeClinicalHtml,
  slugifyTitle,
} from "../sanitize";
import { hydrateRichProposalSections } from "./segment-formatter";
import {
  canReviewEntry,
  type AuditLog,
  type AuthSessionState,
  type ClinicalEntry,
  type DocumentSegment,
  type EntryCategory,
  type EntryImage,
  type EntrySection,
  type EntrySourceRelationship,
  type KnowledgeCategory,
  type ReviewedStagedPayload,
  type SectionSourceRef,
  type SourceDocument,
  type StagedAction,
  type StagedEntry,
  type StagedReviewStatus,
  type UserRole,
} from "../types";

export const KNOWLEDGE_CATEGORY_VALUES: readonly KnowledgeCategory[] = [
  "disease",
  "symptom",
  "medicinal_plant",
  "formulation",
  "formulation_ingredient",
  "preparation_method",
  "treatment_procedure",
  "concept_relationship",
] as const;

export const KNOWLEDGE_CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  disease: "Disease",
  symptom: "Symptom",
  medicinal_plant: "Medicinal Plant",
  formulation: "Formulation",
  formulation_ingredient: "Formulation Ingredient",
  preparation_method: "Preparation Method",
  treatment_procedure: "Treatment & Procedure",
  concept_relationship: "Concept Relationship",
};

export const VALID_ENTRY_CATEGORIES: readonly EntryCategory[] = [
  "Fundamentals",
  "Disease",
  "Preventive Care",
] as const;

export const VALID_RELATIONSHIP_TYPES: readonly EntrySourceRelationship[] = [
  "primary_source",
  "supplemental",
  "dosage_reference",
  "case_study",
  "image_source",
] as const;

export interface ReviewActor {
  userId: string;
  email: string;
  role: UserRole;
}

export interface ReviewProposalsFilter {
  status?: StagedReviewStatus | "all";
  knowledgeCategory?: KnowledgeCategory | "all";
  sourceDocumentId?: string | null;
  proposedAction?: StagedAction | "all";
  limit?: number;
  offset?: number;
}

export interface ReviewProposalSummary {
  proposal: StagedEntry;
  sourceDocument: Pick<
    SourceDocument,
    "id" | "filename" | "mime_type" | "page_count" | "processing_status"
  > | null;
  supportingQuote: string;
  pageInfo: {
    hasFixedPages: boolean;
    startPage: number | null;
    endPage: number | null;
    label: string;
  };
}

export interface ReviewProposalsListResponse {
  proposals: ReviewProposalSummary[];
  total: number;
  limit: number;
  offset: number;
  sourceDocuments: Array<
    Pick<
      SourceDocument,
      "id" | "filename" | "mime_type" | "page_count" | "processing_status"
    >
  >;
}

export interface EntryPreviewSummary {
  id: string;
  slug: string;
  title: string;
  category: EntryCategory;
  sanskrit_name: string;
  summary: string;
  dosha_tags: string[];
  species_tags: string[];
  sections: EntrySection[];
  status: ClinicalEntry["status"];
  updated_at: string;
}

export interface ReviewProposalDetailResponse {
  proposal: StagedEntry;
  originalExtractedPayload: StagedEntry["extracted_payload"];
  reviewedPayload: ReviewedStagedPayload | Record<string, unknown> | null;
  originalTerm: string;
  knowledgeCategory: KnowledgeCategory | null;
  supportingQuote: string;
  sourceDocument: Pick<
    SourceDocument,
    "id" | "filename" | "mime_type" | "page_count" | "processing_status"
  > | null;
  documentImages?: EntryImage[];
  segment: (Pick<
    DocumentSegment,
    | "id"
    | "source_document_id"
    | "segment_order"
    | "detected_heading"
    | "extracted_text"
    | "start_page"
    | "end_page"
    | "detected_concept"
  > & {
    structured_extraction?: Record<string, unknown> | null;
  }) | null;
  pageInfo: {
    hasFixedPages: boolean;
    startPage: number | null;
    endPage: number | null;
    segmentOrder: number | null;
    heading: string;
    label: string;
  };
  duplicateSuggestions: NonNullable<
    StagedEntry["extracted_payload"]["match_suggestions"]
  >;
  matchedEntryPreview: EntryPreviewSummary | null;
  reviewedEntryPreview: EntryPreviewSummary | null;
  previousRejectedMatches: Array<{
    id: string;
    proposed_title: string;
    reviewer_notes: string;
    reviewed_by: string | null;
    reviewed_at: string | null;
    created_at: string;
  }>;
  reviewHistory: AuditLog[];
}

export type ReviewDecisionAction =
  | "save_edits"
  | "request_revision"
  | "reject"
  | "approve_create"
  | "approve_merge";

export interface ReviewedDraftInput {
  title?: string;
  slug?: string;
  category?: EntryCategory;
  icon?: string;
  sanskrit_name?: string;
  summary?: string;
  dosha_tags?: string[];
  species_tags?: string[];
  sections?: Array<{
    title: string;
    html: string;
    sources?: SectionSourceRef[];
  }>;
  images?: EntryImage[];
  relationship_type?: EntrySourceRelationship;
  clinical_notes?: string;
}

export interface ReviewDecisionRequest {
  action: ReviewDecisionAction;
  draft?: ReviewedDraftInput;
  reviewerNotes?: string;
  targetEntryId?: string | null;
  relationshipType?: EntrySourceRelationship;
  publishImmediately?: boolean;
  confirmPublishedTarget?: boolean;
  expectedVersion?: number;
}

export type ReviewServiceResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: string; error: string };

export class ReviewServiceHttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ReviewMutationRpcOutput {
  ok: boolean;
  idempotent_replay?: boolean;
  proposal_id: string;
  mode?: StagedAction;
  review_status: StagedReviewStatus;
  review_version: number;
  reviewed_by?: string | null;
  reviewed_entry_id?: string | null;
  published_entry_id?: string | null;
  entry_status?: string | null;
  audit_action?: string;
}

export interface ReviewStorePort {
  listProposals(filters: {
    status: StagedReviewStatus | "all";
    knowledgeCategory: KnowledgeCategory | "all";
    sourceDocumentId: string | null;
    proposedAction: StagedAction | "all";
    limit: number;
    offset: number;
  }): Promise<{ rows: StagedEntry[]; total: number }>;

  listSourceDocumentsByIds(
    ids: string[]
  ): Promise<
    Array<
      Pick<
        SourceDocument,
        "id" | "filename" | "mime_type" | "page_count" | "processing_status"
      >
    >
  >;

  listAllSourceDocuments(): Promise<
    Array<
      Pick<
        SourceDocument,
        "id" | "filename" | "mime_type" | "page_count" | "processing_status"
      >
    >
  >;

  findProposalById(id: string): Promise<StagedEntry | null>;

  findSegmentById(
    id: string
  ): Promise<ReviewProposalDetailResponse["segment"] | null>;

  findDocumentImages?(sourceDocumentId: string): Promise<EntryImage[]>;

  findEntryPreviewById(id: string): Promise<EntryPreviewSummary | null>;

  findRejectedByFingerprint(params: {
    sourceDocumentId: string;
    proposalFingerprint: string;
    excludeProposalId: string;
  }): Promise<ReviewProposalDetailResponse["previousRejectedMatches"]>;

  getProposalReviewHistory(proposalId: string): Promise<AuditLog[]>;

  rpcReviewUpdateProposal(params: {
    proposalId: string;
    operation: "save_edits" | "request_revision" | "reject";
    reviewedPayload: ReviewedStagedPayload | null;
    reviewerNotes: string | null;
    expectedVersion: number | null;
  }): Promise<ReviewMutationRpcOutput>;

  rpcApproveAndConvertProposal(params: {
    proposalId: string;
    mode: "create" | "merge";
    targetEntryId: string | null;
    reviewedPayload: ReviewedStagedPayload;
    reviewerNotes: string;
    relationshipType: EntrySourceRelationship;
    confirmPublishedTarget: boolean;
    expectedVersion: number | null;
  }): Promise<ReviewMutationRpcOutput>;
}

/**
 * Single source of truth for admin review API authorization checks.
 * Allows only authenticated 'admin' accounts (401/403 otherwise).
 */
export function checkReviewerSessionError(
  session: AuthSessionState
): { status: number; error: string; code: string } | null {
  if (!session.configured) {
    return {
      status: 503,
      code: "SUPABASE_UNCONFIGURED",
      error:
        "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
    };
  }
  if (!session.user || session.isDemoPreview) {
    return {
      status: 401,
      code: "UNAUTHENTICATED",
      error: "Authentication required.",
    };
  }
  if (!canReviewEntry(session.role)) {
    return {
      status: 403,
      code: "FORBIDDEN",
      error: "Administrator role required.",
    };
  }
  return null;
}

export function validateReviewTransition(
  current: StagedReviewStatus,
  next: StagedReviewStatus
): { valid: boolean; reason?: string } {
  if (current === next) return { valid: true };

  switch (current) {
    case "pending":
      if (next === "needs_revision" || next === "approved" || next === "rejected") {
        return { valid: true };
      }
      return {
        valid: false,
        reason: `Proposals in 'pending' status cannot transition directly to '${next}'.`,
      };
    case "needs_revision":
      if (next === "pending" || next === "approved" || next === "rejected") {
        return { valid: true };
      }
      return {
        valid: false,
        reason: `Proposals in 'needs_revision' status cannot transition directly to '${next}'.`,
      };
    case "approved":
      if (next === "published") {
        return { valid: true };
      }
      return {
        valid: false,
        reason: `Approved proposals may only become 'published' when the resulting entry is published (cannot transition to '${next}').`,
      };
    case "rejected":
      return {
        valid: false,
        reason: "Rejected proposals are terminal and cannot be transitioned.",
      };
    case "published":
      return {
        valid: false,
        reason: "Published proposals are terminal and cannot be transitioned.",
      };
  }
}

export function buildPageInfoFromProposal(
  proposal: StagedEntry,
  segment?: ReviewProposalDetailResponse["segment"] | null
): ReviewProposalDetailResponse["pageInfo"] {
  const evidence = proposal.extracted_payload?.evidence;
  const startPage = segment?.start_page ?? evidence?.start_page ?? null;
  const endPage = segment?.end_page ?? evidence?.end_page ?? null;
  const segmentOrder = segment?.segment_order ?? evidence?.segment_order ?? null;
  const heading = String(
    segment?.detected_heading ?? evidence?.heading ?? ""
  ).trim();

  if (typeof startPage === "number" && Number.isInteger(startPage) && startPage >= 1) {
    const resolvedEnd =
      typeof endPage === "number" && Number.isInteger(endPage) && endPage >= startPage
        ? endPage
        : startPage;
    return {
      hasFixedPages: true,
      startPage,
      endPage: resolvedEnd,
      segmentOrder,
      heading,
      label:
        resolvedEnd === startPage
          ? `p. ${startPage}`
          : `pp. ${startPage}-${resolvedEnd}`,
    };
  }

  return {
    hasFixedPages: false,
    startPage: null,
    endPage: null,
    segmentOrder,
    heading,
    label:
      segmentOrder !== null
        ? `Segment #${segmentOrder}${heading ? ` · ${heading}` : ""} (No fixed pages)`
        : "Unpaginated source segment",
  };
}

export function extractSupportingQuote(proposal: StagedEntry): string {
  const quote = proposal.extracted_payload?.evidence?.supporting_quote;
  return typeof quote === "string" ? quote.trim() : "";
}

export function buildVerifiedSourceRef(params: {
  proposal: StagedEntry;
  sourceDocument: ReviewProposalSummary["sourceDocument"];
  segment?: ReviewProposalDetailResponse["segment"] | null;
}): SectionSourceRef {
  const pageInfo = buildPageInfoFromProposal(params.proposal, params.segment);
  const excerpt = extractSupportingQuote(params.proposal);
  const documentTitle =
    params.sourceDocument?.filename ||
    params.proposal.extracted_payload?.sections?.[0]?.sources?.[0]
      ?.document_title ||
    "Source Document";

  const ref: SectionSourceRef = {
    source_document_id: params.proposal.source_document_id,
    document_title: documentTitle,
  };

  // Preserve real PDF page numbers; keep DOCX null pages omitted (never 0 or 1).
  if (pageInfo.hasFixedPages && pageInfo.startPage !== null) {
    const end = pageInfo.endPage ?? pageInfo.startPage;
    const nums: number[] = [];
    for (let p = pageInfo.startPage; p <= end && nums.length < 50; p += 1) {
      nums.push(p);
    }
    if (nums.length > 0) {
      ref.page_numbers = nums;
      ref.page_range = pageInfo.label;
    }
  }

  if (excerpt) {
    ref.excerpt = excerpt;
  }

  return ref;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeTagList(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return fallback;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const trimmed = String(item ?? "").trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * Validates and sanitizes doctor-edited draft content into a `ReviewedStagedPayload`,
 * strictly preserving the Stage 5A `knowledge_category`, `original_term`, and verified
 * source citation provenance without ever modifying `staged_entries.extracted_payload`.
 */
export function sanitizeReviewedDraftPayload(params: {
  proposal: StagedEntry;
  draft?: ReviewedDraftInput;
  sourceDocument: ReviewProposalSummary["sourceDocument"];
  segment?: ReviewProposalDetailResponse["segment"] | null;
}): { ok: true; payload: ReviewedStagedPayload } | { ok: false; error: string } {
  const { proposal, draft } = params;
  const existingReviewed =
    proposal.reviewed_payload &&
    typeof proposal.reviewed_payload === "object" &&
    !Array.isArray(proposal.reviewed_payload)
      ? (proposal.reviewed_payload as Partial<ReviewedStagedPayload>)
      : null;

  const baseExtracted = proposal.extracted_payload ?? ({} as StagedEntry["extracted_payload"]);
  const verifiedSourceRef = buildVerifiedSourceRef({
    proposal,
    sourceDocument: params.sourceDocument,
    segment: params.segment,
  });

  const rawTitle =
    draft?.title ?? existingReviewed?.title ?? proposal.proposed_title ?? "";
  const title = rawTitle.trim();
  if (!title) {
    return { ok: false, error: "Title cannot be empty." };
  }

  const rawCategory =
    draft?.category ?? existingReviewed?.category ?? proposal.proposed_category;
  if (!VALID_ENTRY_CATEGORIES.includes(rawCategory)) {
    return {
      ok: false,
      error: `Category must be one of: ${VALID_ENTRY_CATEGORIES.join(", ")}.`,
    };
  }

  const slugInput =
    draft?.slug ?? existingReviewed?.slug ?? proposal.proposed_slug ?? title;
  const slug = slugifyTitle(slugInput) || slugifyTitle(title) || "clinical-entry";

  const sanskritName = (
    draft?.sanskrit_name ??
    existingReviewed?.sanskrit_name ??
    baseExtracted.sanskrit_name ??
    proposal.original_term ??
    ""
  ).trim();

  const summary = (
    draft?.summary ??
    existingReviewed?.summary ??
    baseExtracted.summary ??
    baseExtracted.description ??
    ""
  ).trim();

  const doshaTags = normalizeTagList(
    draft?.dosha_tags ?? existingReviewed?.dosha_tags ?? baseExtracted.dosha_tags,
    []
  );
  const speciesTags = normalizeTagList(
    draft?.species_tags ??
      existingReviewed?.species_tags ??
      baseExtracted.species_tags,
    ["Cattle", "Buffalo"]
  );

  const knowledgeCat = proposal.knowledge_category ?? baseExtracted.knowledge_category ?? null;
  const knowledgeLabel = knowledgeCat
    ? KNOWLEDGE_CATEGORY_LABELS[knowledgeCat]
    : "Clinical Note";
  const originalTerm =
    proposal.original_term || baseExtracted.original_term || title;

  const rawSections =
    draft?.sections ??
    existingReviewed?.sections ??
    hydrateRichProposalSections({
      proposalTitle: title,
      originalTerm,
      summary,
      extractedPayload: baseExtracted,
      segment: params.segment,
      sourceRef: verifiedSourceRef,
    }).sections;

  const sanitizedSections: EntrySection[] = [];
  for (const sec of rawSections) {
    const secTitle = String(sec?.title ?? "").trim();
    const cleanedHtml = sanitizeClinicalHtml(String(sec?.html ?? "")).trim();
    if (!secTitle && !cleanedHtml) continue;

    const normalizedSources =
      normalizeSectionSourceRefs(sec?.sources) ?? [verifiedSourceRef];
    sanitizedSections.push({
      title: secTitle || `${knowledgeLabel}: ${originalTerm}`,
      html: cleanedHtml || `<p>${escapeHtml(summary || originalTerm)}</p>`,
      sources: normalizedSources,
    });
  }

  if (sanitizedSections.length === 0) {
    const quote = extractSupportingQuote(proposal);
    const desc = summary || baseExtracted.description || originalTerm;
    const fallbackHtml = quote
      ? `<p>${escapeHtml(desc)}</p><blockquote>${escapeHtml(quote)}</blockquote>`
      : `<p>${escapeHtml(desc)}</p>`;
    sanitizedSections.push({
      title: `${knowledgeLabel}: ${originalTerm}`,
      html: sanitizeClinicalHtml(fallbackHtml),
      sources: [verifiedSourceRef],
    });
  }

  const relationshipType =
    draft?.relationship_type ?? existingReviewed?.relationship_type ?? "primary_source";
  if (!VALID_RELATIONSHIP_TYPES.includes(relationshipType)) {
    return {
      ok: false,
      error: `Invalid relationship_type: ${relationshipType}.`,
    };
  }

  const sanitizedImages: EntryImage[] = [];
  const seenImageUrls = new Set<string>();
  const rawImages =
    draft?.images ?? existingReviewed?.images ?? baseExtracted.images ?? [];
  if (Array.isArray(rawImages)) {
    for (const img of rawImages) {
      const url = String(img?.url ?? "").trim();
      if (!url || seenImageUrls.has(url)) continue;
      if (!/^https?:\/\//i.test(url) && !url.startsWith("/")) continue;
      seenImageUrls.add(url);
      const caption = String(img?.caption ?? "").trim();
      sanitizedImages.push(caption ? { url, caption } : { url });
    }
  }

  return {
    ok: true,
    payload: {
      title,
      slug,
      category: rawCategory,
      icon: (draft?.icon ?? existingReviewed?.icon ?? "📜").trim() || "📜",
      sanskrit_name: sanskritName,
      summary,
      dosha_tags: doshaTags,
      species_tags: speciesTags.length > 0 ? speciesTags : ["Cattle", "Buffalo"],
      sections: sanitizedSections,
      images: sanitizedImages,
      knowledge_category: knowledgeCat,
      original_term: originalTerm,
      relationship_type: relationshipType,
      ...(draft?.clinical_notes?.trim()
        ? { clinical_notes: draft.clinical_notes.trim() }
        : existingReviewed?.clinical_notes
        ? { clinical_notes: existingReviewed.clinical_notes }
        : {}),
    },
  };
}

export async function listReviewProposals(
  store: ReviewStorePort,
  actorRole: UserRole,
  filters: ReviewProposalsFilter = {}
): Promise<ReviewServiceResult<ReviewProposalsListResponse>> {
  if (!canReviewEntry(actorRole)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Clinical reviewer or administrator role required.",
    };
  }

  const limit = Math.min(Math.max(filters.limit ?? 25, 1), 100);
  const offset = Math.max(filters.offset ?? 0, 0);
  const status = filters.status ?? "pending";
  const knowledgeCategory = filters.knowledgeCategory ?? "all";
  const sourceDocumentId = filters.sourceDocumentId ?? null;
  const proposedAction = filters.proposedAction ?? "all";

  const [{ rows, total }, allDocs] = await Promise.all([
    store.listProposals({
      status,
      knowledgeCategory,
      sourceDocumentId,
      proposedAction,
      limit,
      offset,
    }),
    store.listAllSourceDocuments(),
  ]);

  const docMap = new Map(allDocs.map((d) => [d.id, d]));
  const missingDocIds = Array.from(
    new Set(rows.map((r) => r.source_document_id).filter((id) => !docMap.has(id)))
  );
  if (missingDocIds.length > 0) {
    const extraDocs = await store.listSourceDocumentsByIds(missingDocIds);
    for (const d of extraDocs) docMap.set(d.id, d);
  }

  const summaries: ReviewProposalSummary[] = rows.map((proposal) => ({
    proposal,
    sourceDocument: docMap.get(proposal.source_document_id) ?? null,
    supportingQuote: extractSupportingQuote(proposal),
    pageInfo: buildPageInfoFromProposal(proposal, null),
  }));

  return {
    ok: true,
    status: 200,
    data: {
      proposals: summaries,
      total,
      limit,
      offset,
      sourceDocuments: allDocs,
    },
  };
}

export async function getReviewProposalDetail(
  store: ReviewStorePort,
  actorRole: UserRole,
  proposalId: string
): Promise<ReviewServiceResult<ReviewProposalDetailResponse>> {
  if (!canReviewEntry(actorRole)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Clinical reviewer or administrator role required.",
    };
  }

  const proposal = await store.findProposalById(proposalId);
  if (!proposal) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      error: "Staged proposal not found.",
    };
  }

  const [
    docs,
    segment,
    documentImages,
    matchedEntryPreview,
    reviewedEntryPreview,
    previousRejectedMatches,
    reviewHistory,
  ] = await Promise.all([
    store.listSourceDocumentsByIds([proposal.source_document_id]),
    proposal.source_segment_id
      ? store.findSegmentById(proposal.source_segment_id)
      : Promise.resolve(null),
    store.findDocumentImages
      ? store.findDocumentImages(proposal.source_document_id)
      : Promise.resolve([]),
    proposal.matched_entry_id
      ? store.findEntryPreviewById(proposal.matched_entry_id)
      : Promise.resolve(null),
    proposal.reviewed_entry_id &&
    proposal.reviewed_entry_id !== proposal.matched_entry_id
      ? store.findEntryPreviewById(proposal.reviewed_entry_id)
      : Promise.resolve(null),
    proposal.proposal_fingerprint
      ? store.findRejectedByFingerprint({
          sourceDocumentId: proposal.source_document_id,
          proposalFingerprint: proposal.proposal_fingerprint,
          excludeProposalId: proposal.id,
        })
      : Promise.resolve([]),
    store.getProposalReviewHistory(proposal.id),
  ]);

  const resolvedReviewedPreview =
    proposal.reviewed_entry_id &&
    proposal.reviewed_entry_id === proposal.matched_entry_id
      ? matchedEntryPreview
      : reviewedEntryPreview;

  return {
    ok: true,
    status: 200,
    data: {
      proposal,
      originalExtractedPayload: proposal.extracted_payload,
      reviewedPayload: proposal.reviewed_payload ?? null,
      originalTerm:
        proposal.original_term ||
        proposal.extracted_payload?.original_term ||
        proposal.proposed_title,
      knowledgeCategory:
        proposal.knowledge_category ??
        proposal.extracted_payload?.knowledge_category ??
        null,
      supportingQuote: extractSupportingQuote(proposal),
      sourceDocument: docs[0] ?? null,
      documentImages,
      segment,
      pageInfo: buildPageInfoFromProposal(proposal, segment),
      duplicateSuggestions: proposal.extracted_payload?.match_suggestions ?? [],
      matchedEntryPreview,
      reviewedEntryPreview: resolvedReviewedPreview,
      previousRejectedMatches,
      reviewHistory,
    },
  };
}

export async function executeReviewDecision(
  store: ReviewStorePort,
  actor: ReviewActor,
  proposalId: string,
  request: ReviewDecisionRequest
): Promise<ReviewServiceResult<ReviewMutationRpcOutput>> {
  if (!canReviewEntry(actor.role)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Clinical reviewer or administrator role required.",
    };
  }

  const proposal = await store.findProposalById(proposalId);
  if (!proposal) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      error: "Staged proposal not found.",
    };
  }

  if (
    typeof request.expectedVersion === "number" &&
    typeof proposal.review_version === "number" &&
    proposal.review_version !== request.expectedVersion
  ) {
    return {
      ok: false,
      status: 409,
      code: "VERSION_CONFLICT",
      error: `Proposal review_version changed (${proposal.review_version} != ${request.expectedVersion}). Reload before submitting.`,
    };
  }

  const notes = (request.reviewerNotes ?? "").trim();

  if (
    request.action === "save_edits" ||
    request.action === "request_revision" ||
    request.action === "reject"
  ) {
    if (
      proposal.review_status === "approved" ||
      proposal.review_status === "published" ||
      proposal.review_status === "rejected"
    ) {
      return {
        ok: false,
        status: 409,
        code: "INVALID_STATUS_TRANSITION",
        error: `Proposal in status '${proposal.review_status}' cannot undergo '${request.action}'.`,
      };
    }

    if (request.action === "request_revision") {
      const transition = validateReviewTransition(
        proposal.review_status,
        "needs_revision"
      );
      if (!transition.valid) {
        return {
          ok: false,
          status: 409,
          code: "INVALID_STATUS_TRANSITION",
          error: transition.reason ?? "Invalid transition.",
        };
      }
      if (!notes) {
        return {
          ok: false,
          status: 400,
          code: "REVISION_NOTE_REQUIRED",
          error: "Requesting revision requires a non-empty reviewer note.",
        };
      }
    }

    if (request.action === "reject") {
      const transition = validateReviewTransition(
        proposal.review_status,
        "rejected"
      );
      if (!transition.valid) {
        return {
          ok: false,
          status: 409,
          code: "INVALID_STATUS_TRANSITION",
          error: transition.reason ?? "Invalid transition.",
        };
      }
      if (!notes) {
        return {
          ok: false,
          status: 400,
          code: "REJECTION_REASON_REQUIRED",
          error: "Rejecting a proposal requires a non-empty reason.",
        };
      }
    }

    let sanitizedPayload: ReviewedStagedPayload | null = null;
    if (request.action === "save_edits" || request.draft) {
      if (request.action === "save_edits" && !request.draft) {
        return {
          ok: false,
          status: 400,
          code: "DRAFT_REQUIRED",
          error: "Saving edits requires a draft payload.",
        };
      }
      const [docs, segment] = await Promise.all([
        store.listSourceDocumentsByIds([proposal.source_document_id]),
        proposal.source_segment_id
          ? store.findSegmentById(proposal.source_segment_id)
          : Promise.resolve(null),
      ]);
      const built = sanitizeReviewedDraftPayload({
        proposal,
        draft: request.draft,
        sourceDocument: docs[0] ?? null,
        segment,
      });
      if (!built.ok) {
        return {
          ok: false,
          status: 400,
          code: "INVALID_DRAFT",
          error: built.error,
        };
      }
      sanitizedPayload = built.payload;
    }

    const op =
      request.action === "save_edits"
        ? "save_edits"
        : request.action === "request_revision"
        ? "request_revision"
        : "reject";

    const result = await store.rpcReviewUpdateProposal({
      proposalId: proposal.id,
      operation: op,
      reviewedPayload: sanitizedPayload,
      reviewerNotes: request.reviewerNotes !== undefined ? notes : null,
      expectedVersion: request.expectedVersion ?? null,
    });

    return { ok: true, status: 200, data: result };
  }

  if (
    request.action === "approve_create" ||
    request.action === "approve_merge"
  ) {
    if (proposal.review_status === "rejected") {
      return {
        ok: false,
        status: 409,
        code: "INVALID_STATUS_TRANSITION",
        error: "Rejected proposals cannot be approved.",
      };
    }

    // Idempotent check before mutating
    if (
      proposal.review_status === "approved" ||
      proposal.review_status === "published" ||
      proposal.reviewed_entry_id
    ) {
      return {
        ok: true,
        status: 200,
        data: {
          ok: true,
          idempotent_replay: true,
          proposal_id: proposal.id,
          mode: proposal.proposed_action,
          review_status: proposal.review_status,
          review_version: proposal.review_version ?? 1,
          reviewed_by: proposal.reviewed_by,
          reviewed_entry_id: proposal.reviewed_entry_id ?? null,
          published_entry_id: proposal.published_entry_id ?? null,
        },
      };
    }

    const mode: "create" | "merge" =
      request.action === "approve_merge" ? "merge" : "create";

    if (mode === "create" && request.targetEntryId) {
      return {
        ok: false,
        status: 400,
        code: "UNEXPECTED_TARGET_ENTRY",
        error: "targetEntryId must not be set when creating a new entry.",
      };
    }

    let resolvedTargetEntryId: string | null = null;
    if (mode === "merge") {
      // Never infer merge target silently from fuzzy score; require explicit reviewer selection
      if (!request.targetEntryId) {
        return {
          ok: false,
          status: 400,
          code: "TARGET_ENTRY_REQUIRED",
          error:
            "Merging requires an explicit targetEntryId selected by the clinical reviewer.",
        };
      }
      const targetEntry = await store.findEntryPreviewById(request.targetEntryId);
      if (!targetEntry) {
        return {
          ok: false,
          status: 404,
          code: "TARGET_ENTRY_NOT_FOUND",
          error: "Selected target encyclopedia entry does not exist.",
        };
      }
      if (targetEntry.status === "archived") {
        return {
          ok: false,
          status: 409,
          code: "TARGET_ENTRY_ARCHIVED",
          error: "Cannot merge a proposal into an archived entry.",
        };
      }
      resolvedTargetEntryId = targetEntry.id;
    }

    const [docs, segment] = await Promise.all([
      store.listSourceDocumentsByIds([proposal.source_document_id]),
      proposal.source_segment_id
        ? store.findSegmentById(proposal.source_segment_id)
        : Promise.resolve(null),
    ]);

    const built = sanitizeReviewedDraftPayload({
      proposal,
      draft: request.draft,
      sourceDocument: docs[0] ?? null,
      segment,
    });
    if (!built.ok) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_DRAFT",
        error: built.error,
      };
    }

    const relType =
      request.relationshipType ??
      built.payload.relationship_type ??
      "primary_source";

    const result = await store.rpcApproveAndConvertProposal({
      proposalId: proposal.id,
      mode,
      targetEntryId: resolvedTargetEntryId,
      reviewedPayload: built.payload,
      reviewerNotes: notes,
      relationshipType: relType,
      confirmPublishedTarget: Boolean(
        request.publishImmediately ?? request.confirmPublishedTarget
      ),
      expectedVersion: request.expectedVersion ?? null,
    });

    return { ok: true, status: 200, data: result };
  }

  return {
    ok: false,
    status: 400,
    code: "INVALID_ACTION",
    error: `Unsupported review action: ${String(request.action)}`,
  };
}

export interface BulkApproveProposalsRequest {
  proposalIds?: string[];
  approveAllPending?: boolean;
  filters?: ReviewProposalsFilter;
  publishImmediately?: boolean;
  reviewerNotes?: string;
}

export interface BulkApproveItemResult {
  proposalId: string;
  title: string;
  ok: boolean;
  mode?: "create" | "merge";
  entryId?: string | null;
  entryStatus?: string | null;
  error?: string;
}

export interface BulkApproveProposalsResponse {
  totalAttempted: number;
  succeededCount: number;
  failedCount: number;
  skippedCount: number;
  results: BulkApproveItemResult[];
}

/**
 * Approves and publishes multiple staged proposals sequentially, preserving each
 * proposal's hydrated segment content, tables, and source provenance links.
 */
export async function executeBulkApproveProposals(
  store: ReviewStorePort,
  actor: ReviewActor,
  request: BulkApproveProposalsRequest
): Promise<ReviewServiceResult<BulkApproveProposalsResponse>> {
  if (!canReviewEntry(actor.role)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Administrator role required to bulk approve proposals.",
    };
  }

  const publishImmediately = request.publishImmediately !== false;
  const reviewerNotes =
    (request.reviewerNotes ?? "").trim() ||
    "Bulk approved & published by admin.";

  const targetProposals: StagedEntry[] = [];
  if (Array.isArray(request.proposalIds) && request.proposalIds.length > 0) {
    const uniqueIds = Array.from(new Set(request.proposalIds));
    for (const id of uniqueIds) {
      const prop = await store.findProposalById(id);
      if (prop) targetProposals.push(prop);
    }
  } else if (request.approveAllPending) {
    const reqStatus = request.filters?.status;
    const statusesToLoad: StagedReviewStatus[] =
      reqStatus === "needs_revision"
        ? ["needs_revision"]
        : reqStatus === "pending"
        ? ["pending"]
        : ["pending", "needs_revision"];

    for (const st of statusesToLoad) {
      let offset = 0;
      const batchSize = 100;
      while (offset < 500) {
        const res = await store.listProposals({
          status: st,
          knowledgeCategory: request.filters?.knowledgeCategory ?? "all",
          sourceDocumentId: request.filters?.sourceDocumentId ?? null,
          proposedAction: request.filters?.proposedAction ?? "all",
          limit: batchSize,
          offset,
        });
        targetProposals.push(...res.rows);
        if (res.rows.length < batchSize || targetProposals.length >= 500) break;
        offset += batchSize;
      }
    }
  } else {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      error: "Specify proposalIds or set approveAllPending: true.",
    };
  }

  const results: BulkApproveItemResult[] = [];
  let succeededCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  for (const prop of targetProposals) {
    if (
      prop.review_status === "approved" ||
      prop.review_status === "published" ||
      prop.review_status === "rejected"
    ) {
      skippedCount += 1;
      continue;
    }

    let useMerge = false;
    if (prop.proposed_action === "merge" && prop.matched_entry_id) {
      const targetEntry = await store.findEntryPreviewById(
        prop.matched_entry_id
      );
      if (targetEntry && targetEntry.status !== "archived") {
        useMerge = true;
      }
    }

    try {
      const outcome = await executeReviewDecision(store, actor, prop.id, {
        action: useMerge ? "approve_merge" : "approve_create",
        targetEntryId: useMerge ? prop.matched_entry_id : undefined,
        publishImmediately,
        confirmPublishedTarget: true,
        reviewerNotes,
        expectedVersion: prop.review_version,
      });

      if (!outcome.ok) {
        failedCount += 1;
        results.push({
          proposalId: prop.id,
          title: prop.proposed_title,
          ok: false,
          error: outcome.error,
        });
      } else {
        succeededCount += 1;
        results.push({
          proposalId: prop.id,
          title: prop.proposed_title,
          ok: true,
          mode: useMerge ? "merge" : "create",
          entryId: outcome.data.reviewed_entry_id ?? null,
          entryStatus: outcome.data.entry_status ?? null,
        });
      }
    } catch (err) {
      failedCount += 1;
      results.push({
        proposalId: prop.id,
        title: prop.proposed_title,
        ok: false,
        error: err instanceof Error ? err.message : "Bulk approval error.",
      });
    }
  }

  return {
    ok: true,
    status: 200,
    data: {
      totalAttempted: succeededCount + failedCount,
      succeededCount,
      failedCount,
      skippedCount,
      results,
    },
  };
}
