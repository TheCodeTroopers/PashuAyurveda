import test from "node:test";
import assert from "node:assert/strict";
import {
  checkReviewerSessionError,
  executeBulkApproveProposals,
  executeReviewDecision,
  getReviewProposalDetail,
  listReviewProposals,
  sanitizeReviewedDraftPayload,
  validateReviewTransition,
  type EntryPreviewSummary,
  type ReviewActor,
  type ReviewProposalDetailResponse,
  type ReviewStorePort,
} from "../src/lib/review/review-service";
import {
  canManageUsers,
  canReviewEntry,
  type AuditLog,
  type AuthSessionState,
  type EntrySource,
  type SourceDocument,
  type StagedEntry,
} from "../src/lib/types";

type FakeEntryRecord = EntryPreviewSummary;

function makeInMemoryReviewHarness() {
  const docs = new Map<string, Pick<SourceDocument, "id" | "filename" | "mime_type" | "page_count" | "processing_status">>([
    [
      "doc-docx-1",
      {
        id: "doc-docx-1",
        filename: "Acacia concinna.docx",
        mime_type:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        page_count: null,
        processing_status: "extracted",
      },
    ],
    [
      "doc-pdf-1",
      {
        id: "doc-pdf-1",
        filename: "Classical Compendium.pdf",
        mime_type: "application/pdf",
        page_count: 42,
        processing_status: "extracted",
      },
    ],
  ]);

  const segments = new Map<
    string,
    NonNullable<ReviewProposalDetailResponse["segment"]>
  >([
    [
      "seg-docx-4",
      {
        id: "seg-docx-4",
        source_document_id: "doc-docx-1",
        segment_order: 4,
        detected_heading: "Phytochemical Constituents",
        extracted_text:
          "Tannins: Astringent, antimicrobial; useful in dandruff, wounds, skin infections.",
        start_page: null,
        end_page: null,
        detected_concept: "Wounds",
      },
    ],
    [
      "seg-pdf-12",
      {
        id: "seg-pdf-12",
        source_document_id: "doc-pdf-1",
        segment_order: 12,
        detected_heading: "Atisara Chikitsa",
        extracted_text:
          "Kutaja bark decoction given orally twice daily in bovine Atisara.",
        start_page: 14,
        end_page: 15,
        detected_concept: "Atisara",
      },
    ],
  ]);

  const entries = new Map<string, FakeEntryRecord>([
    [
      "entry-pub-atisara",
      {
        id: "entry-pub-atisara",
        slug: "atisara",
        title: "Atisara (Diarrhoea)",
        category: "Disease",
        sanskrit_name: "अतिसार · Atisara",
        summary: "Existing curated protocol for acute bovine diarrhoea.",
        dosha_tags: ["Pitta", "Vata"],
        species_tags: ["Cattle", "Buffalo"],
        sections: [
          {
            title: "What is it?",
            html: "<p>Curated clinical definition.</p>",
          },
        ],
        status: "published",
        updated_at: "2026-12-01T00:00:00.000Z",
      },
    ],
    [
      "entry-draft-wound",
      {
        id: "entry-draft-wound",
        slug: "vrana-wound-care",
        title: "Vrana (External Wound Care)",
        category: "Disease",
        sanskrit_name: "व्रण",
        summary: "Draft protocol under editorial preparation.",
        dosha_tags: ["Pitta"],
        species_tags: ["Cattle", "Goat"],
        sections: [
          {
            title: "Etiology",
            html: "<p>Existing curated wound section.</p>",
          },
        ],
        status: "draft",
        updated_at: "2026-12-02T00:00:00.000Z",
      },
    ],
    [
      "entry-archived-old",
      {
        id: "entry-archived-old",
        slug: "legacy-archived",
        title: "Legacy Archived Entry",
        category: "Disease",
        sanskrit_name: "",
        summary: "Archived.",
        dosha_tags: [],
        species_tags: ["Cattle"],
        sections: [{ title: "Old", html: "<p>Old</p>" }],
        status: "archived",
        updated_at: "2026-11-01T00:00:00.000Z",
      },
    ],
  ]);

  const proposals = new Map<string, StagedEntry>([
    [
      "prop-docx-wounds",
      {
        id: "prop-docx-wounds",
        ingestion_job_id: "ing-1",
        ai_extraction_job_id: "ai-1",
        source_document_id: "doc-docx-1",
        source_segment_id: "seg-docx-4",
        knowledge_category: "disease",
        original_term: "wounds",
        proposal_fingerprint: "fp-wounds-1",
        proposed_title: "Wounds",
        proposed_slug: "wounds",
        proposed_category: "Disease",
        matched_entry_id: null,
        reviewed_entry_id: null,
        published_entry_id: null,
        proposed_action: "create",
        confidence_score: 0.91,
        extracted_payload: {
          sanskrit_name: "",
          summary: "Condition noted as useful to manage with Acacia concinna tannins.",
          dosha_tags: ["Pitta"],
          species_tags: ["Cattle", "Buffalo"],
          sections: [
            {
              title: "Extracted Proposal (disease)",
              html: "<p>Original AI summary.</p><blockquote>Tannins: Astringent, antimicrobial; useful in dandruff, wounds, skin infections.</blockquote>",
              sources: [
                {
                  source_document_id: "doc-docx-1",
                  document_title: "Acacia concinna.docx",
                  excerpt:
                    "Tannins: Astringent, antimicrobial; useful in dandruff, wounds, skin infections.",
                },
              ],
            },
          ],
          images: [],
          source_segment_ids: ["seg-docx-4"],
          knowledge_category: "disease",
          original_term: "wounds",
          evidence: {
            supporting_quote:
              "Tannins: Astringent, antimicrobial; useful in dandruff, wounds, skin infections.",
            source_document_id: "doc-docx-1",
            source_segment_id: "seg-docx-4",
            segment_order: 4,
            heading: "Phytochemical Constituents",
            start_page: null,
            end_page: null,
            page_range_label: null,
          },
          match_suggestions: [
            {
              match_source: "existing_entry",
              record_id: "entry-draft-wound",
              title: "Vrana (External Wound Care)",
              slug: "vrana-wound-care",
              category: "Disease",
              match_type: "fuzzy",
              score: 0.85,
              rationale: "Conservative fuzzy match against wound care draft.",
            },
          ],
        },
        reviewed_payload: null,
        review_status: "pending",
        reviewer_notes: "",
        reviewed_by: null,
        reviewed_at: null,
        last_edited_by: null,
        last_edited_at: null,
        review_version: 1,
        created_at: "2026-12-05T06:00:00.000Z",
        updated_at: "2026-12-05T06:00:00.000Z",
      },
    ],
    [
      "prop-docx-rejected-prev",
      {
        id: "prop-docx-rejected-prev",
        ingestion_job_id: "ing-0",
        ai_extraction_job_id: "ai-0",
        source_document_id: "doc-docx-1",
        source_segment_id: "seg-docx-4",
        knowledge_category: "disease",
        original_term: "wounds",
        proposal_fingerprint: "fp-wounds-1",
        proposed_title: "Wounds (Old Run)",
        proposed_slug: "wounds-old-run",
        proposed_category: "Disease",
        matched_entry_id: null,
        reviewed_entry_id: null,
        published_entry_id: null,
        proposed_action: "create",
        confidence_score: 0.72,
        extracted_payload: {
          sanskrit_name: "",
          summary: "Duplicate historical mention.",
          dosha_tags: [],
          species_tags: ["Cattle"],
          sections: [],
          images: [],
          source_segment_ids: ["seg-docx-4"],
          evidence: {
            supporting_quote:
              "Tannins: Astringent, antimicrobial; useful in dandruff, wounds, skin infections.",
          },
        },
        reviewed_payload: null,
        review_status: "rejected",
        reviewer_notes: "Duplicate of existing wound protocol in prior batch.",
        reviewed_by: "reviewer-1",
        reviewed_at: "2026-12-04T10:00:00.000Z",
        last_edited_by: null,
        last_edited_at: null,
        review_version: 2,
        created_at: "2026-12-04T09:00:00.000Z",
        updated_at: "2026-12-04T10:00:00.000Z",
      },
    ],
    [
      "prop-docx-skin",
      {
        id: "prop-docx-skin",
        ingestion_job_id: "ing-1",
        ai_extraction_job_id: "ai-1",
        source_document_id: "doc-docx-1",
        source_segment_id: "seg-docx-4",
        knowledge_category: "symptom",
        original_term: "skin infections",
        proposal_fingerprint: "fp-skin-1",
        proposed_title: "Skin Infections",
        proposed_slug: "skin-infections",
        proposed_category: "Disease",
        matched_entry_id: null,
        reviewed_entry_id: null,
        published_entry_id: null,
        proposed_action: "create",
        confidence_score: 0.88,
        extracted_payload: {
          sanskrit_name: "",
          summary: "Skin infections manageable with antimicrobial tannins.",
          dosha_tags: ["Kapha"],
          species_tags: ["Cattle"],
          sections: [
            {
              title: "Extracted Proposal (symptom)",
              html: "<p>Skin infections noted.</p>",
              sources: [],
            },
          ],
          images: [],
          source_segment_ids: ["seg-docx-4"],
          knowledge_category: "symptom",
          original_term: "skin infections",
          evidence: {
            supporting_quote:
              "Tannins: Astringent, antimicrobial; useful in dandruff, wounds, skin infections.",
            source_document_id: "doc-docx-1",
            source_segment_id: "seg-docx-4",
            segment_order: 4,
            heading: "Phytochemical Constituents",
            start_page: null,
            end_page: null,
          },
        },
        reviewed_payload: null,
        review_status: "pending",
        reviewer_notes: "",
        reviewed_by: null,
        reviewed_at: null,
        last_edited_by: null,
        last_edited_at: null,
        review_version: 1,
        created_at: "2026-12-05T06:01:00.000Z",
        updated_at: "2026-12-05T06:01:00.000Z",
      },
    ],
    [
      "prop-pdf-atisara",
      {
        id: "prop-pdf-atisara",
        ingestion_job_id: "ing-2",
        ai_extraction_job_id: "ai-2",
        source_document_id: "doc-pdf-1",
        source_segment_id: "seg-pdf-12",
        knowledge_category: "treatment_procedure",
        original_term: "Kutaja decoction",
        proposal_fingerprint: "fp-kutaja-1",
        proposed_title: "Kutaja Decoction for Atisara",
        proposed_slug: "kutaja-decoction-atisara",
        proposed_category: "Disease",
        matched_entry_id: "entry-pub-atisara",
        reviewed_entry_id: null,
        published_entry_id: null,
        proposed_action: "merge",
        confidence_score: 0.94,
        extracted_payload: {
          sanskrit_name: "कुटज क्वाथ",
          summary: "Oral decoction for bovine Atisara.",
          dosha_tags: ["Pitta"],
          species_tags: ["Cattle"],
          sections: [
            {
              title: "Extracted Proposal (treatment procedure)",
              html: "<p>Kutaja bark decoction twice daily.</p>",
              sources: [],
            },
          ],
          images: [],
          source_segment_ids: ["seg-pdf-12"],
          knowledge_category: "treatment_procedure",
          original_term: "Kutaja decoction",
          evidence: {
            supporting_quote:
              "Kutaja bark decoction given orally twice daily in bovine Atisara.",
            source_document_id: "doc-pdf-1",
            source_segment_id: "seg-pdf-12",
            segment_order: 12,
            heading: "Atisara Chikitsa",
            start_page: 14,
            end_page: 15,
            page_range_label: "pp. 14-15",
          },
          match_suggestions: [
            {
              match_source: "published_entry",
              record_id: "entry-pub-atisara",
              title: "Atisara (Diarrhoea)",
              slug: "atisara",
              category: "Disease",
              match_type: "exact_normalized",
              score: 1.0,
              rationale: "Exact match against Atisara.",
            },
          ],
        },
        reviewed_payload: null,
        review_status: "pending",
        reviewer_notes: "",
        reviewed_by: null,
        reviewed_at: null,
        last_edited_by: null,
        last_edited_at: null,
        review_version: 1,
        created_at: "2026-12-05T06:02:00.000Z",
        updated_at: "2026-12-05T06:02:00.000Z",
      },
    ],
  ]);

  const entrySources: EntrySource[] = [];
  const auditLogs: AuditLog[] = [];
  let activeActor: ReviewActor = {
    userId: "admin-1",
    email: "admin@pashu.org",
    role: "admin",
  };
  let seq = 0;

  const store: ReviewStorePort = {
    async listProposals(filters) {
      let all = Array.from(proposals.values());
      if (filters.status !== "all") {
        all = all.filter((p) => p.review_status === filters.status);
      }
      if (filters.knowledgeCategory !== "all") {
        all = all.filter(
          (p) => p.knowledge_category === filters.knowledgeCategory
        );
      }
      if (filters.sourceDocumentId) {
        all = all.filter((p) => p.source_document_id === filters.sourceDocumentId);
      }
      if (filters.proposedAction !== "all") {
        all = all.filter((p) => p.proposed_action === filters.proposedAction);
      }
      all.sort((a, b) =>
        b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)
      );
      return {
        rows: all.slice(filters.offset, filters.offset + filters.limit),
        total: all.length,
      };
    },

    async listSourceDocumentsByIds(ids) {
      return ids
        .map((id) => docs.get(id))
        .filter((d): d is NonNullable<typeof d> => Boolean(d));
    },

    async listAllSourceDocuments() {
      return Array.from(docs.values());
    },

    async findProposalById(id) {
      return proposals.get(id) ?? null;
    },

    async findSegmentById(id) {
      return segments.get(id) ?? null;
    },

    async findEntryPreviewById(id) {
      return entries.get(id) ?? null;
    },

    async findRejectedByFingerprint(params) {
      return Array.from(proposals.values())
        .filter(
          (p) =>
            p.source_document_id === params.sourceDocumentId &&
            p.proposal_fingerprint === params.proposalFingerprint &&
            p.review_status === "rejected" &&
            p.id !== params.excludeProposalId
        )
        .map((p) => ({
          id: p.id,
          proposed_title: p.proposed_title,
          reviewer_notes: p.reviewer_notes,
          reviewed_by: p.reviewed_by,
          reviewed_at: p.reviewed_at,
          created_at: p.created_at,
        }));
    },

    async getProposalReviewHistory(proposalId) {
      return auditLogs.filter(
        (l) => l.target_type === "staged_entry" && l.target_id === proposalId
      );
    },

    async rpcReviewUpdateProposal(params) {
      const prop = proposals.get(params.proposalId)!;
      const prevStatus = prop.review_status;
      if (params.operation === "save_edits") {
        prop.reviewed_payload = params.reviewedPayload;
        prop.last_edited_by = activeActor.userId;
        prop.last_edited_at = new Date().toISOString();
        if (params.reviewerNotes !== null) {
          prop.reviewer_notes = params.reviewerNotes;
        }
      } else if (params.operation === "request_revision") {
        prop.review_status = "needs_revision";
        prop.reviewer_notes = params.reviewerNotes ?? "";
        prop.reviewed_by = activeActor.userId;
        prop.reviewed_at = new Date().toISOString();
      } else if (params.operation === "reject") {
        prop.review_status = "rejected";
        prop.reviewer_notes = params.reviewerNotes ?? "";
        prop.reviewed_by = activeActor.userId;
        prop.reviewed_at = new Date().toISOString();
      }
      prop.review_version = (prop.review_version ?? 1) + 1;
      const action =
        params.operation === "save_edits"
          ? "staged_entry.edited"
          : params.operation === "request_revision"
          ? "staged_entry.needs_revision"
          : "staged_entry.rejected";

      auditLogs.push({
        id: `audit-${++seq}`,
        actor_id: activeActor.userId,
        actor_email: activeActor.email,
        action,
        target_type: "staged_entry",
        target_id: prop.id,
        details: { previous_status: prevStatus, new_status: prop.review_status },
        created_at: new Date().toISOString(),
      });

      return {
        ok: true,
        proposal_id: prop.id,
        review_status: prop.review_status,
        review_version: prop.review_version,
        reviewed_by: prop.reviewed_by,
        reviewed_entry_id: prop.reviewed_entry_id ?? null,
        published_entry_id: prop.published_entry_id ?? null,
        audit_action: action,
      };
    },

    async rpcApproveAndConvertProposal(params) {
      const prop = proposals.get(params.proposalId)!;
      if (
        prop.review_status === "approved" ||
        prop.review_status === "published" ||
        prop.reviewed_entry_id
      ) {
        return {
          ok: true,
          idempotent_replay: true,
          proposal_id: prop.id,
          mode: prop.proposed_action,
          review_status: prop.review_status,
          review_version: prop.review_version ?? 1,
          reviewed_by: prop.reviewed_by,
          reviewed_entry_id: prop.reviewed_entry_id ?? null,
          published_entry_id: prop.published_entry_id ?? null,
        };
      }

      const seg = prop.source_segment_id
        ? segments.get(prop.source_segment_id) ?? null
        : null;
      const pageRanges =
        seg && seg.start_page !== null
          ? [{ start: seg.start_page, end: seg.end_page ?? seg.start_page }]
          : [];
      const pageLabel =
        seg && seg.start_page !== null
          ? seg.end_page && seg.end_page !== seg.start_page
            ? `pp. ${seg.start_page}-${seg.end_page}`
            : `p. ${seg.start_page}`
          : `Segment #${seg?.segment_order ?? "?"}`;

      let targetEntryId: string;
      if (params.mode === "create") {
        targetEntryId = `entry-created-${++seq}`;
        entries.set(targetEntryId, {
          id: targetEntryId,
          slug: params.reviewedPayload.slug,
          title: params.reviewedPayload.title,
          category: params.reviewedPayload.category,
          sanskrit_name: params.reviewedPayload.sanskrit_name,
          summary: params.reviewedPayload.summary,
          dosha_tags: params.reviewedPayload.dosha_tags,
          species_tags: params.reviewedPayload.species_tags,
          sections: params.reviewedPayload.sections,
          status: params.confirmPublishedTarget ? "published" : "in_review",
          updated_at: new Date().toISOString(),
        });
      } else {
        const existing = entries.get(params.targetEntryId!)!;
        targetEntryId = existing.id;
        existing.sections = [
          ...existing.sections,
          ...params.reviewedPayload.sections,
        ];
        if (existing.status !== "published") {
          existing.status = "in_review";
        }
      }

      const existingSource = entrySources.find(
        (es) =>
          es.entry_id === targetEntryId &&
          es.source_document_id === prop.source_document_id &&
          es.relationship_type === params.relationshipType
      );
      if (existingSource) {
        for (const r of pageRanges) {
          if (
            !existingSource.page_ranges.some(
              (x) => x.start === r.start && x.end === r.end
            )
          ) {
            existingSource.page_ranges.push(r);
          }
        }
        if (pageLabel && !existingSource.page_range_label.includes(pageLabel)) {
          existingSource.page_range_label = existingSource.page_range_label
            ? `${existingSource.page_range_label}; ${pageLabel}`
            : pageLabel;
        }
        existingSource.verified_by = activeActor.userId;
      } else {
        entrySources.push({
          id: `es-${++seq}`,
          entry_id: targetEntryId,
          source_document_id: prop.source_document_id,
          staged_entry_id: prop.id,
          page_ranges: pageRanges,
          page_range_label: pageLabel,
          relationship_type: params.relationshipType,
          verified_by: activeActor.userId,
          verified_at: new Date().toISOString(),
        });
      }

      const finalEntryStatus = entries.get(targetEntryId)!.status;
      const publishedRef = finalEntryStatus === "published" ? targetEntryId : null;

      prop.review_status = "approved";
      prop.proposed_action = params.mode;
      prop.matched_entry_id = params.mode === "merge" ? targetEntryId : null;
      prop.reviewed_entry_id = targetEntryId;
      prop.published_entry_id = publishedRef;
      prop.reviewed_payload = params.reviewedPayload;
      prop.reviewed_by = activeActor.userId;
      prop.reviewed_at = new Date().toISOString();
      prop.review_version = (prop.review_version ?? 1) + 1;

      auditLogs.push({
        id: `audit-${++seq}`,
        actor_id: activeActor.userId,
        actor_email: activeActor.email,
        action: "staged_entry.approved",
        target_type: "staged_entry",
        target_id: prop.id,
        details: {
          reviewed_entry_id: targetEntryId,
          mode: params.mode,
          entry_status: finalEntryStatus,
        },
        created_at: new Date().toISOString(),
      });

      return {
        ok: true,
        idempotent_replay: false,
        proposal_id: prop.id,
        mode: params.mode,
        review_status: "approved",
        review_version: prop.review_version,
        reviewed_by: activeActor.userId,
        reviewed_entry_id: targetEntryId,
        published_entry_id: publishedRef,
        entry_status: finalEntryStatus,
      };
    },
  };

  return {
    store,
    proposals,
    entries,
    entrySources,
    auditLogs,
    setActor(actor: ReviewActor) {
      activeActor = actor;
    },
  };
}

