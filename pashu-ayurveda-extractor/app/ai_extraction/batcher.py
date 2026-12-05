from app.ai_extraction.schemas import SegmentBatchItem, SegmentInput


def is_meaningful_segment(segment: SegmentInput) -> bool:
    """Return True if the segment contains substantive non-punctuation text."""
    text = (segment.extracted_text or "").strip()
    if len(text) < 3:
        return False
    return any(ch.isalnum() for ch in text)


def build_segment_batches(
    segments: list[SegmentInput],
    *,
    max_segments: int = 4,
    max_chars: int = 9000,
    overlap_segments: int = 1,
) -> list[list[SegmentBatchItem]]:
    """
    Partition ordered document segments into bounded batches with optional read-only
    context overlap so large documents are never sent in a single unbounded prompt.
    Each meaningful segment appears as `role='target'` in exactly one batch.
    """
    ordered = sorted(
        (seg for seg in segments if is_meaningful_segment(seg)),
        key=lambda s: s.segment_order,
    )
    if not ordered:
        return []

    batches: list[list[SegmentBatchItem]] = []
    idx = 0
    n = len(ordered)

    while idx < n:
        target_slice: list[SegmentInput] = []
        char_budget = 0

        while idx < n and len(target_slice) < max_segments:
            seg = ordered[idx]
            seg_len = len(seg.extracted_text) + len(seg.detected_heading)
            if target_slice and char_budget + seg_len > max_chars:
                break
            target_slice.append(seg)
            char_budget += seg_len
            idx += 1

        start_idx = idx - len(target_slice)
        context_start = max(0, start_idx - overlap_segments)
        batch_items: list[SegmentBatchItem] = [
            SegmentBatchItem(role="context_only", segment=ordered[c])
            for c in range(context_start, start_idx)
        ]
        batch_items.extend(
            SegmentBatchItem(role="target", segment=seg) for seg in target_slice
        )
        batches.append(batch_items)

    return batches
