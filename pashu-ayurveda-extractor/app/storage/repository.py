from pathlib import Path
from typing import Any, Protocol
from supabase import Client
from app.extractors.base import DocumentValidationError, TransientExtractionError
from app.schemas.job import ClaimedJob
from app.schemas.segment import DocumentSegmentInsert


class ExtractorRepositoryPort(Protocol):
    def claim_next_job(self, worker_id: str, lease_seconds: int) -> ClaimedJob | None: ...
    def heartbeat(
        self, job_id: str, worker_id: str, stage: str, progress: int, lease_seconds: int
    ) -> bool: ...
    def download_source_to_path(
        self, storage_path: str, dest_path: Path, max_bytes: int
    ) -> int: ...
    def complete_job_with_segments(
        self,
        *,
        job_id: str,
        worker_id: str,
        segments: list[DocumentSegmentInsert],
        page_count: int | None,
        extraction_metadata: dict[str, Any],
    ) -> int: ...
    def fail_job(
        self,
        *,
        job_id: str,
        worker_id: str,
        failure_stage: str,
        error_details: dict[str, Any],
        retryable: bool,
    ) -> str: ...
    def health_check(self) -> bool: ...


class SupabaseExtractorRepository:
    """Supabase Postgres + private Storage repository using service_role."""

    def __init__(self, client: Client, *, bucket_name: str = "source-documents") -> None:
        self.client = client
        self.bucket_name = bucket_name

    def claim_next_job(
        self, worker_id: str, lease_seconds: int
    ) -> ClaimedJob | None:
        res = self.client.rpc(
            "claim_next_ingestion_job",
            {"p_worker_id": worker_id, "p_lease_seconds": lease_seconds},
        ).execute()
        rows = res.data or []
        if not rows:
            return None
        row = rows[0] if isinstance(rows, list) else rows
        return ClaimedJob(**row)

    def heartbeat(
        self,
        job_id: str,
        worker_id: str,
        stage: str,
        progress: int,
        lease_seconds: int,
    ) -> bool:
        res = self.client.rpc(
            "heartbeat_ingestion_job",
            {
                "p_job_id": job_id,
                "p_worker_id": worker_id,
                "p_stage": stage,
                "p_progress": progress,
                "p_lease_seconds": lease_seconds,
            },
        ).execute()
        return bool(res.data)

    def download_source_to_path(
        self, storage_path: str, dest_path: Path, max_bytes: int
    ) -> int:
        if not storage_path or ".." in storage_path or storage_path.startswith("/"):
            raise DocumentValidationError(
                "Invalid storage_path recorded for source document.",
                code="INVALID_STORAGE_PATH",
                stage="downloading",
            )

        try:
            raw_bytes: bytes = self.client.storage.from_(self.bucket_name).download(
                storage_path
            )
        except Exception as exc:
            msg = str(exc)
            if "not found" in msg.lower() or "404" in msg:
                raise DocumentValidationError(
                    f"Source document missing from private storage: {storage_path}",
                    code="STORAGE_OBJECT_MISSING",
                    stage="downloading",
                ) from exc
            raise TransientExtractionError(
                f"Failed to download source document from storage: {msg}",
                code="STORAGE_DOWNLOAD_ERROR",
                stage="downloading",
            ) from exc

        size = len(raw_bytes)
        if size == 0:
            raise DocumentValidationError(
                "Downloaded source file is empty (0 bytes).",
                code="EMPTY_DOCUMENT",
                stage="downloading",
            )
        if size > max_bytes:
            raise DocumentValidationError(
                f"Downloaded file size ({size} bytes) exceeds limit ({max_bytes} bytes).",
                code="FILE_TOO_LARGE",
                stage="validating",
            )

        dest_path.write_bytes(raw_bytes)
        return size

    def complete_job_with_segments(
        self,
        *,
        job_id: str,
        worker_id: str,
        segments: list[DocumentSegmentInsert],
        page_count: int | None,
        extraction_metadata: dict[str, Any],
    ) -> int:
        payload = [seg.model_dump(mode="json") for seg in segments]
        res = self.client.rpc(
            "complete_ingestion_job_with_segments",
            {
                "p_job_id": job_id,
                "p_worker_id": worker_id,
                "p_segments": payload,
                "p_page_count": page_count,
                "p_extraction_metadata": extraction_metadata,
            },
        ).execute()
        return int(res.data or 0)

    def fail_job(
        self,
        *,
        job_id: str,
        worker_id: str,
        failure_stage: str,
        error_details: dict[str, Any],
        retryable: bool,
    ) -> str:
        res = self.client.rpc(
            "fail_ingestion_job",
            {
                "p_job_id": job_id,
                "p_worker_id": worker_id,
                "p_failure_stage": failure_stage,
                "p_error_details": error_details,
                "p_retryable": retryable,
            },
        ).execute()
        return str(res.data or "failed")

    def health_check(self) -> bool:
        res = self.client.table("source_documents").select("id").limit(1).execute()
        return res is not None
