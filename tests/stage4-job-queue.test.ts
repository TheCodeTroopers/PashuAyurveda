import test from "node:test";
import assert from "node:assert/strict";
import {
  queueBatchExtractionJobs,
  queueExtractionJob,
  type JobQueueSourceRecord,
  type JobQueueStorePort,
} from "../src/lib/ingestion/job-service";
import { canManageUsers, type IngestionJob } from "../src/lib/types";

function makeFakeJobQueueStore(initialDocs: JobQueueSourceRecord[]) {
  const docs = new Map<string, JobQueueSourceRecord>(
    initialDocs.map((d) => [d.id, { ...d }])
  );
  const jobs: IngestionJob[] = [];
  const audits: Array<{ action: string; targetId: string }> = [];

  const store: JobQueueStorePort = {
    async findSourceDocumentById(documentId) {
      return docs.get(documentId) ?? null;
    },
    async findActiveJobForDocument(documentId) {
      return (
        jobs.find(
          (j) =>
            j.source_document_id === documentId &&
            (j.status === "queued" || j.status === "running")
        ) ?? null
      );
    },
    async countJobsForDocument(documentId) {
      return jobs.filter((j) => j.source_document_id === documentId).length;
    },
    async insertQueuedJob(row) {
      const existingActive = jobs.find(
        (j) =>
          j.source_document_id === row.source_document_id &&
          (j.status === "queued" || j.status === "running")
      );
      if (existingActive) {
        return {
          job: null,
          errorCode: "23505",
          errorMessage: "duplicate active job",
        };
      }
      const created: IngestionJob = {
        id: `job-${jobs.length + 1}`,
        source_document_id: row.source_document_id,
        idempotency_key: row.idempotency_key,
        status: row.status,
        current_stage: row.current_stage,
        progress: row.progress,
        retry_count: 0,
        error_details: {},
        triggered_by: row.triggered_by,
        started_at: null,
        completed_at: null,
        created_at: new Date().toISOString(),
      };
      jobs.push(created);
      return { job: created };
    },
    async markSourceDocumentQueued(documentId) {
      const doc = docs.get(documentId);
      if (doc) doc.processing_status = "queued";
    },
    async writeAuditLog(params) {
      audits.push({ action: params.action, targetId: params.targetId });
    },
  };

  return { store, docs, jobs, audits };
}

