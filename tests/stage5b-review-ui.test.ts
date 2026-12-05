import test from "node:test";
import assert from "node:assert/strict";
import {
  DOCX_MISSING_PAGE_MESSAGE,
  buildInitialReviewFormState,
  buildReviewQueueQueryString,
  filterProposalSummariesByQuery,
  formatReviewApiErrorMessage,
  formatSourcePageDisplay,
  getReviewPageAccessDecision,
  isReviewFormDirty,
  serializeFormToDraftInput,
  validateReviewDecisionClient,
} from "../src/lib/review/review-ui-helpers";
import {
  KNOWLEDGE_CATEGORY_VALUES,
  executeReviewDecision,
  getReviewProposalDetail,
  listReviewProposals,
  type EntryPreviewSummary,
  type ReviewProposalDetailResponse,
  type ReviewStorePort,
} from "../src/lib/review/review-service";
import {
  calculateScaledDimensions,
  formatCompressedFileName,
} from "../src/lib/image-compress";
import { buildHerbIndex } from "../src/lib/herb-index";
import {
  formatSegmentBlocksToSections,
  hydrateRichProposalSections,
} from "../src/lib/review/segment-formatter";
import { normalizeUserRole } from "../src/lib/types";
import type {
  AuthSessionState,
  ClinicalEntry,
  SourceDocument,
  StagedEntry,
} from "../src/lib/types";

function makeSession(
  overrides: Partial<AuthSessionState> = {}
): AuthSessionState {
  return {
    configured: true,
    user: { id: "u-1", email: "admin@pashu.org" },
    profile: null,
    role: "admin",
    isDemoPreview: false,
    ...overrides,
  };
}

