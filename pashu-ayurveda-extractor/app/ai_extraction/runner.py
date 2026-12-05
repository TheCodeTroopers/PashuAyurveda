import json
import logging
import signal
import threading
from typing import Callable

from app.ai_extraction.processor import process_claimed_ai_job
from app.ai_extraction.provider import LLMProvider
from app.ai_extraction.repository import (
    AIExtractorRepositoryPort,
    SupabaseAIExtractorRepository,
)
from app.ai_extraction.schemas import AIJobProcessOutcome, ClaimedAIJob
from app.config import Settings, get_settings
from app.storage.supabase_client import create_supabase_service_client
from app.worker.runner import configure_logging

logger = logging.getLogger("pashu_extractor.ai_worker")


class AIWorkerRunner:
    """Polling worker that claims and processes Stage 5A AI extraction jobs."""

    def __init__(
        self,
        settings: Settings,
        *,
        repo: AIExtractorRepositoryPort | None = None,
        provider: LLMProvider | None = None,
        processor_fn: Callable[..., AIJobProcessOutcome] = process_claimed_ai_job,
    ) -> None:
        self.settings = settings
        self._repo = repo
        self._provider = provider
        self._processor_fn = processor_fn
        self.stop_event = threading.Event()

    def _get_repo(self) -> AIExtractorRepositoryPort:
        if self._repo is None:
            client = create_supabase_service_client(self.settings)
            self._repo = SupabaseAIExtractorRepository(client)
        return self._repo

    def request_shutdown(self) -> None:
        logger.info("Shutdown requested for AI worker %s", self.settings.AI_WORKER_ID)
        self.stop_event.set()

    def run_once(self) -> list[AIJobProcessOutcome]:
        repo = self._get_repo()
        job: ClaimedAIJob | None = repo.claim_next_ai_job(
            worker_id=self.settings.AI_WORKER_ID,
            lease_seconds=self.settings.WORKER_LEASE_SECONDS,
        )
        if job is None:
            return []

        logger.info(
            "Claimed AI extraction job job_id=%s doc=%s",
            job.job_id,
            job.source_document_id,
        )
        outcome = self._processor_fn(
            job,
            repo=repo,
            settings=self.settings,
            provider=self._provider,
        )
        return [outcome]

    def run_forever(self) -> None:
        logger.info(
            "Starting Stage 5A AI worker worker_id=%s provider=%s poll_interval=%.2fs",
            self.settings.AI_WORKER_ID,
            self.settings.AI_EXTRACTOR_PROVIDER,
            self.settings.WORKER_POLL_INTERVAL_SECONDS,
        )

        while not self.stop_event.is_set():
            did_work = False
            try:
                outcomes = self.run_once()
                if outcomes:
                    did_work = True
                    logger.info(
                        "Processed AI batch: %s",
                        json.dumps([o.model_dump() for o in outcomes]),
                    )
            except Exception as exc:
                logger.exception("Unhandled AI worker loop error: %s", exc)

            if not did_work and not self.stop_event.is_set():
                self.stop_event.wait(timeout=self.settings.WORKER_POLL_INTERVAL_SECONDS)

        logger.info("AI worker loop exited cleanly for %s", self.settings.AI_WORKER_ID)


def main() -> None:
    settings = get_settings()
    configure_logging(settings.LOG_LEVEL)

    if not settings.is_supabase_configured():
        logger.error(
            "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured before starting the AI extraction worker."
        )
        raise SystemExit(1)

    if not settings.is_ai_provider_configured():
        logger.warning(
            "AI_EXTRACTOR_PROVIDER is '%s' (unconfigured). Jobs will fail explicitly until AI_EXTRACTOR_PROVIDER, AI_MODEL, and AI_API_KEY are set.",
            settings.AI_EXTRACTOR_PROVIDER,
        )

    runner = AIWorkerRunner(settings)

    def _handle_signal(signum: int, _frame: object) -> None:
        logger.info("Received signal %s, initiating AI worker shutdown...", signum)
        runner.request_shutdown()

    signal.signal(signal.SIGINT, _handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_signal)

    runner.run_forever()


if __name__ == "__main__":
    main()
