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


@lru_cache
def get_settings() -> Settings:
    return Settings()
