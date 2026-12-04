from typing import Any, Literal
from pydantic import BaseModel, Field


class SegmentBlockJson(BaseModel):
    type: Literal[
        "heading",
        "paragraph",
        "list_item",
        "table",
        "page_break",
        "image_ref",
        "generic_text",
    ]
    text: str | None = None
    page: int | None = Field(default=None, ge=1)
    heading_level: int | None = Field(default=None, ge=1, le=6)
    list_style: Literal["ordered", "unordered"] | None = None
    rows: list[list[str]] | None = None
    bbox: list[float] | None = None
    extraction_method: Literal["native", "ocr"] = "native"
    ocr_confidence: float | None = None
    image_meta: dict[str, Any] | None = None


class ExtractionProvenanceJson(BaseModel):
    parser: str
    parser_version: str = ""
    ocr_used: bool = False
    ocr_pages: list[int] = Field(default_factory=list)


class StructuredExtractionPayload(BaseModel):
    schema_version: int = 1
    segment_type: Literal["section", "table", "front_matter", "generic"] = "section"
    heading: str = ""
    heading_level: int | None = Field(default=None, ge=1, le=6)
    blocks: list[SegmentBlockJson] = Field(default_factory=list)
    extraction: ExtractionProvenanceJson


class DocumentSegmentInsert(BaseModel):
    segment_order: int = Field(ge=0)
    detected_heading: str = ""
    extracted_text: str = ""
    structured_extraction: StructuredExtractionPayload
    start_page: int | None = Field(default=None, ge=1)
    end_page: int | None = Field(default=None, ge=1)
    detected_concept: str = ""
    metadata: dict[str, Any] = Field(default_factory=dict)
