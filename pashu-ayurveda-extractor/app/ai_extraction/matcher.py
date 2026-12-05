from difflib import SequenceMatcher
import re
import unicodedata

from app.ai_extraction.schemas import (
    EntryCategory,
    ExistingKnowledgeRecord,
    KnowledgeCategory,
    MatchCandidate,
    ProposedAction,
)

CATEGORY_DEFAULT_ENTRY_MAP: dict[KnowledgeCategory, EntryCategory] = {
    "disease": "Disease",
    "symptom": "Disease",
    "medicinal_plant": "Fundamentals",
    "formulation": "Fundamentals",
    "formulation_ingredient": "Fundamentals",
    "preparation_method": "Fundamentals",
    "treatment_procedure": "Disease",
    "concept_relationship": "Fundamentals",
}

COMPATIBLE_ENTRY_CATEGORIES: dict[KnowledgeCategory, set[str]] = {
    "disease": {"Disease", "Fundamentals"},
    "symptom": {"Disease", "Fundamentals"},
    "medicinal_plant": {"Fundamentals", "Preventive Care", "Disease"},
    "formulation": {"Fundamentals", "Preventive Care", "Disease"},
    "formulation_ingredient": {"Fundamentals", "Preventive Care", "Disease"},
    "preparation_method": {"Fundamentals", "Preventive Care", "Disease"},
    "treatment_procedure": {"Disease", "Preventive Care", "Fundamentals"},
    "concept_relationship": {"Disease", "Preventive Care", "Fundamentals"},
}


def map_knowledge_to_entry_category(
    knowledge_category: KnowledgeCategory,
    *,
    description: str = "",
) -> EntryCategory:
    if knowledge_category == "treatment_procedure":
        lowered = description.lower()
        if any(
            kw in lowered
            for kw in ("prevent", "prophyla", "hygiene", "biosecurity", "seasonal care")
        ):
            return "Preventive Care"
    return CATEGORY_DEFAULT_ENTRY_MAP[knowledge_category]


def normalize_term(value: str) -> str:
    """Comparison-only normalization (never modifies preserved original_term)."""
    decomposed = unicodedata.normalize("NFKD", value or "")
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^a-zA-Z0-9]+", " ", ascii_only.lower()).strip()
    return re.sub(r"\s+", " ", cleaned)


def _extract_comparable_terms(record: ExistingKnowledgeRecord) -> list[str]:
    candidates: list[str] = []
    if record.title:
        candidates.append(record.title)
    if record.original_term:
        candidates.append(record.original_term)
    if record.slug:
        candidates.append(record.slug.replace("-", " "))
    if record.sanskrit_name:
        candidates.append(record.sanskrit_name)
        for part in re.split(r"[·•/,;|()]+", record.sanskrit_name):
            stripped = part.strip()
            if stripped:
                candidates.append(stripped)
    seen: set[str] = set()
    normalized: list[str] = []
    for cand in candidates:
        norm = normalize_term(cand)
        if len(norm) >= 3 and norm not in seen:
            seen.add(norm)
            normalized.append(norm)
    return normalized


def find_conservative_matches(
    *,
    original_term: str,
    proposed_display_term: str,
    knowledge_category: KnowledgeCategory,
    existing_records: list[ExistingKnowledgeRecord],
    fuzzy_threshold: float = 0.84,
    suggest_merge_threshold: float = 0.88,
    max_candidates: int = 5,
) -> tuple[str | None, ProposedAction, list[MatchCandidate]]:
    """
    Match proposed terms against published/existing entries and staged entries.
    Always advisory — never auto-merges or rejects a proposal.
    """
    query_terms = [
        normalize_term(original_term),
        normalize_term(proposed_display_term),
    ]
    query_terms = [q for i, q in enumerate(query_terms) if len(q) >= 3 and q not in query_terms[:i]]
    if not query_terms:
        return None, "create", []

    compatible_cats = COMPATIBLE_ENTRY_CATEGORIES[knowledge_category]
    candidates: list[MatchCandidate] = []

    for rec in existing_records:
        if rec.category and rec.category not in compatible_cats:
            continue

        # For staged_entries, also require compatible granular knowledge_category when set
        if (
            rec.source_type == "staged_entry"
            and rec.knowledge_category is not None
            and rec.knowledge_category != knowledge_category
        ):
            continue

        comparable = _extract_comparable_terms(rec)
        best_score = 0.0
        best_type: str | None = None
        best_term = ""

        for q in query_terms:
            for comp in comparable:
                if q == comp:
                    best_score = 1.0
                    best_type = "exact_normalized"
                    best_term = comp
                    break
                if len(q) >= 4 and len(comp) >= 4:
                    ratio = SequenceMatcher(None, q, comp).ratio()
                    if ratio >= fuzzy_threshold and ratio > best_score:
                        best_score = round(ratio, 3)
                        best_type = "fuzzy"
                        best_term = comp
            if best_type == "exact_normalized":
                break

        if best_type is not None:
            rationale = (
                f"Exact normalized term match against '{best_term}' ({rec.category})."
                if best_type == "exact_normalized"
                else f"Conservative fuzzy match (similarity={best_score:.3f}) against '{best_term}' ({rec.category})."
            )
            candidates.append(
                MatchCandidate(
                    match_source=rec.source_type,
                    record_id=rec.record_id,
                    title=rec.title,
                    slug=rec.slug,
                    category=str(rec.category),
                    match_type=best_type,  # type: ignore[arg-type]
                    score=best_score,
                    rationale=rationale,
                )
            )

    # Sort published/existing entries ahead of staged suggestions, then highest score
    source_rank = {"published_entry": 0, "existing_entry": 1, "staged_entry": 2}
    candidates.sort(key=lambda c: (source_rank[c.match_source], -c.score, c.title))
    top_candidates = candidates[:max_candidates]

    # Set matched_entry_id / proposed_action='merge' only for high-confidence entries table matches
    top_entry_match = next(
        (
            c
            for c in top_candidates
            if c.match_source in {"published_entry", "existing_entry"}
            and c.score >= suggest_merge_threshold
        ),
        None,
    )
    if top_entry_match is not None:
        return top_entry_match.record_id, "merge", top_candidates

    return None, "create", top_candidates