test("Stage 5B Authorization: user denied, admin allowed, unauthenticated denied", async () => {
  const baseSession: Omit<AuthSessionState, "role" | "user" | "isDemoPreview"> = {
    configured: true,
    profile: null,
  };

  assert.equal(
    checkReviewerSessionError({
      ...baseSession,
      user: null,
      role: "user",
      isDemoPreview: false,
    })?.status,
    401
  );
  assert.equal(
    checkReviewerSessionError({
      ...baseSession,
      user: { id: "u-v", email: "v@x.org" },
      role: "user",
      isDemoPreview: false,
    })?.status,
    403
  );
  assert.equal(
    checkReviewerSessionError({
      ...baseSession,
      user: { id: "u-a", email: "a@x.org" },
      role: "admin",
      isDemoPreview: false,
    }),
    null
  );

  assert.equal(canReviewEntry("user"), false);
  assert.equal(canReviewEntry("admin"), true);
  assert.equal(canManageUsers("user"), false);
  assert.equal(canManageUsers("admin"), true);

  const harness = makeInMemoryReviewHarness();
  const listAsUser = await listReviewProposals(harness.store, "user");
  assert.equal(listAsUser.ok, false);
  if (!listAsUser.ok) assert.equal(listAsUser.status, 403);

  const editApproveAsUser = await executeReviewDecision(
    harness.store,
    { userId: "user-1", email: "user@pashu.org", role: "user" },
    "prop-docx-wounds",
    { action: "reject", reviewerNotes: "Should be blocked" }
  );
  assert.equal(editApproveAsUser.ok, false);
  if (!editApproveAsUser.ok) assert.equal(editApproveAsUser.status, 403);

  const listAsAdmin = await listReviewProposals(harness.store, "admin");
  assert.equal(listAsAdmin.ok, true);
  if (listAsAdmin.ok) assert.equal(listAsAdmin.data.total, 3);
});

