import type { AIExtractionJob, SourceDocument } from "../types";

export interface AIJobQueueSourceDoc {
  id: string;
  filename: string;
  checksum: string;
  processing_status: SourceDocument["processing_status"];
}

export interface AIJobQueueStorePort {
  findSourceDocumentById(documentId: string): Promise<AIJobQueueSourceDoc | null>;
  findLatestSucceededIngestionJobId(documentId: string): Promise<string | null>;
  countDocumentSegments(documentId: string): Promise<number>;
  findActiveAIJobForDocument(documentId: string): Promise<AIExtractionJob | null>;
  hasSucceededAIJobForDocument?(documentId: string): Promise<boolean>;
  countAIJobsForDocument(documentId: string): Promise<number>;
  insertQueuedAIJob(row: {
    source_document_id: string;
    source_ingestion_job_id: string;
    idempotency_key: string;
    status: "queued";
    current_stage: "init";
    progress: 0;
    triggered_by: string;
  }): Promise<{
    job: AIExtractionJob | null;
    errorCode?: string;
    errorMessage?: string;
  }>;
  writeAuditLog(params: {
    actorId: string;
    actorEmail: string;
    action: string;
    targetId: string;
    details: Record<string, unknown>;
  }): Promise<void>;
}

export type QueueAIExtractionResult =
  | {
      ok: true;
      job: AIExtractionJob;
    }
  | {
      ok: false;
      httpStatus: 400 | 404 | 409 | 500;
      code: string;
      error: string;
      existingJob?: AIExtractionJob | null;
    };

export async function queueAIExtractionJob(params: {
  documentId: string;
  actorId: string;
  actorEmail: string;
  store: AIJobQueueStorePort;
}): Promise<QueueAIExtractionResult> {
  const { documentId, actorId, actorEmail, store } = params;

  const doc = await store.findSourceDocumentById(documentId);
  if (!doc) {
    return {
      ok: false,
      httpStatus: 404,
      code: "DOCUMENT_NOT_FOUND",
      error: "Source document not found.",
    };
  }

  if (doc.processing_status !== "extracted") {
    return {
      ok: false,
      httpStatus: 409,
      code: "DOCUMENT_NOT_EXTRACTED",
      error: `Document status '${doc.processing_status}' must be 'extracted' with parsed segments before running AI knowledge extraction.`,
    };
  }

  const activeJob = await store.findActiveAIJobForDocument(doc.id);
  if (activeJob) {
    return {
      ok: false,
      httpStatus: 409,
      code: "AI_JOB_ALREADY_ACTIVE",
      error: `An AI extraction job is already ${activeJob.status} for this document.`,
      existingJob: activeJob,
    };
  }

  const sourceIngestionJobId = await store.findLatestSucceededIngestionJobId(doc.id);
  if (!sourceIngestionJobId) {
    return {
      ok: false,
      httpStatus: 400,
      code: "MISSING_SOURCE_INGESTION_JOB",
      error: "No completed Stage 4 extraction job found for this document.",
    };
  }

  const segmentCount = await store.countDocumentSegments(doc.id);
  if (segmentCount <= 0) {
    return {
      ok: false,
      httpStatus: 400,
      code: "NO_DOCUMENT_SEGMENTS",
      error: "This document has 0 persisted segments to analyze.",
    };
  }

  const priorAttempts = await store.countAIJobsForDocument(doc.id);
  const idempotencyKey =
    priorAttempts === 0
      ? `ai:${doc.id}:${doc.checksum}:${sourceIngestionJobId}:initial`
      : `ai:${doc.id}:${doc.checksum}:${sourceIngestionJobId}:attempt-${priorAttempts + 1}`;

  const inserted = await store.insertQueuedAIJob({
    source_document_id: doc.id,
    source_ingestion_job_id: sourceIngestionJobId,
    idempotency_key: idempotencyKey,
    status: "queued",
    current_stage: "init",
    progress: 0,
    triggered_by: actorId,
  });

  if (inserted.errorCode === "23505" || (!inserted.job && !inserted.errorMessage)) {
    const winner = await store.findActiveAIJobForDocument(doc.id);
    return {
      ok: false,
      httpStatus: 409,
      code: "AI_JOB_ALREADY_ACTIVE",
      error: "An active AI extraction job already exists for this document.",
      existingJob: winner,
    };
  }

  if (inserted.errorMessage || !inserted.job) {
    return {
      ok: false,
      httpStatus: 500,
      code: "AI_JOB_INSERT_FAILED",
      error: inserted.errorMessage ?? "Failed to queue AI extraction job.",
    };
  }

  await store.writeAuditLog({
    actorId,
    actorEmail,
    action: "ai_extraction_job.queued",
    targetId: inserted.job.id,
    details: {
      source_document_id: doc.id,
      source_ingestion_job_id: sourceIngestionJobId,
      filename: doc.filename,
      segment_count: segmentCount,
      attempt_number: priorAttempts + 1,
    },
  });

  return { ok: true, job: inserted.job };
}

export interface BatchQueueAIExtractionResult {
  queuedCount: number;
  skippedCount: number;
  failedCount: number;
  queuedIds: string[];
  skippedIds: string[];
  errors: Array<{ documentId: string; code: string; error: string }>;
}

const SKIPPABLE_AI_BATCH_CODES = new Set([
  "DOCUMENT_NOT_EXTRACTED",
  "AI_JOB_ALREADY_ACTIVE",
  "MISSING_SOURCE_INGESTION_JOB",
  "NO_DOCUMENT_SEGMENTS",
]);

/**
 * Queues Stage 5A AI extraction jobs sequentially across eligible documents,
 * skipping active or already-succeeded documents to protect free-tier LLM quota.
 */
export async function queueBatchAIExtractionJobs(params: {
  documentIds: string[];
  actorId: string;
  actorEmail: string;
  store: AIJobQueueStorePort;
  skipAlreadySucceeded?: boolean;
}): Promise<BatchQueueAIExtractionResult> {
  const uniqueIds = Array.from(
    new Set(params.documentIds.map((id) => id.trim()).filter(Boolean))
  );
  const skipSucceeded = params.skipAlreadySucceeded ?? true;

  const queuedIds: string[] = [];
  const skippedIds: string[] = [];
  const errors: Array<{ documentId: string; code: string; error: string }> =
    [];

  for (const documentId of uniqueIds) {
    if (skipSucceeded && params.store.hasSucceededAIJobForDocument) {
      const alreadyDone =
        await params.store.hasSucceededAIJobForDocument(documentId);
      if (alreadyDone) {
        skippedIds.push(documentId);
        continue;
      }
    }

    const res = await queueAIExtractionJob({
      documentId,
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      store: params.store,
    });

    if (res.ok) {
      queuedIds.push(documentId);
    } else if (SKIPPABLE_AI_BATCH_CODES.has(res.code)) {
      skippedIds.push(documentId);
    } else {
      errors.push({ documentId, code: res.code, error: res.error });
    }
  }

  return {
    queuedCount: queuedIds.length,
    skippedCount: skippedIds.length,
    failedCount: errors.length,
    queuedIds,
    skippedIds,
    errors,
  };
}
