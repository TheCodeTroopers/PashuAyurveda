import test from "node:test";
import assert from "node:assert/strict";
import {
  queueAIExtractionJob,
  queueBatchAIExtractionJobs,
  type AIJobQueueSourceDoc,
  type AIJobQueueStorePort,
} from "../src/lib/ingestion/ai-job-service";
import { canManageUsers, type AIExtractionJob } from "../src/lib/types";

function makeFakeAIQueueStore(opts: {
  docs: AIJobQueueSourceDoc[];
  succeededIngestionJobByDoc?: Record<string, string>;
  segmentCountByDoc?: Record<string, number>;
  succeededAIJobDocs?: string[];
}) {
  const docs = new Map(opts.docs.map((d) => [d.id, d]));
  const jobs: AIExtractionJob[] = [];
  const audits: Array<{ action: string; targetId: string }> = [];

  const store: AIJobQueueStorePort = {
    async findSourceDocumentById(documentId) {
      return docs.get(documentId) ?? null;
    },
    async findLatestSucceededIngestionJobId(documentId) {
      return opts.succeededIngestionJobByDoc?.[documentId] ?? null;
    },
    async countDocumentSegments(documentId) {
      return opts.segmentCountByDoc?.[documentId] ?? 0;
    },
    async findActiveAIJobForDocument(documentId) {
      return (
        jobs.find(
          (j) =>
            j.source_document_id === documentId &&
            (j.status === "queued" || j.status === "running")
        ) ?? null
      );
    },
    async hasSucceededAIJobForDocument(documentId) {
      return (
        Boolean(opts.succeededAIJobDocs?.includes(documentId)) ||
        jobs.some(
          (j) => j.source_document_id === documentId && j.status === "succeeded"
        )
      );
    },
    async countAIJobsForDocument(documentId) {
      return jobs.filter((j) => j.source_document_id === documentId).length;
    },
    async insertQueuedAIJob(row) {
      const created: AIExtractionJob = {
        id: `ai-job-${jobs.length + 1}`,
        source_document_id: row.source_document_id,
        source_ingestion_job_id: row.source_ingestion_job_id,
        idempotency_key: row.idempotency_key,
        status: row.status,
        current_stage: row.current_stage,
        progress: row.progress,
        total_batches: 0,
        completed_batches: 0,
        retry_count: 0,
        max_retries: 3,
        worker_id: null,
        lease_expires_at: null,
        last_heartbeat_at: null,
        failure_stage: null,
        error_details: {},
        provider_name: "",
        model_name: "",
        prompt_version: "",
        proposals_created: 0,
        extraction_metadata: {},
        triggered_by: row.triggered_by,
        started_at: null,
        completed_at: null,
        created_at: new Date().toISOString(),
      };
      jobs.push(created);
      return { job: created };
    },
    async writeAuditLog(params) {
      audits.push({ action: params.action, targetId: params.targetId });
    },
  };

  return { store, jobs, audits };
}

test("Stage 5A: queues AI extraction only for extracted docs with segments and blocks duplicate active jobs", async () => {
  const { store, jobs, audits } = makeFakeAIQueueStore({
    docs: [
      {
        id: "doc-ready",
        filename: "1. Introduction to Ayurveda.docx",
        checksum: "sha-1",
        processing_status: "extracted",
      },
      {
        id: "doc-pending",
        filename: "raw.pdf",
        checksum: "sha-2",
        processing_status: "pending",
      },
    ],
    succeededIngestionJobByDoc: { "doc-ready": "ing-job-1" },
    segmentCountByDoc: { "doc-ready": 32 },
  });

  // Pending (not yet parsed by Stage 4) cannot queue AI extraction
  const notReady = await queueAIExtractionJob({
    documentId: "doc-pending",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });
  assert.equal(notReady.ok, false);
  if (!notReady.ok) {
    assert.equal(notReady.httpStatus, 409);
    assert.equal(notReady.code, "DOCUMENT_NOT_EXTRACTED");
  }

  // Valid extracted document queues AI job cleanly
  const first = await queueAIExtractionJob({
    documentId: "doc-ready",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });
  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.job.status, "queued");
    assert.equal(first.job.source_ingestion_job_id, "ing-job-1");
    assert.equal(
      first.job.idempotency_key,
      "ai:doc-ready:sha-1:ing-job-1:initial"
    );
  }
  assert.equal(audits[0]?.action, "ai_extraction_job.queued");

  // Duplicate active AI run is rejected with 409 Conflict
  const dup = await queueAIExtractionJob({
    documentId: "doc-ready",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });
  assert.equal(dup.ok, false);
  if (!dup.ok) {
    assert.equal(dup.httpStatus, 409);
    assert.equal(dup.code, "AI_JOB_ALREADY_ACTIVE");
  }
  assert.equal(jobs.length, 1);
});

test("Stage 5A: enforces admin-only initiating permission", () => {
  assert.equal(canManageUsers("admin"), true);
  assert.equal(canManageUsers("user"), false);
});

test("Stage 5A: queueBatchAIExtractionJobs queues extracted docs and skips already-succeeded or pending docs", async () => {
  const { store, jobs } = makeFakeAIQueueStore({
    docs: [
      {
        id: "doc-ext-1",
        filename: "Herbs1.docx",
        checksum: "c1",
        processing_status: "extracted",
      },
      {
        id: "doc-done-2",
        filename: "AlreadyDone.docx",
        checksum: "c2",
        processing_status: "extracted",
      },
      {
        id: "doc-pending-3",
        filename: "Pending.docx",
        checksum: "c3",
        processing_status: "pending",
      },
    ],
    succeededIngestionJobByDoc: {
      "doc-ext-1": "ing-1",
      "doc-done-2": "ing-2",
    },
    segmentCountByDoc: {
      "doc-ext-1": 14,
      "doc-done-2": 9,
    },
    succeededAIJobDocs: ["doc-done-2"],
  });

  const batchRes = await queueBatchAIExtractionJobs({
    documentIds: [
      "doc-ext-1",
      "doc-done-2",
      "doc-pending-3",
      "doc-missing-4",
      "doc-ext-1",
    ],
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });

  assert.equal(batchRes.queuedCount, 1);
  assert.deepEqual(batchRes.queuedIds, ["doc-ext-1"]);
  assert.equal(batchRes.skippedCount, 2);
  assert.deepEqual(batchRes.skippedIds, ["doc-done-2", "doc-pending-3"]);
  assert.equal(batchRes.failedCount, 1);
  assert.equal(batchRes.errors[0]?.code, "DOCUMENT_NOT_FOUND");
  assert.equal(jobs.length, 1);
});
