from app.schemas.job import ClaimedJob
from app.storage.repository import ExtractorRepositoryPort


def claim_next_job(
    repo: ExtractorRepositoryPort, *, worker_id: str, lease_seconds: int
) -> ClaimedJob | None:
    return repo.claim_next_job(worker_id=worker_id, lease_seconds=lease_seconds)
