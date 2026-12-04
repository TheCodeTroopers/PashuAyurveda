from pydantic import BaseModel


class ClaimedJob(BaseModel):
    job_id: str
    source_document_id: str
    retry_count: int = 0
    max_retries: int = 3
    recovered_from_stale_lease: bool = False
    filename: str
    mime_type: str
    file_size: int
    checksum: str
    storage_path: str


class JobProcessOutcome(BaseModel):
    job_id: str
    source_document_id: str
    status: str
    segments_created: int = 0
    page_count: int | None = None
    ocr_used: bool = False
    duration_ms: int = 0
    error: str | None = None