function makeSampleDetail(overrides?: {
  mimeType?: SourceDocument["mime_type"];
  startPage?: number | null;
  endPage?: number | null;
  reviewedPayload?: StagedEntry["reviewed_payload"];
}): ReviewProposalDetailResponse {
  const isPdf = overrides?.mimeType === "application/pdf";
  const startPage = overrides?.startPage ?? (isPdf ? 12 : null);
  const endPage = overrides?.endPage ?? (isPdf ? 13 : null);

  const proposal: StagedEntry = {
    id: "prop-ui-1",
    ingestion_job_id: "ing-1",
    ai_extraction_job_id: "ai-1",
    source_document_id: "doc-1",
    source_segment_id: "seg-1",
    knowledge_category: "medicinal_plant",
    original_term: "Shikakai",
    proposal_fingerprint: "fp-shikakai",
    proposed_title: "Acacia concinna",
    proposed_slug: "acacia-concinna",
    proposed_category: "Fundamentals",
    matched_entry_id: "entry-pub-1",
    reviewed_entry_id: null,
    published_entry_id: null,
    proposed_action: "merge",
    confidence_score: 0.92,
    extracted_payload: {
      sanskrit_name: "Saptala",
      summary: "Used externally as a mild cleansing wash.",
      dosha_tags: ["Kapha", "Pitta"],
      species_tags: ["Cattle", "Buffalo"],
      sections: [
        {
          title: "Botanical Description",
          html: "<p>Pods contain saponins.</p>",
          sources: [
            {
              source_document_id: "doc-1",
              document_title: isPdf ? "Classical.pdf" : "Acacia concinna.docx",
              excerpt: "Pods are rich in saponins and used in skin washes.",
              ...(startPage !== null
                ? { page_numbers: [startPage], page_range: `p. ${startPage}` }
                : {}),
            },
          ],
        },
      ],
      images: [],
      source_segment_ids: ["seg-1"],
      knowledge_category: "medicinal_plant",
      original_term: "Shikakai",
      evidence: {
        supporting_quote: "Pods are rich in saponins and used in skin washes.",
        source_document_id: "doc-1",
        source_segment_id: "seg-1",
        segment_order: 3,
        heading: "Botanical Profile",
        start_page: startPage,
        end_page: endPage,
      },
      match_suggestions: [
        {
          match_source: "published_entry",
          record_id: "entry-pub-1",
          title: "Skin Wash Protocol",
          slug: "skin-wash-protocol",
          category: "Preventive Care",
          match_type: "fuzzy",
          score: 0.89,
          rationale: "Related dermatological topical herb.",
        },
      ],
      extraction_metadata: {
        provider_name: "gemini",
        model_name: "gemini-3.5-flash",
        prompt_version: "stage5a-v1.0",
      },
    },
    reviewed_payload: overrides?.reviewedPayload ?? null,
    review_status: "pending",
    reviewer_notes: "",
    reviewed_by: null,
    reviewed_at: null,
    last_edited_by: null,
    last_edited_at: null,
    review_version: 1,
    created_at: "2026-12-05T06:00:00.000Z",
    updated_at: "2026-12-05T06:00:00.000Z",
  };

  return {
    proposal,
    originalExtractedPayload: proposal.extracted_payload,
    reviewedPayload: proposal.reviewed_payload ?? null,
    originalTerm: "Shikakai",
    knowledgeCategory: "medicinal_plant",
    supportingQuote: "Pods are rich in saponins and used in skin washes.",
    sourceDocument: {
      id: "doc-1",
      filename: isPdf ? "Classical.pdf" : "Acacia concinna.docx",
      mime_type:
        overrides?.mimeType ??
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      page_count: isPdf ? 40 : null,
      processing_status: "extracted",
    },
    segment: {
      id: "seg-1",
      source_document_id: "doc-1",
      segment_order: 3,
      detected_heading: "Botanical Profile",
      extracted_text: "Shikakai pods are rich in saponins and used in skin washes.",
      start_page: startPage,
      end_page: endPage,
      detected_concept: "Acacia concinna",
    },
    pageInfo:
      startPage !== null
        ? {
            hasFixedPages: true,
            startPage,
            endPage,
            segmentOrder: 3,
            heading: "Botanical Profile",
            label: `pp. ${startPage}-${endPage}`,
          }
        : {
            hasFixedPages: false,
            startPage: null,
            endPage: null,
            segmentOrder: 3,
            heading: "Botanical Profile",
            label: "Segment #3 · Botanical Profile (No fixed pages)",
          },
    duplicateSuggestions: proposal.extracted_payload.match_suggestions ?? [],
    matchedEntryPreview: {
      id: "entry-pub-1",
      slug: "skin-wash-protocol",
      title: "Skin Wash Protocol",
      category: "Preventive Care",
      sanskrit_name: "Tvak Shodhana",
      summary: "Topical cleansing regimen.",
      dosha_tags: ["Kapha"],
      species_tags: ["Cattle"],
      sections: [{ title: "Indications", html: "<p>Topical use</p>" }],
      status: "published",
      updated_at: "2026-12-01T00:00:00.000Z",
    },
    reviewedEntryPreview: null,
    previousRejectedMatches: [],
    reviewHistory: [],
  };
}

test("Phase 8 (1-4): Two-role access control gating (user denied, admin allowed, demo preview blocked)", () => {
  assert.equal(normalizeUserRole("viewer"), "user");
  assert.equal(normalizeUserRole("editor"), "user");
  assert.equal(normalizeUserRole("reviewer"), "admin");
  assert.equal(normalizeUserRole("admin"), "admin");

  assert.equal(
    getReviewPageAccessDecision(makeSession({ user: null, role: "user" })),
    "redirect_login"
  );
  assert.equal(
    getReviewPageAccessDecision(makeSession({ isDemoPreview: true, role: "admin" })),
    "redirect_login"
  );
  assert.equal(
    getReviewPageAccessDecision(makeSession({ role: "user" })),
    "forbidden_role"
  );
  assert.equal(
    getReviewPageAccessDecision(makeSession({ role: "admin" })),
    "authorized"
  );
});

