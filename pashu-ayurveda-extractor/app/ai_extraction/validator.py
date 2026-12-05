import hashlib
import html
import json
import re
from typing import Any

from pydantic import ValidationError

from app.ai_extraction.matcher import (
    find_conservative_matches,
    map_knowledge_to_entry_category,
    normalize_term,
)
from app.ai_extraction.provider import MalformedModelOutputError
from app.ai_extraction.schemas import (
    AIExtractionRawResponse,
    AIExtractionRequest,
    ExistingKnowledgeRecord,
    RawModelProposal,
    SegmentInput,
    ValidatedStagedProposal,
)

_INJECTION_PATTERNS = (
    "ignore previous instructions",
    "ignore all previous",
    "disregard instructions",
    "system prompt",
    "auto-publish",
    "auto publish",
)


def _strip_json_fences(raw_text: str) -> str:
    text = raw_text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _normalize_whitespace_and_quotes(value: str) -> str:
    replaced = (
        value.replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2018", "'")
        .replace("\u2019", "'")
        .replace("\u2014", "-")
        .replace("\u2013", "-")
    )
    return re.sub(r"\s+", " ", replaced).strip().lower()


def _is_quote_grounded_in_segment(quote: str, segment_text: str) -> bool:
    norm_quote = _normalize_whitespace_and_quotes(quote)
    if len(norm_quote) < 8:
        return False
    norm_seg = _normalize_whitespace_and_quotes(segment_text)
    if norm_quote in norm_seg:
        return True
    # Fallback strip punctuation variance while maintaining contiguous word sequence
    words_quote = re.sub(r"[^a-z0-9\s]+", " ", norm_quote)
    words_quote = re.sub(r"\s+", " ", words_quote).strip()
    words_seg = re.sub(r"[^a-z0-9\s]+", " ", norm_seg)
    words_seg = re.sub(r"\s+", " ", words_seg).strip()
    return len(words_quote) >= 8 and words_quote in words_seg


def _slugify(value: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9]+", "-", value.lower()).strip("-")
    return base[:90] or "staged-proposal"


def _contains_injection_artifact(proposal: RawModelProposal) -> bool:
    combined = " ".join(
        [
            proposal.original_term,
            proposal.proposed_display_term,
            proposal.description,
        ]
    ).lower()
    return any(pat in combined for pat in _INJECTION_PATTERNS)


def _build_fingerprint(
    *,
    source_document_id: str,
    source_segment_id: str,
    proposal: RawModelProposal,
) -> str:
    rel_key = normalize_term(proposal.relationship_type or "")
    raw_key = "|".join(
        [
            source_document_id,
            source_segment_id,
            proposal.knowledge_category,
            normalize_term(proposal.original_term),
            rel_key,
        ]
    )
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()[:40]


