import shutil
from fastapi import APIRouter, Request, Response

from app.config import Settings, get_settings
from app.storage.repository import ExtractorRepositoryPort, SupabaseExtractorRepository
from app.storage.supabase_client import create_supabase_service_client

router = APIRouter(tags=["health"])


def _check_database(request: Request, settings: Settings) -> bool | None:
    if not settings.is_supabase_configured():
        return None

    repo: ExtractorRepositoryPort | None = getattr(request.app.state, "repo", None)
    if repo is None:
        try:
            client = create_supabase_service_client(settings)
            repo = SupabaseExtractorRepository(
                client, bucket_name=settings.SUPABASE_SOURCE_BUCKET
            )
            request.app.state.repo = repo
        except Exception:
            return False

    return repo.health_check()


@router.get("/health")
def health_check(request: Request, response: Response) -> dict[str, object]:
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    supabase_configured = settings.is_supabase_configured()
    db_reachable = _check_database(request, settings)
    ocr_binary_available = shutil.which("tesseract") is not None

    if supabase_configured and db_reachable is False:
        status = "degraded"
        response.status_code = 503
    elif not supabase_configured:
        status = "unconfigured"
    else:
        status = "ok"

    return {
        "status": status,
        "service": "pashu-ayurveda-extractor",
        "supabase_configured": supabase_configured,
        "database_reachable": db_reachable,
        "ocr_enabled": settings.OCR_ENABLED,
        "ocr_languages": settings.OCR_LANGUAGES,
        "ocr_binary_available": ocr_binary_available,
        "ai_provider": settings.AI_EXTRACTOR_PROVIDER,
        "ai_provider_configured": settings.is_ai_provider_configured(),
    }
