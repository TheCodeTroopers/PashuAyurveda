import hmac
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.ai_extraction.provider import LLMProvider
from app.ai_extraction.repository import AIExtractorRepositoryPort
from app.ai_extraction.runner import AIWorkerRunner
from app.config import Settings, get_settings
from app.storage.repository import ExtractorRepositoryPort
from app.worker.runner import WorkerRunner

router = APIRouter(prefix="/internal", tags=["internal"])


def _resolve_settings(request: Request) -> Settings:
    return getattr(request.app.state, "settings", None) or get_settings()


def require_internal_token(
    request: Request,
    x_internal_token: str | None = Header(default=None, alias="X-Internal-Token"),
) -> Settings:
    settings = _resolve_settings(request)
    expected = settings.INTERNAL_API_TOKEN.strip()
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="INTERNAL_API_TOKEN is not configured on the extraction service.",
        )
    if not x_internal_token or not hmac.compare_digest(x_internal_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service token.",
        )
    return settings


@router.get("/status")
def internal_status(settings: Settings = Depends(require_internal_token)) -> dict[str, object]:
    return {
        "worker_id": settings.WORKER_ID,
        "max_concurrent_jobs": settings.MAX_CONCURRENT_JOBS,
        "poll_interval_seconds": settings.WORKER_POLL_INTERVAL_SECONDS,
        "lease_seconds": settings.WORKER_LEASE_SECONDS,
        "max_document_size_mb": settings.MAX_DOCUMENT_SIZE_MB,
        "source_bucket": settings.SUPABASE_SOURCE_BUCKET,
        "ocr_enabled": settings.OCR_ENABLED,
        "ocr_languages": settings.OCR_LANGUAGES,
        "supabase_configured": settings.is_supabase_configured(),
        "ai_worker_id": settings.AI_WORKER_ID,
        "ai_provider": settings.AI_EXTRACTOR_PROVIDER,
        "ai_model": settings.AI_MODEL,
        "ai_prompt_version": settings.AI_PROMPT_VERSION,
        "ai_provider_configured": settings.is_ai_provider_configured(),
    }


@router.post("/worker/run-once")
def run_worker_once(
    request: Request,
    settings: Settings = Depends(require_internal_token),
) -> dict[str, object]:
    repo: ExtractorRepositoryPort | None = getattr(request.app.state, "repo", None)
    if repo is None and not settings.is_supabase_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase credentials are not configured.",
        )

    runner = WorkerRunner(settings, repo=repo)
    outcomes = runner.run_once()
    return {
        "processed": len(outcomes),
        "outcomes": [outcome.model_dump() for outcome in outcomes],
    }


@router.post("/ai-worker/run-once")
def run_ai_worker_once(
    request: Request,
    settings: Settings = Depends(require_internal_token),
) -> dict[str, object]:
    ai_repo: AIExtractorRepositoryPort | None = getattr(request.app.state, "ai_repo", None)
    ai_provider: LLMProvider | None = getattr(request.app.state, "ai_provider", None)

    if ai_repo is None and not settings.is_supabase_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase credentials are not configured.",
        )

    runner = AIWorkerRunner(settings, repo=ai_repo, provider=ai_provider)
    outcomes = runner.run_once()
    return {
        "processed": len(outcomes),
        "outcomes": [outcome.model_dump() for outcome in outcomes],
    }