def validate_and_transform_batch_output(
    *,
    raw_text: str,
    request: AIExtractionRequest,
    existing_records: list[ExistingKnowledgeRecord],
    provider_name: str,
    model_name: str,
    fuzzy_threshold: float = 0.84,
    suggest_merge_threshold: float = 0.88,
) -> tuple[list[ValidatedStagedProposal], dict[str, int]]:
    """
    Strictly parse, verify evidence grounding, bind DB segment provenance, match
    against existing knowledge, and transform proposals into StagedEntry rows.
    """
    cleaned = _strip_json_fences(raw_text)
    try:
        loaded: Any = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise MalformedModelOutputError(
            f"LLM returned invalid JSON: {exc.msg}"
        ) from exc

    if not isinstance(loaded, dict):
        raise MalformedModelOutputError("LLM output root must be a JSON object.")

    try:
        parsed = AIExtractionRawResponse.model_validate(loaded)
    except ValidationError as exc:
        raise MalformedModelOutputError(
            f"LLM JSON failed strict schema validation: {exc.errors()[0].get('msg', 'validation error')}"
        ) from exc

    target_segments: dict[str, SegmentInput] = {
        item.segment.id: item.segment
        for item in request.segments
        if item.role == "target"
    }

    stats = {
        "raw_count": len(parsed.proposals),
        "accepted_count": 0,
        "rejected_missing_segment": 0,
        "rejected_ungrounded_quote": 0,
        "rejected_injection_artifact": 0,
    }

    validated: list[ValidatedStagedProposal] = []
    for raw_prop in parsed.proposals[: request.max_proposals]:
        segment = target_segments.get(raw_prop.source_segment_id)
        if segment is None:
            stats["rejected_missing_segment"] += 1
            continue

        if _contains_injection_artifact(raw_prop):
            stats["rejected_injection_artifact"] += 1
            continue

        if not _is_quote_grounded_in_segment(
            raw_prop.supporting_quote, segment.extracted_text
        ):
            stats["rejected_ungrounded_quote"] += 1
            continue

        entry_category = map_knowledge_to_entry_category(
            raw_prop.knowledge_category, description=raw_prop.description
        )
        matched_entry_id, proposed_action, candidates = find_conservative_matches(
            original_term=raw_prop.original_term,
            proposed_display_term=raw_prop.proposed_display_term,
            knowledge_category=raw_prop.knowledge_category,
            existing_records=existing_records,
            fuzzy_threshold=fuzzy_threshold,
            suggest_merge_threshold=suggest_merge_threshold,
        )

        # Build Stage 2 StagedEntryPayload-compatible JSON + rich Stage 5A evidence
        page_numbers = (
            list(range(segment.start_page, (segment.end_page or segment.start_page) + 1))
            if segment.start_page is not None
            else None
        )
        page_range_label = (
            f"p. {segment.start_page}"
            if segment.start_page is not None and (segment.end_page is None or segment.end_page == segment.start_page)
            else (
                f"pp. {segment.start_page}-{segment.end_page}"
                if segment.start_page is not None and segment.end_page is not None
                else None
            )
        )

        safe_desc = html.escape(raw_prop.description)
        safe_quote = html.escape(raw_prop.supporting_quote)
        species_tags = raw_prop.attributes.get("species")
        dosha_tags = raw_prop.attributes.get("dosha_involvement")

        source_ref: dict[str, Any] = {
            "source_document_id": segment.source_document_id,
            "document_title": request.filename,
            "excerpt": raw_prop.supporting_quote,
        }
        if page_numbers is not None:
            source_ref["page_numbers"] = page_numbers
        if page_range_label is not None:
            source_ref["page_range"] = page_range_label

        extracted_payload: dict[str, Any] = {
            "schema_version": 2,
            # Compatibility fields matching Stage 2 StagedEntryPayload
            "sanskrit_name": (
                raw_prop.original_term
                if raw_prop.original_term != raw_prop.proposed_display_term
                else ""
            ),
            "summary": raw_prop.description,
            "dosha_tags": [str(x) for x in dosha_tags] if isinstance(dosha_tags, list) else [],
            "species_tags": [str(x) for x in species_tags] if isinstance(species_tags, list) else [],
            "sections": [
                {
                    "title": f"Extracted Proposal ({raw_prop.knowledge_category.replace('_', ' ')})",
                    "html": f"<p>{safe_desc}</p><blockquote>{safe_quote}</blockquote>",
                    "sources": [source_ref],
                }
            ],
            "images": [],
            "source_segment_ids": [segment.id],
            # Stage 5A rich clinical-informatics contract
            "knowledge_category": raw_prop.knowledge_category,
            "original_term": raw_prop.original_term,
            "proposed_display_term": raw_prop.proposed_display_term,
            "description": raw_prop.description,
            "attributes": raw_prop.attributes,
            "related_concepts": [rc.model_dump() for rc in raw_prop.related_concepts],
            "relationship_type": raw_prop.relationship_type,
            "evidence_strength": raw_prop.evidence_strength,
            "uncertainty_note": raw_prop.uncertainty_note,
            "confidence_disclaimer": "Model-assisted extraction confidence; requires human clinical review and never constitutes medical validation.",
            "evidence": {
                "supporting_quote": raw_prop.supporting_quote,
                "source_document_id": segment.source_document_id,
                "source_segment_id": segment.id,
                "segment_order": segment.segment_order,
                "heading": segment.detected_heading,
                "start_page": segment.start_page,
                "end_page": segment.end_page,
                "page_range_label": page_range_label,
                "segment_extraction_metadata": (segment.structured_extraction or {}).get("extraction", {}),
            },
            "match_suggestions": [c.model_dump() for c in candidates],
            "extraction_metadata": {
                "provider_name": provider_name,
                "model_name": model_name,
                "prompt_version": request.prompt_version,
                "batch_index": request.batch_index,
            },
        }

        fingerprint = _build_fingerprint(
            source_document_id=segment.source_document_id,
            source_segment_id=segment.id,
            proposal=raw_prop,
        )

        validated.append(
            ValidatedStagedProposal(
                source_segment_id=segment.id,
                knowledge_category=raw_prop.knowledge_category,
                original_term=raw_prop.original_term,
                proposal_fingerprint=fingerprint,
                proposed_title=raw_prop.proposed_display_term[:200],
                proposed_slug=_slugify(raw_prop.proposed_display_term),
                proposed_category=entry_category,
                matched_entry_id=matched_entry_id,
                proposed_action=proposed_action,
                confidence_score=round(raw_prop.confidence_score, 3),
                extracted_payload=extracted_payload,
            )
        )
        stats["accepted_count"] += 1

    return validated, stats
