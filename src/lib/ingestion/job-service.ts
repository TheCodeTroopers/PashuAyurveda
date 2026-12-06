import type {
  IngestionJob,
  SourceDocument,
  SourceMimeType,
} from "../types";

const SUPPORTED_MIME_TYPES = new Set<SourceMimeType>([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const ELIGIBLE_STATUSES = new Set(["pending", "failed", "extracted"]);

export interface JobQueueSourceRecord {
  id: string;
  filename: string;
  mime_type: string;
  checksum: string;
  storage_path: string;
  processing_status: SourceDocument["processing_status"];
}

export interface JobQueueStorePort {
  findSourceDocumentById(documentId: string): Promise<JobQueueSourceRecord | null>;
  findActiveJobForDocument(documentId: string): Promise<IngestionJob | null>;
  countJobsForDocument(documentId: string): Promise<number>;
  insertQueuedJob(row: {
    source_document_id: string;
    idempotency_key: string;
    status: "queued";
    current_stage: "init";
    progress: 0;
    triggered_by: string;
  }): Promise<{
    job: IngestionJob | null;
    errorCode?: string;
    errorMessage?: string;
  }>;
  markSourceDocumentQueued(documentId: string): Promise<void>;
  writeAuditLog(params: {
    actorId: string;
    actorEmail: string;
    action: string;
    targetId: string;
    details: Record<string, unknown>;
  }): Promise<void>;
}

export type QueueExtractionResult =
  | {
      ok: true;
      job: IngestionJob;
    }
  | {
      ok: false;
      httpStatus: 400 | 404 | 409 | 500;
      code: string;
      error: string;
      existingJob?: IngestionJob | null;
    };

export async function queueExtractionJob(params: {
  documentId: string;
  actorId: string;
  actorEmail: string;
  store: JobQueueStorePort;
}): Promise<QueueExtractionResult> {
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

  if (doc.processing_status === "archived") {
    return {
      ok: false,
      httpStatus: 409,
      code: "DOCUMENT_ARCHIVED",
      error: "Archived documents cannot be queued for extraction.",
    };
  }

  if (!doc.storage_path) {
    return {
      ok: false,
      httpStatus: 409,
      code: "SOURCE_FILE_PURGED",
      error:
        "The raw file binary was discarded from Storage after extraction. Re-import from Google Drive if you want to re-extract.",
    };
  }

  if (!SUPPORTED_MIME_TYPES.has(doc.mime_type as SourceMimeType)) {
    return {
      ok: false,
      httpStatus: 400,
      code: "DOCUMENT_NOT_ELIGIBLE",
      error: "Only imported PDF or DOCX documents with valid storage paths can be processed.",
    };
  }

  const activeJob = await store.findActiveJobForDocument(doc.id);
  if (activeJob) {
    return {
      ok: false,
      httpStatus: 409,
      code: "JOB_ALREADY_ACTIVE",
      error: `An extraction job is already ${activeJob.status} for this document.`,
      existingJob: activeJob,
    };
  }

  if (!ELIGIBLE_STATUSES.has(doc.processing_status)) {
    return {
      ok: false,
      httpStatus: 409,
      code: "DOCUMENT_NOT_ELIGIBLE_STATUS",
      error: `Document status '${doc.processing_status}' is not eligible for extraction.`,
    };
  }

  const previousAttempts = await store.countJobsForDocument(doc.id);
  const idempotencyKey =
    previousAttempts === 0
      ? `${doc.id}:${doc.checksum}:initial`
      : `${doc.id}:${doc.checksum}:attempt-${previousAttempts + 1}`;

  const inserted = await store.insertQueuedJob({
    source_document_id: doc.id,
    idempotency_key: idempotencyKey,
    status: "queued",
    current_stage: "init",
    progress: 0,
    triggered_by: actorId,
  });

  if (inserted.errorCode === "23505" || (!inserted.job && !inserted.errorMessage)) {
    const winner = await store.findActiveJobForDocument(doc.id);
    return {
      ok: false,
      httpStatus: 409,
      code: "JOB_ALREADY_ACTIVE",
      error: "An active extraction job already exists for this document.",
      existingJob: winner,
    };
  }

  if (inserted.errorMessage || !inserted.job) {
    return {
      ok: false,
      httpStatus: 500,
      code: "JOB_INSERT_FAILED",
      error: inserted.errorMessage ?? "Failed to create extraction job.",
    };
  }

  await store.markSourceDocumentQueued(doc.id);
  await store.writeAuditLog({
    actorId,
    actorEmail,
    action: "ingestion_job.queued",
    targetId: inserted.job.id,
    details: {
      source_document_id: doc.id,
      filename: doc.filename,
      previous_status: doc.processing_status,
      attempt_number: previousAttempts + 1,
    },
  });

  return {
    ok: true,
    job: inserted.job,
  };
}

export interface BatchQueueExtractionResult {
  queuedCount: number;
  skippedCount: number;
  failedCount: number;
  queuedIds: string[];
  skippedIds: string[];
  errors: Array<{ documentId: string; code: string; error: string }>;
}

const SKIPPABLE_BATCH_CODES = new Set([
  "JOB_ALREADY_ACTIVE",
  "SOURCE_FILE_PURGED",
  "DOCUMENT_ARCHIVED",
  "DOCUMENT_NOT_ELIGIBLE_STATUS",
]);

/**
 * Queues extraction jobs for a batch of source document IDs, skipping ineligible or active ones.
 */
export async function queueBatchExtractionJobs(params: {
  documentIds: string[];
  actorId: string;
  actorEmail: string;
  store: JobQueueStorePort;
}): Promise<BatchQueueExtractionResult> {
  const uniqueIds = Array.from(
    new Set(params.documentIds.map((id) => id.trim()).filter(Boolean))
  );
  const queuedIds: string[] = [];
  const skippedIds: string[] = [];
  const errors: Array<{ documentId: string; code: string; error: string }> =
    [];

  for (const documentId of uniqueIds) {
    const res = await queueExtractionJob({
      documentId,
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      store: params.store,
    });

    if (res.ok) {
      queuedIds.push(documentId);
    } else if (SKIPPABLE_BATCH_CODES.has(res.code)) {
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