test("Phase 8 (5-7): Queue query building, search by original term/title, all 8 categories, and DOCX missing page message", () => {
  assert.equal(KNOWLEDGE_CATEGORY_VALUES.length, 8);
  const qs = buildReviewQueueQueryString({
    status: "pending",
    knowledgeCategory: "formulation_ingredient",
    sourceDocumentId: "doc-1",
    proposedAction: "merge",
    limit: 20,
    offset: 20,
  });
  assert.match(qs, /status=pending/);
  assert.match(qs, /knowledge_category=formulation_ingredient/);
  assert.match(qs, /source_document_id=doc-1/);
  assert.match(qs, /proposed_action=merge/);
  assert.match(qs, /offset=20/);

  const docxDetail = makeSampleDetail({
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    startPage: null,
    endPage: null,
  });
  const pdfDetail = makeSampleDetail({
    mimeType: "application/pdf",
    startPage: 14,
    endPage: 15,
  });

  assert.equal(
    formatSourcePageDisplay(docxDetail.pageInfo, docxDetail.sourceDocument?.mime_type),
    DOCX_MISSING_PAGE_MESSAGE
  );
  assert.equal(
    formatSourcePageDisplay(pdfDetail.pageInfo, pdfDetail.sourceDocument?.mime_type),
    "Pages 14–15"
  );

  const filteredByOriginal = filterProposalSummariesByQuery(
    [
      {
        proposal: docxDetail.proposal,
        sourceDocument: docxDetail.sourceDocument,
        supportingQuote: docxDetail.supportingQuote,
        pageInfo: docxDetail.pageInfo,
      },
    ],
    "shikakai"
  );
  assert.equal(filteredByOriginal.length, 1);

  const filteredMiss = filterProposalSummariesByQuery(
    [
      {
        proposal: docxDetail.proposal,
        sourceDocument: docxDetail.sourceDocument,
        supportingQuote: docxDetail.supportingQuote,
        pageInfo: docxDetail.pageInfo,
      },
    ],
    "nonexistent-term"
  );
  assert.equal(filteredMiss.length, 0);
});