test("Stage 4: queues eligible pending document and prevents duplicate active jobs", async () => {
  const { store, docs, jobs, audits } = makeFakeJobQueueStore([
    {
      id: "doc-1",
      filename: "Ayurveda.pdf",
      mime_type: "application/pdf",
      checksum: "abc123",
      storage_path: "drive/f1/Ayurveda.pdf",
      processing_status: "pending",
    },
  ]);

  const first = await queueExtractionJob({
    documentId: "doc-1",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });

  assert.equal(first.ok, true);
  if (first.ok) {
    assert.equal(first.job.status, "queued");
    assert.equal(first.job.current_stage, "init");
    assert.equal(first.job.triggered_by, "admin-1");
    assert.equal(first.job.idempotency_key, "doc-1:abc123:initial");
  }
  assert.equal(docs.get("doc-1")?.processing_status, "queued");
  assert.equal(audits.length, 1);
  assert.equal(audits[0]?.action, "ingestion_job.queued");

  // Second attempt while queued returns 409 Conflict
  const duplicate = await queueExtractionJob({
    documentId: "doc-1",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.equal(duplicate.httpStatus, 409);
    assert.equal(duplicate.code, "JOB_ALREADY_ACTIVE");
  }
  assert.equal(jobs.length, 1);
});

test("Stage 4: retry of failed document creates a new attempt with fresh idempotency key", async () => {
  const { store, jobs } = makeFakeJobQueueStore([
    {
      id: "doc-2",
      filename: "Notes.docx",
      mime_type:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum: "def456",
      storage_path: "drive/f2/Notes.docx",
      processing_status: "failed",
    },
  ]);

  // Pre-seed a historical failed job
  jobs.push({
    id: "job-prev",
    source_document_id: "doc-2",
    idempotency_key: "doc-2:def456:initial",
    status: "failed",
    current_stage: "extracting",
    progress: 50,
    retry_count: 2,
    error_details: { code: "TRANSIENT_DOWNLOAD_ERROR" },
    triggered_by: "admin-1",
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  });

  const retryRes = await queueExtractionJob({
    documentId: "doc-2",
    actorId: "admin-2",
    actorEmail: "admin2@pashu.org",
    store,
  });

  assert.equal(retryRes.ok, true);
  if (retryRes.ok) {
    assert.equal(retryRes.job.idempotency_key, "doc-2:def456:attempt-2");
    assert.equal(retryRes.job.status, "queued");
  }
});

test("Stage 4: rejects missing, archived, and unsupported documents + enforces admin-only RBAC", async () => {
  const { store } = makeFakeJobQueueStore([
    {
      id: "doc-archived",
      filename: "old.pdf",
      mime_type: "application/pdf",
      checksum: "111",
      storage_path: "drive/old.pdf",
      processing_status: "archived",
    },
    {
      id: "doc-bad-mime",
      filename: "sheet.xlsx",
      mime_type: "application/vnd.ms-excel",
      checksum: "222",
      storage_path: "drive/sheet.xlsx",
      processing_status: "pending",
    },
    {
      id: "doc-purged",
      filename: "purged.pdf",
      mime_type: "application/pdf",
      checksum: "333",
      storage_path: "",
      processing_status: "extracted",
    },
  ]);

  const missing = await queueExtractionJob({
    documentId: "non-existent",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.httpStatus, 404);

  const archived = await queueExtractionJob({
    documentId: "doc-archived",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });
  assert.equal(archived.ok, false);
  if (!archived.ok) assert.equal(archived.httpStatus, 409);

  const badMime = await queueExtractionJob({
    documentId: "doc-bad-mime",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });
  assert.equal(badMime.ok, false);
  if (!badMime.ok) assert.equal(badMime.httpStatus, 400);

  const purgedDoc = await queueExtractionJob({
    documentId: "doc-purged",
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });
  assert.equal(purgedDoc.ok, false);
  if (!purgedDoc.ok) assert.equal(purgedDoc.code, "SOURCE_FILE_PURGED");

  assert.equal(canManageUsers("admin"), true);
  assert.equal(canManageUsers("user"), false);
});

test("Stage 4: queueBatchExtractionJobs queues pending and failed docs and skips active/purged docs", async () => {
  const { store, docs, jobs, audits } = makeFakeJobQueueStore([
    {
      id: "doc-pending-1",
      filename: "Intro.docx",
      mime_type:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum: "hash-1",
      storage_path: "drive/p1/Intro.docx",
      processing_status: "pending",
    },
    {
      id: "doc-failed-2",
      filename: "Herbs.pdf",
      mime_type: "application/pdf",
      checksum: "hash-2",
      storage_path: "drive/p2/Herbs.pdf",
      processing_status: "failed",
    },
    {
      id: "doc-purged-3",
      filename: "Purged.docx",
      mime_type:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      checksum: "hash-3",
      storage_path: "",
      processing_status: "extracted",
    },
    {
      id: "doc-archived-4",
      filename: "Old.pdf",
      mime_type: "application/pdf",
      checksum: "hash-4",
      storage_path: "drive/p4/Old.pdf",
      processing_status: "archived",
    },
  ]);

  const res = await queueBatchExtractionJobs({
    documentIds: [
      "doc-pending-1",
      "doc-failed-2",
      "doc-purged-3",
      "doc-archived-4",
      "doc-missing-5",
      "doc-pending-1", // duplicate id deduplicated
    ],
    actorId: "admin-1",
    actorEmail: "admin@pashu.org",
    store,
  });

  assert.equal(res.queuedCount, 2);
  assert.deepEqual(res.queuedIds, ["doc-pending-1", "doc-failed-2"]);
  assert.equal(res.skippedCount, 2);
  assert.deepEqual(res.skippedIds, ["doc-purged-3", "doc-archived-4"]);
  assert.equal(res.failedCount, 1);
  assert.equal(res.errors[0]?.code, "DOCUMENT_NOT_FOUND");
  assert.equal(docs.get("doc-pending-1")?.processing_status, "queued");
  assert.equal(docs.get("doc-failed-2")?.processing_status, "queued");
  assert.equal(jobs.length, 2);
  assert.equal(audits.length, 2);
});
