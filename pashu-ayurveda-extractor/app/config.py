from functools import lru_cache
import os
import socket
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    SUPABASE_URL: str = Field(default="")
    SUPABASE_SERVICE_ROLE_KEY: str = Field(default="")
    SUPABASE_SOURCE_BUCKET: str = Field(default="source-documents")

    INTERNAL_API_TOKEN: str = Field(default="")

    WORKER_ID: str = Field(
        default_factory=lambda: f"extractor-{socket.gethostname()}-{os.getpid()}"
    )
    WORKER_POLL_INTERVAL_SECONDS: float = Field(default=5.0, ge=0.5, le=300.0)
    WORKER_LEASE_SECONDS: int = Field(default=300, ge=30, le=3600)
    MAX_CONCURRENT_JOBS: int = Field(default=1, ge=1, le=4)
    MAX_DOCUMENT_SIZE_MB: int = Field(default=25, ge=1, le=200)

    OCR_ENABLED: bool = Field(default=True)
    OCR_LANGUAGES: str = Field(default="eng")
    OCR_MIN_CHARS_PER_PAGE: int = Field(default=40, ge=0, le=1000)
    OCR_MIN_PRINTABLE_RATIO: float = Field(default=0.75, ge=0.0, le=1.0)
    OCR_DPI: int = Field(default=220, ge=72, le=400)

    LOG_LEVEL: str = Field(default="INFO")

    # Stage 5A: AI-assisted knowledge extraction configuration (server-side only)
    AI_EXTRACTOR_PROVIDER: str = Field(default="unconfigured")
    AI_API_KEY: str = Field(default="")
    GEMINI_API_KEY: str = Field(default="")
    AI_MODEL: str = Field(default="")
    AI_BASE_URL: str = Field(default="https://api.openai.com/v1")
    AI_PROMPT_VERSION: str = Field(default="stage5a-v1.0")
    AI_TEMPERATURE: float = Field(default=0.0, ge=0.0, le=1.0)
    AI_REQUEST_TIMEOUT_SECONDS: int = Field(default=60, ge=5, le=300)
    AI_MIN_REQUEST_INTERVAL_SECONDS: float = Field(default=6.5, ge=0.0, le=60.0)
    AI_RATE_LIMIT_MAX_RETRIES: int = Field(default=4, ge=0, le=6)
    AI_BATCH_MAX_SEGMENTS: int = Field(default=4, ge=1, le=20)
    AI_BATCH_MAX_CHARS: int = Field(default=9000, ge=500, le=50000)
    AI_BATCH_OVERLAP_SEGMENTS: int = Field(default=1, ge=0, le=5)
    AI_MAX_PROPOSALS_PER_BATCH: int = Field(default=20, ge=1, le=100)
    AI_MATCH_FUZZY_THRESHOLD: float = Field(default=0.84, ge=0.5, le=1.0)
    AI_MATCH_SUGGEST_MERGE_THRESHOLD: float = Field(default=0.88, ge=0.5, le=1.0)
    AI_WORKER_ID: str = Field(
        default_factory=lambda: f"ai-extractor-{socket.gethostname()}-{os.getpid()}"
    )

    @field_validator("OCR_LANGUAGES")
    @classmethod
    def validate_ocr_languages(cls, value: str) -> str:
        cleaned = "+".join(part.strip() for part in value.split("+") if part.strip())
        return cleaned or "eng"

    @property
    def max_document_size_bytes(self) -> int:
        return self.MAX_DOCUMENT_SIZE_MB * 1024 * 1024

    def is_supabase_configured(self) -> bool:
        return (
            bool(self.SUPABASE_URL.strip())
            and bool(self.SUPABASE_SERVICE_ROLE_KEY.strip())
            and "your-project-ref" not in self.SUPABASE_URL
            and "your-supabase-service-role-key" not in self.SUPABASE_SERVICE_ROLE_KEY
        )

    def resolved_ai_api_key(self) -> str:
        if self.AI_API_KEY.strip():
            return self.AI_API_KEY.strip()
        if self.AI_EXTRACTOR_PROVIDER.strip().lower() == "gemini" and self.GEMINI_API_KEY.strip():
            return self.GEMINI_API_KEY.strip()
        return ""

    def is_ai_provider_configured(self) -> bool:
        provider = self.AI_EXTRACTOR_PROVIDER.strip().lower()
        if provider == "mock":
            return True
        if provider in {"openai_compatible", "gemini"}:
            key = self.resolved_ai_api_key()
            return (
                bool(key)
                and bool(self.AI_MODEL.strip())
                and "replace-with" not in key
            )
        return False


@lru_cache
def get_settings() -> Settings:
    return Settings()