test("Stage 5B Proposal Integrity: preserves original extracted_payload, sanitizes edits, enforces notes and transitions", async () => {
  const harness = makeInMemoryReviewHarness();
  const prop = harness.proposals.get("prop-docx-wounds")!;
  const originalSnapshot = JSON.stringify(prop.extracted_payload);

  // Transition state machine guards
  assert.equal(validateReviewTransition("pending", "published").valid, false);
  assert.equal(validateReviewTransition("needs_revision", "published").valid, false);
  assert.equal(validateReviewTransition("rejected", "approved").valid, false);
  assert.equal(validateReviewTransition("published", "approved").valid, false);
  assert.equal(validateReviewTransition("pending", "needs_revision").valid, true);
  assert.equal(validateReviewTransition("approved", "published").valid, true);

  // Rejection requires non-empty reason
  const blankReject = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "doc@pashu.org", role: "admin" },
    "prop-docx-wounds",
    { action: "reject", reviewerNotes: "   " }
  );
  assert.equal(blankReject.ok, false);
  if (!blankReject.ok) assert.equal(blankReject.code, "REJECTION_REASON_REQUIRED");

  // Revision request requires non-empty note
  const blankRevision = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "doc@pashu.org", role: "admin" },
    "prop-docx-wounds",
    { action: "request_revision", reviewerNotes: "" }
  );
  assert.equal(blankRevision.ok, false);
  if (!blankRevision.ok) assert.equal(blankRevision.code, "REVISION_NOTE_REQUIRED");

  // Save doctor edits with XSS script attempt -> sanitized & separated into reviewed_payload
  const saveRes = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "doc@pashu.org", role: "admin" },
    "prop-docx-wounds",
    {
      action: "save_edits",
      draft: {
        title: "Topical Acacia Wound Dressing",
        category: "Disease",
        summary: "Doctor-curated wound dressing protocol.",
        sections: [
          {
            title: "Clinical Application",
            html: '<p>Apply decoction wash.</p><script>alert("xss")</script>',
          },
        ],
      },
    }
  );
  assert.equal(saveRes.ok, true);
  assert.equal(JSON.stringify(prop.extracted_payload), originalSnapshot);
  const savedReviewed = prop.reviewed_payload as {
    title: string;
    sections: Array<{ html: string; sources?: unknown[] }>;
    knowledge_category?: string;
  };
  assert.equal(savedReviewed.title, "Topical Acacia Wound Dressing");
  assert.equal(savedReviewed.sections[0].html.includes("<script>"), false);
  assert.equal(savedReviewed.knowledge_category, "disease");
  assert.ok((savedReviewed.sections[0].sources?.length ?? 0) >= 1);

  // Request revision & validate detail returns previous rejected fingerprint matches
  const revRes = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "doc@pashu.org", role: "admin" },
    "prop-docx-wounds",
    { action: "request_revision", reviewerNotes: "Clarify topical wash frequency." }
  );
  assert.equal(revRes.ok, true);
  assert.equal(prop.review_status, "needs_revision");

  const detailRes = await getReviewProposalDetail(
    harness.store,
    "admin",
    "prop-docx-wounds"
  );
  assert.equal(detailRes.ok, true);
  if (detailRes.ok) {
    assert.equal(detailRes.data.previousRejectedMatches.length, 1);
    assert.equal(detailRes.data.previousRejectedMatches[0].id, "prop-docx-rejected-prev");
    assert.equal(detailRes.data.pageInfo.hasFixedPages, false);
    assert.equal(detailRes.data.pageInfo.startPage, null);
    assert.equal(detailRes.data.reviewHistory.length, 2);
  }
});

