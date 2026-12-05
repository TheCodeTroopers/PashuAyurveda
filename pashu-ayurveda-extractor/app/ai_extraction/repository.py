from typing import Any, Protocol
from supabase import Client

from app.ai_extraction.schemas import (
    ClaimedAIJob,
    ExistingKnowledgeRecord,
    SegmentInput,
    ValidatedStagedProposal,
)


class AIExtractorRepositoryPort(Protocol):
    def claim_next_ai_job(
        self, worker_id: str, lease_seconds: int
    ) -> ClaimedAIJob | None: ...

    def heartbeat(
        self,
        job_id: str,
        worker_id: str,
        stage: str,
        progress: int,
        lease_seconds: int,
        *,
        completed_batches: int | None = None,
        total_batches: int | None = None,
    ) -> bool: ...

    def list_segments_for_document(
        self, source_document_id: str, source_ingestion_job_id: str | None = None
    ) -> list[SegmentInput]: ...

    def list_existing_knowledge(self) -> list[ExistingKnowledgeRecord]: ...

    def complete_ai_job_with_proposals(
        self,
        *,
        job_id: str,
        worker_id: str,
        proposals: list[ValidatedStagedProposal],
        provider_name: str,
        model_name: str,
        prompt_version: str,
        extraction_metadata: dict[str, Any],
    ) -> int: ...

    def fail_ai_job(
        self,
        *,
        job_id: str,
        worker_id: str,
        failure_stage: str,
        error_details: dict[str, Any],
        retryable: bool,
    ) -> str: ...


class SupabaseAIExtractorRepository:
    """Supabase repository for Stage 5A AI extraction jobs and staged proposals."""

    def __init__(self, client: Client) -> None:
        self.client = client

    def claim_next_ai_job(
        self, worker_id: str, lease_seconds: int
    ) -> ClaimedAIJob | None:
        res = self.client.rpc(
            "claim_next_ai_extraction_job",
            {"p_worker_id": worker_id, "p_lease_seconds": lease_seconds},
        ).execute()
        rows = res.data or []
        if not rows:
            return None
        row = rows[0] if isinstance(rows, list) else rows
        return ClaimedAIJob(**row)

    def heartbeat(
        self,
        job_id: str,
        worker_id: str,
        stage: str,
        progress: int,
        lease_seconds: int,
        *,
        completed_batches: int | None = None,
        total_batches: int | None = None,
    ) -> bool:
        res = self.client.rpc(
            "heartbeat_ai_extraction_job",
            {
                "p_job_id": job_id,
                "p_worker_id": worker_id,
                "p_stage": stage,
                "p_progress": progress,
                "p_completed_batches": completed_batches,
                "p_total_batches": total_batches,
                "p_lease_seconds": lease_seconds,
            },
        ).execute()
        return bool(res.data)

    def list_segments_for_document(
        self, source_document_id: str, source_ingestion_job_id: str | None = None
    ) -> list[SegmentInput]:
        query = (
            self.client.table("document_segments")
            .select(
                "id, source_document_id, ingestion_job_id, segment_order, detected_heading, extracted_text, structured_extraction, start_page, end_page"
            )
            .eq("source_document_id", source_document_id)
        )
        if source_ingestion_job_id:
            query = query.eq("ingestion_job_id", source_ingestion_job_id)

        res = query.order("segment_order", desc=False).execute()
        rows = res.data or []
        return [SegmentInput(**row) for row in rows]

    def list_existing_knowledge(self) -> list[ExistingKnowledgeRecord]:
        entries_res = (
            self.client.table("entries")
            .select("id, title, slug, sanskrit_name, category, status")
            .neq("status", "archived")
            .limit(500)
            .execute()
        )
        staged_res = (
            self.client.table("staged_entries")
            .select(
                "id, proposed_title, proposed_slug, proposed_category, knowledge_category, original_term, review_status"
            )
            .neq("review_status", "rejected")
            .limit(500)
            .execute()
        )

        records: list[ExistingKnowledgeRecord] = []
        for row in entries_res.data or []:
            source_type = (
                "published_entry"
                if row.get("status") == "published"
                else "existing_entry"
            )
            records.append(
                ExistingKnowledgeRecord(
                    record_id=str(row["id"]),
                    source_type=source_type,
                    title=str(row.get("title") or ""),
                    slug=str(row.get("slug") or ""),
                    sanskrit_name=str(row.get("sanskrit_name") or ""),
                    category=str(row.get("category") or "Fundamentals"),
                )
            )

        for row in staged_res.data or []:
            records.append(
                ExistingKnowledgeRecord(
                    record_id=str(row["id"]),
                    source_type="staged_entry",
                    title=str(row.get("proposed_title") or ""),
                    slug=str(row.get("proposed_slug") or ""),
                    category=str(row.get("proposed_category") or "Fundamentals"),
                    knowledge_category=row.get("knowledge_category"),
                    original_term=str(row.get("original_term") or ""),
                )
            )
        return records

    def complete_ai_job_with_proposals(
        self,
        *,
        job_id: str,
        worker_id: str,
        proposals: list[ValidatedStagedProposal],
        provider_name: str,
        model_name: str,
        prompt_version: str,
        extraction_metadata: dict[str, Any],
    ) -> int:
        payload = [prop.model_dump(mode="json") for prop in proposals]
        res = self.client.rpc(
            "complete_ai_extraction_job_with_proposals",
            {
                "p_job_id": job_id,
                "p_worker_id": worker_id,
                "p_proposals": payload,
                "p_provider_name": provider_name,
                "p_model_name": model_name,
                "p_prompt_version": prompt_version,
                "p_extraction_metadata": extraction_metadata,
            },
        ).execute()
        return int(res.data or 0)

    def fail_ai_job(
        self,
        *,
        job_id: str,
        worker_id: str,
        failure_stage: str,
        error_details: dict[str, Any],
        retryable: bool,
    ) -> str:
        res = self.client.rpc(
            "fail_ai_extraction_job",
            {
                "p_job_id": job_id,
                "p_worker_id": worker_id,
                "p_failure_stage": failure_stage,
                "p_error_details": error_details,
                "p_retryable": retryable,
            },
        ).execute()
        return str(res.data or "failed")