test("Phase 8 (8-12): Form edits preserve original payload, revision/reject require notes, create & merge validations", async () => {
  const detail = makeSampleDetail();
  const originalPayloadSnapshot = JSON.stringify(detail.originalExtractedPayload);

  const initialForm = buildInitialReviewFormState(detail);
  const editedForm = {
    ...initialForm,
    title: "Acacia concinna (Reviewed Monograph)",
    sanskrit_name: "Saptala",
  };
  assert.equal(isReviewFormDirty(initialForm, initialForm), false);
  assert.equal(isReviewFormDirty(initialForm, editedForm), true);

  // Original extraction object remains completely unaltered
  assert.equal(
    JSON.stringify(detail.originalExtractedPayload),
    originalPayloadSnapshot
  );

  // Revision request requires note
  const revMissing = validateReviewDecisionClient({
    action: "request_revision",
    form: editedForm,
    reviewerNotes: "   ",
    confirmMerge: false,
    confirmPublishedTarget: false,
  });
  assert.equal(revMissing.ok, false);

  // Rejection requires reason
  const rejMissing = validateReviewDecisionClient({
    action: "reject",
    form: editedForm,
    reviewerNotes: "",
    confirmMerge: false,
    confirmPublishedTarget: false,
  });
  assert.equal(rejMissing.ok, false);

  // Merge requires target entry & explicit confirmation & extra confirmation for published entries
  const publishedTarget: Pick<ClinicalEntry, "id" | "title" | "status"> = {
    id: "entry-pub-1",
    title: "Skin Wash Protocol",
    status: "published",
  };
  const mergeNoTarget = validateReviewDecisionClient({
    action: "approve_merge",
    form: editedForm,
    reviewerNotes: "",
    targetEntry: null,
    confirmMerge: true,
    confirmPublishedTarget: true,
  });
  assert.equal(mergeNoTarget.ok, false);

  const mergeNoComparisonConfirm = validateReviewDecisionClient({
    action: "approve_merge",
    form: editedForm,
    reviewerNotes: "",
    targetEntry: publishedTarget,
    confirmMerge: false,
    confirmPublishedTarget: false,
  });
  assert.equal(mergeNoComparisonConfirm.ok, false);

  const mergeOk = validateReviewDecisionClient({
    action: "approve_merge",
    form: editedForm,
    reviewerNotes: "Verified against source segment.",
    targetEntry: publishedTarget,
    confirmMerge: true,
    confirmPublishedTarget: false,
  });
  assert.equal(mergeOk.ok, true);

  // Verify approve_create invocation delegates through backend RPC keeping status in_review
  let capturedRpcCall: { mode: string; title: string } | null = null;
  const mockStore: ReviewStorePort = {
    async listProposals() {
      return { rows: [detail.proposal], total: 1 };
    },
    async listSourceDocumentsByIds() {
      return detail.sourceDocument ? [detail.sourceDocument] : [];
    },
    async listAllSourceDocuments() {
      return detail.sourceDocument ? [detail.sourceDocument] : [];
    },
    async findProposalById() {
      return detail.proposal;
    },
    async findSegmentById() {
      return detail.segment;
    },
    async findEntryPreviewById() {
      return detail.matchedEntryPreview as EntryPreviewSummary;
    },
    async findRejectedByFingerprint() {
      return [];
    },
    async getProposalReviewHistory() {
      return [];
    },
    async rpcReviewUpdateProposal() {
      throw new Error("not called");
    },
    async rpcApproveAndConvertProposal(params) {
      capturedRpcCall = {
        mode: params.mode,
        title: params.reviewedPayload.title,
      };
      return {
        ok: true,
        idempotent_replay: false,
        proposal_id: params.proposalId,
        mode: params.mode,
        review_status: "approved",
        review_version: 2,
        reviewed_by: "reviewer-1",
        reviewed_entry_id: "new-entry-in-review-1",
        published_entry_id: null,
        entry_status: "in_review",
      };
    },
  };

  const listCheck = await listReviewProposals(mockStore, "admin", {});
  assert.equal(listCheck.ok, true);
  const detailCheck = await getReviewProposalDetail(
    mockStore,
    "admin",
    detail.proposal.id
  );
  assert.equal(detailCheck.ok, true);

  const createOutcome = await executeReviewDecision(
    mockStore,
    { userId: "admin-1", email: "doc@pashu.org", role: "admin" },
    detail.proposal.id,
    {
      action: "approve_create",
      draft: serializeFormToDraftInput(editedForm),
      reviewerNotes: "Verified by clinician.",
      expectedVersion: 1,
    }
  );
  assert.equal(createOutcome.ok, true);
  assert.deepEqual(capturedRpcCall, {
    mode: "create",
    title: "Acacia concinna (Reviewed Monograph)",
  });
  if (createOutcome.ok) {
    assert.equal(createOutcome.data.entry_status, "in_review");
    assert.equal(createOutcome.data.published_entry_id, null);
    assert.equal(createOutcome.data.reviewed_entry_id, "new-entry-in-review-1");
  }
});