test("Stage 5B Approval Create Mode & Double-Approval Idempotency + DOCX Null Page Provenance", async () => {
  const harness = makeInMemoryReviewHarness();
  const prop = harness.proposals.get("prop-docx-wounds")!;
  const originalSnapshot = JSON.stringify(prop.extracted_payload);

  const approve1 = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "dr.sharma@pashu.org", role: "admin" },
    "prop-docx-wounds",
    {
      action: "approve_create",
      reviewerNotes: "Verified against source segment #4.",
      expectedVersion: 1,
    }
  );
  assert.equal(approve1.ok, true);
  if (!approve1.ok) return;

  assert.equal(approve1.data.review_status, "approved");
  assert.equal(approve1.data.entry_status, "in_review");
  assert.equal(approve1.data.published_entry_id, null);
  assert.ok(approve1.data.reviewed_entry_id);
  assert.equal(approve1.data.reviewed_by, "admin-1");

  const createdEntry = harness.entries.get(approve1.data.reviewed_entry_id!)!;
  assert.equal(createdEntry.status, "in_review");
  assert.equal(harness.entrySources.length, 1);
  assert.deepEqual(harness.entrySources[0].page_ranges, []);
  assert.equal(harness.entrySources[0].source_document_id, "doc-docx-1");
  assert.equal(harness.entrySources[0].staged_entry_id, "prop-docx-wounds");
  assert.equal(JSON.stringify(prop.extracted_payload), originalSnapshot);

  // Double approval does NOT create a duplicate entry or duplicate source row
  const entryCountBefore = harness.entries.size;
  const sourceCountBefore = harness.entrySources.length;
  const approve2 = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "dr.sharma@pashu.org", role: "admin" },
    "prop-docx-wounds",
    { action: "approve_create" }
  );
  assert.equal(approve2.ok, true);
  if (approve2.ok) assert.equal(approve2.data.idempotent_replay, true);
  assert.equal(harness.entries.size, entryCountBefore);
  assert.equal(harness.entrySources.length, sourceCountBefore);

  // Direct publishImmediately option publishes created entry cleanly
  const publishNow = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "dr.sharma@pashu.org", role: "admin" },
    "prop-docx-skin",
    { action: "approve_create", publishImmediately: true }
  );
  assert.equal(publishNow.ok, true);
  if (publishNow.ok) {
    assert.equal(publishNow.data.entry_status, "published");
    assert.equal(
      harness.entries.get(publishNow.data.reviewed_entry_id!)?.status,
      "published"
    );
  }
});

