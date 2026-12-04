from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI

from app.api.health import router as health_router
from app.api.internal import router as internal_router
from app.config import Settings, get_settings
from app.storage.repository import ExtractorRepositoryPort
from app.worker.runner import configure_logging

logger = logging.getLogger("pashu_extractor.api")


def create_app(
    settings: Settings | None = None,
    *,
    repo: ExtractorRepositoryPort | None = None,
) -> FastAPI:
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.LOG_LEVEL)

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        logger.info(
            "Starting Pashu Ayurveda Extractor API (supabase_configured=%s, ocr_enabled=%s)",
            resolved_settings.is_supabase_configured(),
            resolved_settings.OCR_ENABLED,
        )
        yield
        logger.info("Shutting down Pashu Ayurveda Extractor API")

    app = FastAPI(
        title="Pashu Ayurveda Document Extractor",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.settings = resolved_settings
    app.state.repo = repo
    app.include_router(health_router)
    app.include_router(internal_router)
    return app


app = create_app()
