from contextlib import asynccontextmanager
import logging
import os
import threading
from fastapi import FastAPI

from app.ai_extraction.provider import LLMProvider
from app.ai_extraction.repository import AIExtractorRepositoryPort
from app.ai_extraction.runner import AIWorkerRunner
from app.api.health import router as health_router
from app.api.internal import router as internal_router
from app.config import Settings, get_settings
from app.storage.repository import ExtractorRepositoryPort
from app.worker.runner import WorkerRunner, configure_logging

logger = logging.getLogger("pashu_extractor.api")


def create_app(
    settings: Settings | None = None,
    *,
    repo: ExtractorRepositoryPort | None = None,
    ai_repo: AIExtractorRepositoryPort | None = None,
    ai_provider: LLMProvider | None = None,
) -> FastAPI:
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.LOG_LEVEL)

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        run_embedded = os.getenv("RUN_EMBEDDED_WORKERS", "").strip().lower() in (
            "1",
            "true",
            "yes",
        )
        doc_runner: WorkerRunner | None = None
        ai_runner: AIWorkerRunner | None = None
        threads: list[threading.Thread] = []

        logger.info(
            "Starting Pashu Ayurveda Extractor API (supabase_configured=%s, ocr_enabled=%s, embedded_workers=%s)",
            resolved_settings.is_supabase_configured(),
            resolved_settings.OCR_ENABLED,
            run_embedded,
        )

        if (
            run_embedded
            and repo is None
            and ai_repo is None
            and resolved_settings.is_supabase_configured()
        ):
            doc_runner = WorkerRunner(resolved_settings)
            ai_runner = AIWorkerRunner(resolved_settings)
            t_doc = threading.Thread(
                target=doc_runner.run_forever,
                name="stage4-doc-worker",
                daemon=True,
            )
            t_ai = threading.Thread(
                target=ai_runner.run_forever,
                name="stage5a-ai-worker",
                daemon=True,
            )
            t_doc.start()
            t_ai.start()
            threads.extend([t_doc, t_ai])

        try:
            yield
        finally:
            if doc_runner is not None:
                doc_runner.request_shutdown()
            if ai_runner is not None:
                ai_runner.request_shutdown()
            for t in threads:
                t.join(timeout=2.0)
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
    app.state.ai_repo = ai_repo
    app.state.ai_provider = ai_provider
    app.include_router(health_router)
    app.include_router(internal_router)
    return app


app = create_app()
