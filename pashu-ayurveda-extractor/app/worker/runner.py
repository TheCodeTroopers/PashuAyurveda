from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import logging
import signal
import sys
import threading
from typing import Callable

from app.config import Settings, get_settings
from app.schemas.job import ClaimedJob, JobProcessOutcome
from app.storage.repository import ExtractorRepositoryPort, SupabaseExtractorRepository
from app.storage.supabase_client import create_supabase_service_client
from app.worker.job_claim import claim_next_job
from app.worker.processor import process_claimed_job

logger = logging.getLogger("pashu_extractor.worker")


def configure_logging(level: str = "INFO") -> None:
    """Configure structured logging without leaking secrets."""
    log_level = getattr(logging, level.upper(), logging.INFO)
    logging.basicConfig(
        level=log_level,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
        stream=sys.stdout,
        force=True,
    )


class WorkerRunner:
    """Polling worker that claims and processes ingestion jobs with bounded concurrency."""

    def __init__(
        self,
        settings: Settings,
        *,
        repo: ExtractorRepositoryPort | None = None,
        processor_fn: Callable[..., JobProcessOutcome] = process_claimed_job,
    ) -> None:
        self.settings = settings
        self._repo = repo
        self._processor_fn = processor_fn
        self.stop_event = threading.Event()

    def _get_repo(self) -> ExtractorRepositoryPort:
        if self._repo is None:
            client = create_supabase_service_client(self.settings)
            self._repo = SupabaseExtractorRepository(
                client, bucket_name=self.settings.SUPABASE_SOURCE_BUCKET
            )
        return self._repo

    def request_shutdown(self) -> None:
        logger.info("Shutdown requested for worker %s", self.settings.WORKER_ID)
        self.stop_event.set()

    def run_once(self) -> list[JobProcessOutcome]:
        """Claim up to MAX_CONCURRENT_JOBS eligible jobs and process them."""
        repo = self._get_repo()
        claimed_jobs: list[ClaimedJob] = []

        for _ in range(self.settings.MAX_CONCURRENT_JOBS):
            if self.stop_event.is_set():
                break
            job = claim_next_job(
                repo,
                worker_id=self.settings.WORKER_ID,
                lease_seconds=self.settings.WORKER_LEASE_SECONDS,
            )
            if job is None:
                break
            claimed_jobs.append(job)

        if not claimed_jobs:
            return []

        logger.info(
            "Claimed %d job(s): %s",
            len(claimed_jobs),
            [job.job_id for job in claimed_jobs],
        )

        if len(claimed_jobs) == 1 or self.settings.MAX_CONCURRENT_JOBS == 1:
            return [
                self._processor_fn(job, repo=repo, settings=self.settings)
                for job in claimed_jobs
            ]

        outcomes: list[JobProcessOutcome] = []
        with ThreadPoolExecutor(max_workers=self.settings.MAX_CONCURRENT_JOBS) as pool:
            futures = {
                pool.submit(
                    self._processor_fn, job, repo=repo, settings=self.settings
                ): job.job_id
                for job in claimed_jobs
            }
            for future in as_completed(futures):
                outcomes.append(future.result())
        return outcomes

    def run_forever(self) -> None:
        """Continuously poll for queued or expired jobs until shutdown is signaled."""
        logger.info(
            "Starting worker loop worker_id=%s poll_interval=%.2fs max_concurrent=%d ocr_enabled=%s",
            self.settings.WORKER_ID,
            self.settings.WORKER_POLL_INTERVAL_SECONDS,
            self.settings.MAX_CONCURRENT_JOBS,
            self.settings.OCR_ENABLED,
        )

        while not self.stop_event.is_set():
            did_work = False
            try:
                outcomes = self.run_once()
                if outcomes:
                    did_work = True
                    logger.info(
                        "Processed batch: %s",
                        json.dumps([outcome.model_dump() for outcome in outcomes]),
                    )
            except Exception as exc:
                logger.exception("Unhandled worker loop error: %s", exc)

            # Poll immediately again if we processed a full batch; otherwise wait.
            if not did_work and not self.stop_event.is_set():
                self.stop_event.wait(timeout=self.settings.WORKER_POLL_INTERVAL_SECONDS)

        logger.info("Worker loop exited cleanly for %s", self.settings.WORKER_ID)


def main() -> None:
    settings = get_settings()
    configure_logging(settings.LOG_LEVEL)

    if not settings.is_supabase_configured():
        logger.error(
            "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured before starting the worker."
        )
        raise SystemExit(1)

    runner = WorkerRunner(settings)

    def _handle_signal(signum: int, _frame: object) -> None:
        logger.info("Received signal %s, initiating graceful shutdown...", signum)
        runner.request_shutdown()

    signal.signal(signal.SIGINT, _handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_signal)

    runner.run_forever()


if __name__ == "__main__":
    main()
