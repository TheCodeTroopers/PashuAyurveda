from app.schemas.document import ExtractedBlock, ExtractedDocument
from app.schemas.segment import (
    DocumentSegmentInsert,
    ExtractionProvenanceJson,
    SegmentBlockJson,
    StructuredExtractionPayload,
)
from app.segmentation.heading_detector import detect_heading_candidate
from app.segmentation.normalizer import (
    clean_whitespace_only,
    render_blocks_as_plain_text,
)


def _block_to_json(blk: ExtractedBlock) -> SegmentBlockJson:
    return SegmentBlockJson(
        type=blk.type,
        text=clean_whitespace_only(blk.text) if blk.text else None,
        page=blk.page,
        heading_level=blk.heading_level,
        list_style=blk.list_style,
        rows=blk.rows,
        bbox=blk.bbox,
        extraction_method=blk.extraction_method,
        ocr_confidence=blk.ocr_confidence,
        image_meta=blk.image_meta,
    )


def build_segments_from_document(
    doc: ExtractedDocument,
    *,
    max_chars_per_segment: int = 6000,
    max_blocks_per_segment: int = 40,
) -> list[DocumentSegmentInsert]:
    """Split an extracted document into deterministic, ordered structural segments."""
    all_blocks: list[ExtractedBlock] = []
    for page in doc.pages:
        all_blocks.extend(page.blocks)

    if not all_blocks:
        return []

    raw_groups: list[dict] = []
    current_heading = ""
    current_level: int | None = None
    current_blocks: list[ExtractedBlock] = []
    current_char_count = 0

    def flush_group(segment_type: str = "section") -> None:
        nonlocal current_blocks, current_char_count
        if not current_blocks:
            return
        has_meaningful = any(
            b.type != "page_break"
            and (
                bool(b.text.strip())
                or bool(b.rows)
                or b.type == "image_ref"
            )
            for b in current_blocks
        )
        if has_meaningful:
            raw_groups.append(
                {
                    "heading": current_heading,
                    "heading_level": current_level,
                    "segment_type": segment_type,
                    "blocks": current_blocks,
                }
            )
        current_blocks = []
        current_char_count = 0

    for blk in all_blocks:
        is_heading, level = detect_heading_candidate(blk)

        if is_heading:
            flush_group("section" if current_heading else "front_matter")
            current_heading = clean_whitespace_only(blk.text)
            current_level = level
            promoted = blk.model_copy(
                update={"type": "heading", "heading_level": level}
            )
            current_blocks = [promoted]
            current_char_count = len(current_heading)
            continue

        blk_chars = len(blk.text or "") + (
            sum(len(" ".join(r)) for r in blk.rows) if blk.rows else 0
        )

        # Split overly long unheaded sections cleanly at block/page boundaries
        if (
            current_blocks
            and (
                current_char_count + blk_chars > max_chars_per_segment
                or len(current_blocks) >= max_blocks_per_segment
            )
            and blk.type != "table"
        ):
            flush_group("section" if current_heading else "generic")

        current_blocks.append(blk)
        current_char_count += blk_chars

    flush_group("section" if current_heading else "generic")

    segments_out: list[DocumentSegmentInsert] = []
    for order_idx, grp in enumerate(raw_groups):
        grp_blocks: list[ExtractedBlock] = grp["blocks"]
        pages_present = sorted(
            {b.page for b in grp_blocks if isinstance(b.page, int) and b.page >= 1}
        )
        start_page = pages_present[0] if pages_present else None
        end_page = pages_present[-1] if pages_present else None

        ocr_pages_in_seg = sorted(
            {
                b.page
                for b in grp_blocks
                if b.extraction_method == "ocr" and isinstance(b.page, int)
            }
        )
        ocr_used_in_seg = any(b.extraction_method == "ocr" for b in grp_blocks)

        plain_text = render_blocks_as_plain_text(grp_blocks)
        if not plain_text and not any(b.rows for b in grp_blocks):
            continue

        heading_str: str = grp["heading"]
        seg_type = grp["segment_type"]
        if (
            len(grp_blocks) == 1
            and grp_blocks[0].type == "table"
            and not heading_str
        ):
            seg_type = "table"

        payload = StructuredExtractionPayload(
            schema_version=1,
            segment_type=seg_type,
            heading=heading_str,
            heading_level=grp["heading_level"],
            blocks=[_block_to_json(b) for b in grp_blocks],
            extraction=ExtractionProvenanceJson(
                parser=doc.parser,
                parser_version=doc.parser_version,
                ocr_used=ocr_used_in_seg,
                ocr_pages=ocr_pages_in_seg,
            ),
        )

        segments_out.append(
            DocumentSegmentInsert(
                segment_order=order_idx,
                detected_heading=heading_str,
                extracted_text=plain_text,
                structured_extraction=payload,
                start_page=start_page,
                end_page=end_page,
                detected_concept="",  # Concept classification reserved for later stages
                metadata={
                    "block_count": len(grp_blocks),
                    "has_tables": any(b.type == "table" for b in grp_blocks),
                    "has_images": any(b.type == "image_ref" for b in grp_blocks),
                    "ocr_used": ocr_used_in_seg,
                    "parser": doc.parser,
                },
            )
        )

    return segments_out
