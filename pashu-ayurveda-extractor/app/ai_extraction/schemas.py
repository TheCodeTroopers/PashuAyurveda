from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator

KnowledgeCategory = Literal[
    "disease",
    "symptom",
    "medicinal_plant",
    "formulation",
    "formulation_ingredient",
    "preparation_method",
    "treatment_procedure",
    "concept_relationship",
]

EntryCategory = Literal["Fundamentals", "Disease", "Preventive Care"]
EvidenceStrength = Literal["explicit", "mentioned_without_detail"]
ProposedAction = Literal["create", "merge"]


class SegmentInput(BaseModel):
    id: str
    source_document_id: str
    ingestion_job_id: str
    segment_order: int = Field(ge=0)
    detected_heading: str = ""
    extracted_text: str = ""
    structured_extraction: dict[str, Any] = Field(default_factory=dict)
    start_page: int | None = Field(default=None, ge=1)
    end_page: int | None = Field(default=None, ge=1)


class SegmentBatchItem(BaseModel):
    role: Literal["context_only", "target"]
    segment: SegmentInput


class ExistingKnowledgeRecord(BaseModel):
    record_id: str
    source_type: Literal["published_entry", "existing_entry", "staged_entry"]
    title: str
    slug: str = ""
    sanskrit_name: str = ""
    category: EntryCategory | str = "Fundamentals"
    knowledge_category: KnowledgeCategory | None = None
    original_term: str = ""


class AIExtractionRequest(BaseModel):
    job_id: str
    source_document_id: str
    filename: str
    batch_index: int = Field(ge=0)
    total_batches: int = Field(ge=1)
    prompt_version: str
    max_proposals: int = Field(default=20, ge=1, le=100)
    segments: list[SegmentBatchItem]
    existing_term_hints: list[str] = Field(default_factory=list)


class RelatedConceptCandidate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    term: str
    category: KnowledgeCategory | None = None
    relationship_type: str = ""

    @field_validator("term")
    @classmethod
    def validate_term(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("related concept term must not be empty")
        return cleaned


class RawModelProposal(BaseModel):
    """Strict schema for a single LLM-proposed knowledge unit before evidence verification."""

    model_config = ConfigDict(extra="forbid")

    knowledge_category: KnowledgeCategory
    original_term: str
    proposed_display_term: str
    description: str
    attributes: dict[str, Any] = Field(default_factory=dict)
    related_concepts: list[RelatedConceptCandidate] = Field(default_factory=list)
    relationship_type: str | None = None
    evidence_strength: EvidenceStrength = "explicit"
    confidence_score: float = Field(default=0.5, ge=0.0, le=1.0)
    supporting_quote: str
    source_segment_id: str
    uncertainty_note: str | None = None

    @field_validator("original_term", "proposed_display_term", "description", "supporting_quote", "source_segment_id")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("field must not be empty")
        return cleaned


class AIExtractionRawResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    proposals: list[RawModelProposal] = Field(default_factory=list)
    raw_usage: dict[str, Any] = Field(default_factory=dict)


class MatchCandidate(BaseModel):
    match_source: Literal["published_entry", "existing_entry", "staged_entry"]
    record_id: str
    title: str
    slug: str = ""
    category: str
    match_type: Literal["exact_normalized", "fuzzy"]
    score: float = Field(ge=0.0, le=1.0)
    rationale: str


class ValidatedStagedProposal(BaseModel):
    source_segment_id: str
    knowledge_category: KnowledgeCategory
    original_term: str
    proposal_fingerprint: str
    proposed_title: str
    proposed_slug: str
    proposed_category: EntryCategory
    matched_entry_id: str | None = None
    proposed_action: ProposedAction
    confidence_score: float = Field(ge=0.0, le=1.0)
    extracted_payload: dict[str, Any]


class ClaimedAIJob(BaseModel):
    job_id: str
    source_document_id: str
    source_ingestion_job_id: str
    retry_count: int = 0
    max_retries: int = 3
    recovered_from_stale_lease: bool = False
    filename: str


class AIJobProcessOutcome(BaseModel):
    job_id: str
    source_document_id: str
    status: str
    proposals_created: int = 0
    batches_processed: int = 0
    provider_name: str = ""
    model_name: str = ""
    duration_ms: int = 0
    error: str | None = None