test("Stage 5B Approval Merge Mode: preserves existing sections, enforces explicit selection, merges entry_sources, preserves PDF pages", async () => {
  const harness = makeInMemoryReviewHarness();

  // Merge without explicit targetEntryId must fail even when match_suggestions exist
  const missingTarget = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "admin@pashu.org", role: "admin" },
    "prop-pdf-atisara",
    { action: "approve_merge" }
  );
  assert.equal(missingTarget.ok, false);
  if (!missingTarget.ok) assert.equal(missingTarget.code, "TARGET_ENTRY_REQUIRED");

  // Archived target rejected
  const archivedTarget = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "admin@pashu.org", role: "admin" },
    "prop-pdf-atisara",
    { action: "approve_merge", targetEntryId: "entry-archived-old" }
  );
  assert.equal(archivedTarget.ok, false);
  if (!archivedTarget.ok) assert.equal(archivedTarget.code, "TARGET_ENTRY_ARCHIVED");

  // Merge two DOCX proposals sequentially into the SAME draft entry ('entry-draft-wound')
  // verifying append-only section preservation + safe entry_sources upsert (no uq violation)
  const existingDraft = harness.entries.get("entry-draft-wound")!;
  const initialSectionTitle = existingDraft.sections[0].title;

  const m1 = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "doc@pashu.org", role: "admin" },
    "prop-docx-wounds",
    {
      action: "approve_merge",
      targetEntryId: "entry-draft-wound",
      relationshipType: "primary_source",
    }
  );
  assert.equal(m1.ok, true);

  const m2 = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "doc@pashu.org", role: "admin" },
    "prop-docx-skin",
    {
      action: "approve_merge",
      targetEntryId: "entry-draft-wound",
      relationshipType: "primary_source",
    }
  );
  assert.equal(m2.ok, true);

  // Existing curated section preserved + 2 approved sections appended; entry remains non-public in_review
  assert.equal(existingDraft.sections.length, 3);
  assert.equal(existingDraft.sections[0].title, initialSectionTitle);
  assert.equal(existingDraft.status, "in_review");
  assert.equal(
    harness.entrySources.filter((s) => s.entry_id === "entry-draft-wound").length,
    1
  );

  // PDF merge into an existing published entry keeps it published & preserves real page numbers 14-15
  harness.setActor({ userId: "admin-1", email: "admin@pashu.org", role: "admin" });
  const pdfMerge = await executeReviewDecision(
    harness.store,
    { userId: "admin-1", email: "admin@pashu.org", role: "admin" },
    "prop-pdf-atisara",
    {
      action: "approve_merge",
      targetEntryId: "entry-pub-atisara",
      confirmPublishedTarget: true,
    }
  );
  assert.equal(pdfMerge.ok, true);
  assert.equal(
    harness.entries.get("entry-pub-atisara")?.status,
    "published"
  );
  const pdfSource = harness.entrySources.find(
    (s) => s.entry_id === "entry-pub-atisara"
  );
  assert.ok(pdfSource);
  assert.deepEqual(pdfSource.page_ranges, [{ start: 14, end: 15 }]);
  assert.equal(pdfSource.page_range_label, "pp. 14-15");

  const sanitizedPdfPayload = sanitizeReviewedDraftPayload({
    proposal: harness.proposals.get("prop-pdf-atisara")!,
    sourceDocument: {
      id: "doc-pdf-1",
      filename: "Classical Compendium.pdf",
      mime_type: "application/pdf",
      page_count: 42,
      processing_status: "extracted",
    },
    segment: {
      id: "seg-pdf-12",
      source_document_id: "doc-pdf-1",
      segment_order: 12,
      detected_heading: "Atisara Chikitsa",
      extracted_text: "Kutaja bark decoction...",
      start_page: 14,
      end_page: 15,
      detected_concept: "Atisara",
    },
  });
  assert.equal(sanitizedPdfPayload.ok, true);
  if (sanitizedPdfPayload.ok) {
    assert.deepEqual(
      sanitizedPdfPayload.payload.sections[0].sources?.[0].page_numbers,
      [14, 15]
    );
  }
});

test("Stage 5B Bulk Approve & Publish All: publishes all pending proposals cleanly and enforces admin-only access", async () => {
  const harness = makeInMemoryReviewHarness();

  const deniedUser = await executeBulkApproveProposals(
    harness.store,
    { userId: "user-1", email: "user@pashu.org", role: "user" },
    { approveAllPending: true }
  );
  assert.equal(deniedUser.ok, false);
  if (!deniedUser.ok) assert.equal(deniedUser.status, 403);

  const bulkRes = await executeBulkApproveProposals(
    harness.store,
    { userId: "admin-1", email: "admin@pashu.org", role: "admin" },
    { approveAllPending: true, publishImmediately: true }
  );
  assert.equal(bulkRes.ok, true);
  if (!bulkRes.ok) return;

  assert.equal(bulkRes.data.totalAttempted, 3);
  assert.equal(bulkRes.data.succeededCount, 3);
  assert.equal(bulkRes.data.failedCount, 0);
  assert.equal(
    bulkRes.data.results.every((r) => r.ok && r.entryStatus === "published"),
    true
  );
  assert.equal(harness.entries.get("entry-pub-atisara")?.status, "published");
});
