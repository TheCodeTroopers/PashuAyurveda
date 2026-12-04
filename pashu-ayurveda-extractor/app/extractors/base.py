from abc import ABC, abstractmethod
from pathlib import Path
from app.schemas.document import ExtractedDocument

PDF_MIME_TYPE = "application/pdf"
DOCX_MIME_TYPE = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)


class ExtractionError(Exception):
    def __init__(
        self,
        message: str,
        *,
        code: str = "EXTRACTION_ERROR",
        stage: str = "extracting",
        retryable: bool = False,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.stage = stage
        self.retryable = retryable


class DocumentValidationError(ExtractionError):
    """Permanent format, signature, size, or corruption failure (never retried)."""

    def __init__(
        self, message: str, *, code: str = "VALIDATION_ERROR", stage: str = "validating"
    ) -> None:
        super().__init__(message, code=code, stage=stage, retryable=False)


class TransientExtractionError(ExtractionError):
    """Transient network/storage/runtime error eligible for bounded retry."""

    def __init__(
        self, message: str, *, code: str = "TRANSIENT_ERROR", stage: str = "downloading"
    ) -> None:
        super().__init__(message, code=code, stage=stage, retryable=True)


def validate_file_signature(file_path: Path, mime_type: str) -> None:
    if not file_path.exists() or file_path.stat().st_size == 0:
        raise DocumentValidationError(
            "Document file is empty (0 bytes).", code="EMPTY_DOCUMENT"
        )

    with file_path.open("rb") as fh:
        header = fh.read(8)

    if mime_type == PDF_MIME_TYPE:
        if not header.startswith(b"%PDF-"):
            raise DocumentValidationError(
                "File signature does not match PDF (%PDF-).",
                code="INVALID_PDF_SIGNATURE",
            )
    elif mime_type == DOCX_MIME_TYPE:
        if not header.startswith(b"PK\x03\x04"):
            raise DocumentValidationError(
                "File signature does not match DOCX ZIP container.",
                code="INVALID_DOCX_SIGNATURE",
            )
    else:
        raise DocumentValidationError(
            f"Unsupported MIME type: {mime_type}", code="UNSUPPORTED_MIME_TYPE"
        )


class BaseExtractor(ABC):
    @abstractmethod
    def extract(self, file_path: Path, *, filename: str) -> ExtractedDocument:
        """Parse a validated local document into structured pages and blocks."""
