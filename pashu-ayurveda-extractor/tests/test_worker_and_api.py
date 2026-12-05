from datetime import datetime, timedelta, timezone
import hashlib
from pathlib import Path
import threading
from fastapi.testclient import TestClient
import fitz

from app.config import Settings
from app.main import create_app
from app.schemas.job import ClaimedJob
from app.schemas.segment import DocumentSegmentInsert
from app.worker.runner import WorkerRunner


def _make_sample_pdf_bytes(text: str = "Ayurvedic cattle management and herbal decoctions.") -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Clinical Chapter", fontsize=16)
    page.insert_text((72, 110), text, fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


class InMemoryFakeRepository:
    """Thread-safe fake repo simulating SKIP LOCKED claiming, lease expiry, retries, and atomic segment commit."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.jobs: list[dict] = []
        self.storage_objects: dict[str, bytes] = {}
        self.segments_by_doc: dict[str, list[dict]] = {}
        self.doc_statuses: dict[str, str] = {}
        self.raise_on_complete: Exception | None = None
        self.healthy: bool = True

    def add_job(
        self,
        *,
        job_id: str,
        doc_id: str,
        storage_path: str,
        content: bytes,
        filename: str = "doc.pdf",
        mime_type: str = "application/pdf",
        max_retries: int = 2,
    ) -> None:
        checksum = hashlib.sha256(content).hexdigest()
        self.storage_objects[storage_path] = content
        self.doc_statuses[doc_id] = "queued"
        self.jobs.append(
            {
                "job_id": job_id,
                "source_document_id": doc_id,
                "storage_path": storage_path,
                "filename": filename,
                "mime_type": mime_type,
                "checksum": checksum,
                "file_size": len(content),
                "retry_count": 0,
                "max_retries": max_retries,
                "status": "queued",
                "current_stage": "init",
                "progress": 0,
                "worker_id": None,
                "lease_expires_at": None,
                "failure_stage": None,
                "error_details": {},
            }
        )

    def claim_next_job(self, worker_id: str, lease_seconds: int) -> ClaimedJob | None:
        now = datetime.now(timezone.utc)
        with self._lock:
            for j in self.jobs:
                is_queued = j["status"] == "queued"
                is_stale_running = (
                    j["status"] == "running"
                    and j["lease_expires_at"] is not None
                    and j["lease_expires_at"] < now
                )
                if is_queued or is_stale_running:
                    j["status"] = "running"
                    j["worker_id"] = worker_id
                    j["lease_expires_at"] = now + timedelta(seconds=lease_seconds)
                    return ClaimedJob(
                        job_id=j["job_id"],
                        source_document_id=j["source_document_id"],
                        storage_path=j["storage_path"],
                        filename=j["filename"],
                        mime_type=j["mime_type"],
                        checksum=j["checksum"],
                        file_size=j["file_size"],
                        retry_count=j["retry_count"],
                        max_retries=j["max_retries"],
                    )
            return None

    def heartbeat(
        self, job_id: str, worker_id: str, stage: str, progress: int, lease_seconds: int
    ) -> bool:
        with self._lock:
            for j in self.jobs:
                if j["job_id"] == job_id and j["worker_id"] == worker_id and j["status"] == "running":
                    j["current_stage"] = stage
                    j["progress"] = progress
                    j["lease_expires_at"] = datetime.now(timezone.utc) + timedelta(seconds=lease_seconds)
                    return True
            return False

    def download_source_to_path(
        self, storage_path: str, dest_path: Path, max_bytes: int
    ) -> int:
        data = self.storage_objects[storage_path]
        dest_path.write_bytes(data)
        return len(data)

    def complete_job_with_segments(
        self,
        *,
        job_id: str,
        worker_id: str,
        segments: list[DocumentSegmentInsert],
        page_count: int | None,
        extraction_metadata: dict,
    ) -> int:
        if self.raise_on_complete is not None:
            raise self.raise_on_complete
        with self._lock:
            for j in self.jobs:
                if j["job_id"] == job_id and j["worker_id"] == worker_id:
                    doc_id = j["source_document_id"]
                    self.segments_by_doc[doc_id] = [s.model_dump() for s in segments]
                    j["status"] = "completed"
                    j["current_stage"] = "completed"
                    j["progress"] = 100
                    self.doc_statuses[doc_id] = "extracted"
                    return len(segments)
        return 0

    def fail_job(
        self,
        *,
        job_id: str,
        worker_id: str,
        failure_stage: str,
        error_details: dict,
        retryable: bool,
    ) -> str:
        with self._lock:
            for j in self.jobs:
                if j["job_id"] == job_id:
                    j["failure_stage"] = failure_stage
                    j["error_details"] = error_details
                    if retryable and j["retry_count"] < j["max_retries"]:
                        j["retry_count"] += 1
                        j["status"] = "queued"
                        j["worker_id"] = None
                        self.doc_statuses[j["source_document_id"]] = "queued"
                        return "requeued"
                    j["status"] = "failed"
                    self.doc_statuses[j["source_document_id"]] = "failed"
                    return "failed"
            return "not_found"

    def health_check(self) -> bool:
        return self.healthy


def _test_settings() -> Settings:
    return Settings(
        SUPABASE_URL="https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY="secret-role-key",
        INTERNAL_API_TOKEN="internal-test-token",
        WORKER_ID="worker-a",
        MAX_CONCURRENT_JOBS=1,
        OCR_ENABLED=False,
    )


def test_concurrent_workers_cannot_claim_same_job_and_original_file_preserved() -> None:
    repo = InMemoryFakeRepository()
    original_bytes = _make_sample_pdf_bytes()
    repo.add_job(
        job_id="job-1",
        doc_id="doc-1",
        storage_path="raw/doc-1.pdf",
        content=original_bytes,
    )

    c1 = repo.claim_next_job("worker-a", 300)
    c2 = repo.claim_next_job("worker-b", 300)
    assert c1 is not None
    assert c2 is None

    # Simulate abandoned job with expired lease -> recoverable by another worker
    repo.jobs[0]["lease_expires_at"] = datetime.now(timezone.utc) - timedelta(seconds=10)
    c3 = repo.claim_next_job("worker-b", 300)
    assert c3 is not None
    assert repo.jobs[0]["worker_id"] == "worker-b"

    # Reset back to queued and run end-to-end via WorkerRunner
    repo.jobs[0]["status"] = "queued"
    repo.jobs[0]["worker_id"] = None
    runner = WorkerRunner(_test_settings(), repo=repo)
    outcomes = runner.run_once()

    assert len(outcomes) == 1
    assert outcomes[0].status == "succeeded"
    assert outcomes[0].segments_created >= 1
    assert repo.doc_statuses["doc-1"] == "extracted"
    assert repo.storage_objects["raw/doc-1.pdf"] == original_bytes


def test_permanent_error_fails_without_retrying_and_db_failure_rolls_back() -> None:
    repo = InMemoryFakeRepository()
    repo.add_job(
        job_id="job-corrupt",
        doc_id="doc-corrupt",
        storage_path="raw/corrupt.pdf",
        content=b"%PDF-1.4\nbad-bytes",
        max_retries=3,
    )

    runner = WorkerRunner(_test_settings(), repo=repo)
    outcomes = runner.run_once()
    assert outcomes[0].status == "failed"
    assert repo.jobs[0]["status"] == "failed"
    assert repo.jobs[0]["retry_count"] == 0

    # Now test DB save failure -> re-queued cleanly without partial segments committed
    repo2 = InMemoryFakeRepository()
    repo2.add_job(
        job_id="job-db-err",
        doc_id="doc-db-err",
        storage_path="raw/good.pdf",
        content=_make_sample_pdf_bytes(),
        max_retries=2,
    )
    repo2.raise_on_complete = RuntimeError("Connection reset during commit")
    runner2 = WorkerRunner(_test_settings(), repo=repo2)
    outcomes2 = runner2.run_once()
    assert outcomes2[0].status == "requeued"
    assert repo2.jobs[0]["retry_count"] == 1
    assert "doc-db-err" not in repo2.segments_by_doc


def test_fastapi_health_and_internal_auth() -> None:
    repo = InMemoryFakeRepository()
    repo.add_job(
        job_id="job-api",
        doc_id="doc-api",
        storage_path="raw/api.pdf",
        content=_make_sample_pdf_bytes(),
    )
    app = create_app(_test_settings(), repo=repo)
    client = TestClient(app)

    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "SUPABASE_SERVICE_ROLE_KEY" not in res.text
    assert "secret-role-key" not in res.text

    repo.healthy = False
    degraded = client.get("/health")
    assert degraded.status_code == 503
    assert degraded.json()["status"] == "degraded"

    # Internal routes require valid X-Internal-Token
    assert client.get("/internal/status").status_code == 401
    assert client.post("/internal/worker/run-once", headers={"X-Internal-Token": "wrong"}).status_code == 401

    ok_status = client.get("/internal/status", headers={"X-Internal-Token": "internal-test-token"})
    assert ok_status.status_code == 200
    assert ok_status.json()["worker_id"] == "worker-a"

    run_res = client.post("/internal/worker/run-once", headers={"X-Internal-Token": "internal-test-token"})
    assert run_res.status_code == 200
    assert run_res.json()["processed"] == 1
    assert run_res.json()["outcomes"][0]["status"] == "succeeded"

    # When INTERNAL_API_TOKEN is empty, fail closed with 503
    unconfigured_app = create_app(Settings(INTERNAL_API_TOKEN=""), repo=repo)
    assert TestClient(unconfigured_app).get("/internal/status").status_code == 503


def test_post_extraction_raw_file_purge_only_after_commit() -> None:
    class PurgingRepo(InMemoryFakeRepository):
        def __init__(self) -> None:
            super().__init__()
            self.purged_paths: list[str] = []

        def delete_source_object_and_mark_purged(
            self, *, source_document_id: str, storage_path: str
        ) -> bool:
            self.purged_paths.append(storage_path)
            self.storage_objects.pop(storage_path, None)
            return True

    repo = PurgingRepo()
    repo.add_job(
        job_id="job-purge",
        doc_id="doc-purge",
        storage_path="raw/purge.pdf",
        content=_make_sample_pdf_bytes(),
    )
    outcomes = WorkerRunner(_test_settings(), repo=repo).run_once()
    assert outcomes[0].status == "succeeded"
    assert repo.purged_paths == ["raw/purge.pdf"]
    assert "raw/purge.pdf" not in repo.storage_objects
    assert "doc-purge" in repo.segments_by_doc

    # If DB save fails, the raw file MUST remain in storage for retry
    repo_fail = PurgingRepo()
    repo_fail.raise_on_complete = RuntimeError("db error")
    repo_fail.add_job(
        job_id="job-keep",
        doc_id="doc-keep",
        storage_path="raw/keep.pdf",
        content=_make_sample_pdf_bytes(),
    )
    WorkerRunner(_test_settings(), repo=repo_fail).run_once()
    assert repo_fail.purged_paths == []
    assert "raw/keep.pdf" in repo_fail.storage_objects
