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
    user: { id: "u-1", email: "doc@pashu.org" },
    profile: null,
    role: "reviewer",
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

test("Phase 8 (1-4): Access control gating for unauthenticated, viewer, editor, reviewer, and admin", () => {
  assert.equal(
    getReviewPageAccessDecision(makeSession({ user: null, role: "viewer" })),
    "redirect_login"
  );
  assert.equal(
    getReviewPageAccessDecision(makeSession({ isDemoPreview: true, role: "admin" })),
    "redirect_login"
  );
  assert.equal(
    getReviewPageAccessDecision(makeSession({ role: "viewer" })),
    "forbidden_role"
  );
  assert.equal(
    getReviewPageAccessDecision(makeSession({ role: "editor" })),
    "forbidden_role"
  );
  assert.equal(
    getReviewPageAccessDecision(makeSession({ role: "reviewer" })),
    "authorized"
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

  const mergeNoPubConfirm = validateReviewDecisionClient({
    action: "approve_merge",
    form: editedForm,
    reviewerNotes: "",
    targetEntry: publishedTarget,
    confirmMerge: true,
    confirmPublishedTarget: false,
  });
  assert.equal(mergeNoPubConfirm.ok, false);

  const mergeOk = validateReviewDecisionClient({
    action: "approve_merge",
    form: editedForm,
    reviewerNotes: "Verified against source segment.",
    targetEntry: publishedTarget,
    confirmMerge: true,
    confirmPublishedTarget: true,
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

  const listCheck = await listReviewProposals(mockStore, "reviewer", {});
  assert.equal(listCheck.ok, true);
  const detailCheck = await getReviewProposalDetail(
    mockStore,
    "reviewer",
    detail.proposal.id
  );
  assert.equal(detailCheck.ok, true);

  const createOutcome = await executeReviewDecision(
    mockStore,
    { userId: "reviewer-1", email: "doc@pashu.org", role: "reviewer" },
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

test("Phase 8 (13-14): Concurrency conflicts, expired sessions, and API error formatting surface cleanly", () => {
  const err401 = formatReviewApiErrorMessage(401, {
    code: "UNAUTHENTICATED",
    error: "Authentication required.",
  });
  assert.match(err401, /session has expired/i);

  const err403 = formatReviewApiErrorMessage(403, {
    code: "FORBIDDEN",
    error: "Denied",
  });
  assert.match(err403, /Clinical Reviewer or Administrator/i);

  const err409Version = formatReviewApiErrorMessage(409, {
    code: "VERSION_CONFLICT",
    error: "Version conflict: expected 1, current 2",
  });
  assert.match(err409Version, /updated by another session/i);

  const err500 = formatReviewApiErrorMessage(500, {
    error: "Database timeout",
  });
  assert.equal(err500, "Database timeout");
});
