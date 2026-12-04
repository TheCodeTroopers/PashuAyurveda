from typing import Any, Literal
from pydantic import BaseModel, Field


BlockType = Literal[
    "heading",
    "paragraph",
    "list_item",
    "table",
    "page_break",
    "image_ref",
    "generic_text",
]

ExtractionMethod = Literal["native", "ocr"]


class ExtractedBlock(BaseModel):
    type: BlockType
    text: str = ""
    page: int | None = Field(default=None, ge=1)
    heading_level: int | None = Field(default=None, ge=1, le=6)
    list_style: Literal["ordered", "unordered"] | None = None
    rows: list[list[str]] | None = None
    bbox: list[float] | None = None
    extraction_method: ExtractionMethod = "native"
    ocr_confidence: float | None = Field(default=None, ge=0.0, le=100.0)
    image_meta: dict[str, Any] | None = None


class ExtractedPage(BaseModel):
    page_number: int | None = Field(default=None, ge=1)
    blocks: list[ExtractedBlock] = Field(default_factory=list)
    ocr_used: bool = False
    ocr_confidence: float | None = None
    warnings: list[str] = Field(default_factory=list)


class ExtractedDocument(BaseModel):
    filename: str
    mime_type: str
    parser: str
    parser_version: str
    page_count: int | None = Field(default=None, ge=0)
    metadata: dict[str, Any] = Field(default_factory=dict)
    pages: list[ExtractedPage] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    ocr_used: bool = False
    ocr_pages: list[int] = Field(default_factory=list)
