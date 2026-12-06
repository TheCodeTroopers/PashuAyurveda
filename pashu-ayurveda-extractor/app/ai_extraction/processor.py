import logging
import time

from app.ai_extraction.batcher import build_segment_batches
from app.ai_extraction.provider import (
    AIExtractionError,
    LLMProvider,
    build_llm_provider,
)
from app.ai_extraction.repository import AIExtractorRepositoryPort
from app.ai_extraction.schemas import (
    AIExtractionRequest,
    AIJobProcessOutcome,
    ClaimedAIJob,
    ValidatedStagedProposal,
)
from app.ai_extraction.validator import validate_and_transform_batch_output
from app.config import Settings

logger = logging.getLogger("pashu_extractor.ai_processor")


def process_claimed_ai_job(
    job: ClaimedAIJob,
    *,
    repo: AIExtractorRepositoryPort,
    settings: Settings,
    provider: LLMProvider | None = None,
) -> AIJobProcessOutcome:
    """Run Stage 5A AI extraction over persisted document_segments cleanly."""
    started = time.monotonic()
    worker_id = settings.AI_WORKER_ID
    lease_secs = settings.WORKER_LEASE_SECONDS
    current_stage = "loading_segments"
    provider_name = ""
    model_name = ""

    try:
        active_provider = provider or build_llm_provider(settings)
        provider_name = active_provider.provider_name
        model_name = active_provider.model_name

        repo.heartbeat(job.job_id, worker_id, "loading_segments", 10, lease_secs)
        segments = repo.list_segments_for_document(
            job.source_document_id, job.source_ingestion_job_id
        )
        if not segments:
            raise AIExtractionError(
                "No extracted document_segments found for this document.",
                code="NO_SOURCE_SEGMENTS",
                stage="loading_segments",
                retryable=False,
            )

        current_stage = "matching"
        repo.heartbeat(job.job_id, worker_id, "matching", 20, lease_secs)
        existing_records = repo.list_existing_knowledge()
        existing_hints = [rec.title for rec in existing_records if rec.title]

        batches = build_segment_batches(
            segments,
            max_segments=settings.AI_BATCH_MAX_SEGMENTS,
            max_chars=settings.AI_BATCH_MAX_CHARS,
            overlap_segments=settings.AI_BATCH_OVERLAP_SEGMENTS,
        )

        all_proposals_by_fp: dict[str, ValidatedStagedProposal] = {}
        aggregate_stats = {
            "total_segments_loaded": len(segments),
            "meaningful_batches": len(batches),
            "raw_proposals_returned": 0,
            "accepted_proposals": 0,
            "rejected_missing_segment": 0,
            "rejected_ungrounded_quote": 0,
            "rejected_injection_artifact": 0,
            "deduplicated_within_run": 0,
            "usage_batches": [],
        }

        total_batches = len(batches)
        if total_batches == 0:
            # All segments were empty/irrelevant: succeed cleanly with 0 staged proposals
            current_stage = "saving"
            repo.heartbeat(
                job.job_id,
                worker_id,
                "saving",
                90,
                lease_secs,
                completed_batches=0,
                total_batches=0,
            )
            inserted = repo.complete_ai_job_with_proposals(
                job_id=job.job_id,
                worker_id=worker_id,
                proposals=[],
                provider_name=provider_name,
                model_name=model_name,
                prompt_version=settings.AI_PROMPT_VERSION,
                extraction_metadata={
                    **aggregate_stats,
                    "empty_or_irrelevant_document": True,
                    "duration_ms": int((time.monotonic() - started) * 1000),
                },
            )
            return AIJobProcessOutcome(
                job_id=job.job_id,
                source_document_id=job.source_document_id,
                status="succeeded",
                proposals_created=inserted,
                batches_processed=0,
                provider_name=provider_name,
                model_name=model_name,
                duration_ms=int((time.monotonic() - started) * 1000),
            )

        for batch_idx, batch_items in enumerate(batches):
            current_stage = "extracting"
            progress = 25 + int(((batch_idx) / max(1, total_batches)) * 55)
            repo.heartbeat(
                job.job_id,
                worker_id,
                "extracting",
                progress,
                lease_secs,
                completed_batches=batch_idx,
                total_batches=total_batches,
            )

            req = AIExtractionRequest(
                job_id=job.job_id,
                source_document_id=job.source_document_id,
                filename=job.filename,
                batch_index=batch_idx,
                total_batches=total_batches,
                prompt_version=settings.AI_PROMPT_VERSION,
                max_proposals=settings.AI_MAX_PROPOSALS_PER_BATCH,
                segments=batch_items,
                existing_term_hints=existing_hints,
            )

            raw_text, usage = active_provider.extract_batch_raw(req)
            repo.heartbeat(
                job.job_id,
                worker_id,
                "validating",
                min(90, progress + 5),
                lease_secs,
                completed_batches=batch_idx,
                total_batches=total_batches,
            )
            if usage:
                aggregate_stats["usage_batches"].append(usage)

            current_stage = "validating"
            batch_proposals, batch_stats = validate_and_transform_batch_output(
                raw_text=raw_text,
                request=req,
                existing_records=existing_records,
                provider_name=provider_name,
                model_name=model_name,
                fuzzy_threshold=settings.AI_MATCH_FUZZY_THRESHOLD,
                suggest_merge_threshold=settings.AI_MATCH_SUGGEST_MERGE_THRESHOLD,
            )

            aggregate_stats["raw_proposals_returned"] += batch_stats["raw_count"]
            aggregate_stats["rejected_missing_segment"] += batch_stats["rejected_missing_segment"]
            aggregate_stats["rejected_ungrounded_quote"] += batch_stats["rejected_ungrounded_quote"]
            aggregate_stats["rejected_injection_artifact"] += batch_stats["rejected_injection_artifact"]

            for prop in batch_proposals:
                if prop.proposal_fingerprint in all_proposals_by_fp:
                    aggregate_stats["deduplicated_within_run"] += 1
                    continue
                all_proposals_by_fp[prop.proposal_fingerprint] = prop
                aggregate_stats["accepted_proposals"] += 1

        final_proposals = list(all_proposals_by_fp.values())
        current_stage = "saving"
        repo.heartbeat(
            job.job_id,
            worker_id,
            "saving",
            92,
            lease_secs,
            completed_batches=total_batches,
            total_batches=total_batches,
        )

        duration_ms = int((time.monotonic() - started) * 1000)
        inserted_count = repo.complete_ai_job_with_proposals(
            job_id=job.job_id,
            worker_id=worker_id,
            proposals=final_proposals,
            provider_name=provider_name,
            model_name=model_name,
            prompt_version=settings.AI_PROMPT_VERSION,
            extraction_metadata={
                **aggregate_stats,
                "duration_ms": duration_ms,
                "worker_id": worker_id,
            },
        )

        logger.info(
            "Completed AI extraction job job_id=%s doc=%s proposals=%d",
            job.job_id,
            job.source_document_id,
            inserted_count,
        )

        return AIJobProcessOutcome(
            job_id=job.job_id,
            source_document_id=job.source_document_id,
            status="succeeded",
            proposals_created=inserted_count,
            batches_processed=total_batches,
            provider_name=provider_name,
            model_name=model_name,
            duration_ms=duration_ms,
        )

    except AIExtractionError as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        final_status = repo.fail_ai_job(
            job_id=job.job_id,
            worker_id=worker_id,
            failure_stage=exc.stage or current_stage,
            error_details={
                "code": exc.code,
                "message": str(exc),
                "stage": exc.stage or current_stage,
                "retryable": exc.retryable,
            },
            retryable=exc.retryable,
        )
        return AIJobProcessOutcome(
            job_id=job.job_id,
            source_document_id=job.source_document_id,
            status=final_status,
            provider_name=provider_name,
            model_name=model_name,
            duration_ms=duration_ms,
            error=str(exc),
        )

    except Exception as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        final_status = repo.fail_ai_job(
            job_id=job.job_id,
            worker_id=worker_id,
            failure_stage=current_stage,
            error_details={
                "code": "UNEXPECTED_AI_WORKER_ERROR",
                "message": str(exc)[:500],
                "stage": current_stage,
                "retryable": True,
            },
            retryable=True,
        )
        logger.exception("Unexpected AI extraction error for job %s", job.job_id)
        return AIJobProcessOutcome(
            job_id=job.job_id,
            source_document_id=job.source_document_id,
            status=final_status,
            provider_name=provider_name,
            model_name=model_name,
            duration_ms=duration_ms,
            error=str(exc),
        )
