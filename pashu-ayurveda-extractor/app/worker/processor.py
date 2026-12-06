import gc
import hashlib
import logging
from pathlib import Path
import tempfile
import time
from app.config import Settings
from app.extractors.base import (
    DOCX_MIME_TYPE,
    PDF_MIME_TYPE,
    DocumentValidationError,
    ExtractionError,
    validate_file_signature,
)
from app.extractors.docx_extractor import DocxExtractor
from app.extractors.image_extractor import extract_and_compress_images
from app.extractors.pdf_extractor import PdfExtractor
from app.schemas.job import ClaimedJob, JobProcessOutcome
from app.segmentation.segment_builder import build_segments_from_document
from app.storage.repository import ExtractorRepositoryPort

logger = logging.getLogger("pashu_extractor.processor")


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def process_claimed_job(
    job: ClaimedJob,
    *,
    repo: ExtractorRepositoryPort,
    settings: Settings,
    pdf_extractor: PdfExtractor | None = None,
    docx_extractor: DocxExtractor | None = None,
) -> JobProcessOutcome:
    """Download, validate, extract, segment, and atomically persist a claimed job."""
    started_monotonic = time.monotonic()
    worker_id = settings.WORKER_ID
    lease_secs = settings.WORKER_LEASE_SECONDS
    current_stage = "downloading"

    pdf_parser = pdf_extractor or PdfExtractor(
        ocr_enabled=settings.OCR_ENABLED,
        ocr_languages=settings.OCR_LANGUAGES,
        ocr_min_chars=settings.OCR_MIN_CHARS_PER_PAGE,
        ocr_min_printable_ratio=settings.OCR_MIN_PRINTABLE_RATIO,
        ocr_dpi=settings.OCR_DPI,
    )
    docx_parser = docx_extractor or DocxExtractor()

    try:
        with tempfile.TemporaryDirectory(
            prefix="pashu_extract_", ignore_cleanup_errors=True
        ) as tmp_dir:
            ext = ".pdf" if job.mime_type == PDF_MIME_TYPE else ".docx"
            local_path = Path(tmp_dir) / f"{job.source_document_id}{ext}"

            repo.heartbeat(job.job_id, worker_id, "downloading", 15, lease_secs)
            downloaded_size = repo.download_source_to_path(
                job.storage_path, local_path, settings.max_document_size_bytes
            )

            current_stage = "validating"
            repo.heartbeat(job.job_id, worker_id, "validating", 30, lease_secs)
            validate_file_signature(local_path, job.mime_type)

            if job.checksum:
                actual_checksum = _sha256_file(local_path)
                if actual_checksum != job.checksum:
                    raise DocumentValidationError(
                        "Downloaded document checksum does not match source_documents record.",
                        code="CHECKSUM_MISMATCH",
                        stage="validating",
                    )

            current_stage = "extracting"
            repo.heartbeat(job.job_id, worker_id, "extracting", 50, lease_secs)
            if job.mime_type == PDF_MIME_TYPE:
                extracted = pdf_parser.extract(local_path, filename=job.filename)
            elif job.mime_type == DOCX_MIME_TYPE:
                extracted = docx_parser.extract(local_path, filename=job.filename)
            else:
                raise DocumentValidationError(
                    f"Unsupported MIME type: {job.mime_type}",
                    code="UNSUPPORTED_MIME_TYPE",
                    stage="validating",
                )

            if extracted.ocr_used:
                current_stage = "ocr"
                repo.heartbeat(job.job_id, worker_id, "ocr", 70, lease_secs)

            current_stage = "segmenting"
            repo.heartbeat(job.job_id, worker_id, "segmenting", 82, lease_secs)
            segments = build_segments_from_document(extracted)
            if not segments:
                raise DocumentValidationError(
                    "Document produced zero extractable text or table segments.",
                    code="NO_EXTRACTABLE_CONTENT",
                    stage="segmenting",
                )

            extracted_images_meta: list[dict[str, object]] = []
            try:
                extracted_imgs = extract_and_compress_images(local_path, job.mime_type)
                upload_fn = getattr(repo, "upload_extracted_image", None)
                if extracted_imgs and callable(upload_fn):
                    for img in extracted_imgs:
                        public_url = upload_fn(
                            source_document_id=job.source_document_id,
                            filename=img.filename,
                            content_bytes=img.content_bytes,
                            mime_type=img.mime_type,
                        )
                        extracted_images_meta.append(
                            {
                                "url": public_url,
                                "filename": img.filename,
                                "mime_type": img.mime_type,
                                "width": img.width,
                                "height": img.height,
                                "page_number": img.page_number,
                                "original_size": img.original_size,
                                "compressed_size": img.compressed_size,
                            }
                        )
            except Exception as img_exc:
                logger.warning(
                    "Non-fatal document image extraction warning for job %s: %s",
                    job.job_id,
                    str(img_exc)[:300],
                )

            current_stage = "saving"
            repo.heartbeat(job.job_id, worker_id, "saving", 92, lease_secs)
            duration_ms = int((time.monotonic() - started_monotonic) * 1000)

            extraction_metadata = {
                "parser": extracted.parser,
                "parser_version": extracted.parser_version,
                "ocr_used": extracted.ocr_used,
                "ocr_pages": extracted.ocr_pages,
                "ocr_page_count": len(extracted.ocr_pages),
                "pages_processed": extracted.page_count,
                "segments_created": len(segments),
                "extracted_images": extracted_images_meta,
                "extracted_image_count": len(extracted_images_meta),
                "downloaded_bytes": downloaded_size,
                "warnings": extracted.warnings,
                "document_metadata": extracted.metadata,
                "duration_ms": duration_ms,
                "worker_id": worker_id,
            }

            inserted_count = repo.complete_job_with_segments(
                job_id=job.job_id,
                worker_id=worker_id,
                segments=segments,
                page_count=extracted.page_count,
                extraction_metadata=extraction_metadata,
            )

            purged_raw_file = False
            delete_fn = getattr(repo, "delete_source_object_and_mark_purged", None)
            if job.storage_path and callable(delete_fn):
                try:
                    purged_raw_file = bool(
                        delete_fn(
                            source_document_id=job.source_document_id,
                            storage_path=job.storage_path,
                        )
                    )
                except Exception as purge_exc:
                    logger.warning(
                        "Non-fatal post-extraction storage cleanup warning for doc %s: %s",
                        job.source_document_id,
                        str(purge_exc)[:300],
                    )

            logger.info(
                "Completed extraction job",
                extra={
                    "job_id": job.job_id,
                    "source_document_id": job.source_document_id,
                    "segments": inserted_count,
                    "ocr_used": extracted.ocr_used,
                    "purged_raw_file": purged_raw_file,
                    "duration_ms": duration_ms,
                },
            )

            return JobProcessOutcome(
                job_id=job.job_id,
                source_document_id=job.source_document_id,
                status="succeeded",
                segments_created=inserted_count,
                page_count=extracted.page_count,
                ocr_used=extracted.ocr_used,
                duration_ms=duration_ms,
            )

    except ExtractionError as exc:
        duration_ms = int((time.monotonic() - started_monotonic) * 1000)
        final_status = repo.fail_job(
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
        logger.warning(
            "Extraction job failed",
            extra={
                "job_id": job.job_id,
                "code": exc.code,
                "stage": exc.stage or current_stage,
                "final_status": final_status,
            },
        )
        return JobProcessOutcome(
            job_id=job.job_id,
            source_document_id=job.source_document_id,
            status=final_status,
            duration_ms=duration_ms,
            error=str(exc),
        )

    except Exception as exc:
        duration_ms = int((time.monotonic() - started_monotonic) * 1000)
        final_status = repo.fail_job(
            job_id=job.job_id,
            worker_id=worker_id,
            failure_stage=current_stage,
            error_details={
                "code": "UNEXPECTED_WORKER_ERROR",
                "message": str(exc)[:500],
                "stage": current_stage,
                "retryable": True,
            },
            retryable=True,
        )
        logger.exception("Unexpected error processing job %s", job.job_id)
        return JobProcessOutcome(
            job_id=job.job_id,
            source_document_id=job.source_document_id,
            status=final_status,
            duration_ms=duration_ms,
            error=str(exc),
        )
    finally:
        gc.collect()