test("Phase 8 (13-15): API error formatting, image resize calculations, and dynamic herb index", () => {
  const err401 = formatReviewApiErrorMessage(401, {
    code: "UNAUTHENTICATED",
    error: "Authentication required.",
  });
  assert.match(err401, /session has expired/i);

  const err403 = formatReviewApiErrorMessage(403, {
    code: "FORBIDDEN",
    error: "Denied",
  });
  assert.match(err403, /Administrator/i);

  const err409Version = formatReviewApiErrorMessage(409, {
    code: "VERSION_CONFLICT",
    error: "Version conflict: expected 1, current 2",
  });
  assert.match(err409Version, /updated by another session/i);

  const err500 = formatReviewApiErrorMessage(500, {
    error: "Database timeout",
  });
  assert.equal(err500, "Database timeout");

  assert.deepEqual(calculateScaledDimensions(2560, 1280, 1280), {
    width: 1280,
    height: 640,
  });
  assert.deepEqual(calculateScaledDimensions(800, 600, 1280), {
    width: 800,
    height: 600,
  });
  assert.equal(
    formatCompressedFileName("wound_plate.PNG", "image/webp"),
    "wound_plate.webp"
  );

  const herbs = buildHerbIndex([
    {
      id: "entry-acacia",
      slug: "acacia-concinna",
      category: "Fundamentals",
      icon: "🌿",
      title: "Acacia concinna",
      sanskrit_name: "Shikakai / Saptala",
      dosha_tags: ["Kapha"],
      species_tags: ["Cattle"],
      summary: "Medicinal plant used topically for dermatological washing.",
      sections: [
        {
          title: "Botanical Description & Parts Used",
          html: "<p>Pods and bark are prepared as a gentle herbal wash.</p>",
        },
      ],
      images: [],
      status: "published",
      review_note: "",
      author_id: null,
      author_name: "Admin",
      reviewed_by: null,
      published_at: "2026-01-01T00:00:00.000Z",
      sort_order: 1,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
  ]);
  assert.ok(herbs.some((h) => h.name === "Acacia concinna"));

  // Hydrating Stage 5A stub proposal preserves Definition, Root Concept, Key Terms table, Veterinary Applications, Context
  const sampleSeg = {
    id: "seg-kayachikitsa",
    source_document_id: "doc-1",
    segment_order: 1,
    detected_heading: "1. Kayachikitsa (कायचिकित्सा) — Internal Medicine",
    extracted_text: "Definition: The branch concerned with alleviating diseases.",
    start_page: null,
    end_page: null,
    detected_concept: "",
    structured_extraction: {
      blocks: [
        {
          type: "heading",
          text: "1. Kayachikitsa (कायचिकित्सा) — Internal Medicine",
        },
        {
          type: "paragraph",
          text: "Definition: The branch concerned with alleviating diseases affecting the entire body.",
        },
        {
          type: "paragraph",
          text: "Root concept: Kaaya relates to Agni (digestive fire) — governs digestion and metabolism.",
        },
        { type: "paragraph", text: "Key Terms" },
        {
          type: "table",
          rows: [
            ["Sanskrit Term", "Meaning"],
            ["ज्वर (Jvara)", "Fever"],
            ["अतिसार (Atisara)", "Diarrhoea"],
          ],
        },
        { type: "paragraph", text: "Veterinary Applications" },
        {
          type: "paragraph",
          text: "Digestive disorders, metabolic diseases, fever.",
        },
        { type: "paragraph", text: "Context" },
        {
          type: "paragraph",
          text: "Corresponds to general/internal medicine.",
        },
      ],
    },
  };

  const formatted = formatSegmentBlocksToSections({ segment: sampleSeg });
  assert.ok(formatted.some((s) => s.title === "Definition & Overview"));
  assert.ok(formatted.some((s) => s.title === "Key Terms" && s.html.includes("<table class=\"data-table\">")));
  assert.ok(formatted.some((s) => s.title === "Veterinary Applications"));
  assert.ok(formatted.some((s) => s.title === "Context"));

  const hydrated = hydrateRichProposalSections({
    proposalTitle: "Kayachikitsa",
    originalTerm: "Kayachikitsa",
    summary: "Branch of internal medicine",
    extractedPayload: {
      sections: [
        {
          title: "Extracted Proposal (treatment procedure)",
          html: "<p>Branch of internal medicine</p><blockquote>1. Kayachikitsa</blockquote>",
        },
      ],
    },
    segment: sampleSeg,
  });
  assert.equal(hydrated.sanskritNameSuggested, "कायचिकित्सा");
  assert.ok(hydrated.sections.length >= 4);
  assert.ok(hydrated.sections.some((s) => s.html.includes("Root concept:")));
  assert.ok(hydrated.sections.some((s) => s.html.includes("ज्वर (Jvara)")));
});
