from app.schemas.document import ExtractedBlock, ExtractedDocument, ExtractedPage
from app.segmentation.segment_builder import build_segments_from_document


def test_pdf_segmentation_ordering_provenance_and_no_concept_hallucination() -> None:
    doc = ExtractedDocument(
        filename="compendium.pdf",
        mime_type="application/pdf",
        parser="pymupdf",
        parser_version="2.2",
        page_count=3,
        ocr_used=True,
        ocr_pages=[2],
        pages=[
            ExtractedPage(
                page_number=1,
                blocks=[
                    ExtractedBlock(type="heading", text="Introduction", page=1, heading_level=1),
                    ExtractedBlock(type="paragraph", text="Opening paragraph on page one.", page=1),
                ],
            ),
            ExtractedPage(
                page_number=2,
                ocr_used=True,
                ocr_confidence=88.2,
                blocks=[
                    ExtractedBlock(
                        type="paragraph",
                        text="Continuation scanned on page two.",
                        page=2,
                        extraction_method="ocr",
                        ocr_confidence=88.2,
                    ),
                    ExtractedBlock(type="heading", text="Treatment Table", page=2, heading_level=2),
                ],
            ),
            ExtractedPage(
                page_number=3,
                blocks=[
                    ExtractedBlock(
                        type="table",
                        text="",
                        page=3,
                        rows=[["Herb", "Dose"], ["Guduchi", "15g"]],
                    )
                ],
            ),
        ],
    )

    segments = build_segments_from_document(doc)
    assert len(segments) == 2

    s0, s1 = segments
    assert s0.segment_order == 0
    assert s0.detected_heading == "Introduction"
    assert s0.detected_concept == ""
    assert s0.start_page == 1
    assert s0.end_page == 2
    assert "Opening paragraph on page one." in s0.extracted_text
    assert "Continuation scanned on page two." in s0.extracted_text
    assert s0.structured_extraction.extraction.ocr_used is True

    assert s1.segment_order == 1
    assert s1.detected_heading == "Treatment Table"
    assert s1.detected_concept == ""
    assert s1.start_page == 2
    assert s1.end_page == 3
    assert "Herb | Dose" in s1.extracted_text
    assert "Guduchi | 15g" in s1.extracted_text


def test_docx_segmentation_preserves_null_page_references() -> None:
    doc = ExtractedDocument(
        filename="notes.docx",
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        parser="python-docx",
        parser_version="1.2.0",
        page_count=None,
        ocr_used=False,
        pages=[
            ExtractedPage(
                page_number=None,
                blocks=[
                    ExtractedBlock(type="heading", text="1. Overview", page=None, heading_level=1),
                    ExtractedBlock(type="paragraph", text="Pashu Ayurveda treats animals holistically.", page=None),
                    ExtractedBlock(type="page_break", text="", page=None),
                    ExtractedBlock(type="list_item", text="Vata balancing herbs", page=None, list_style="unordered"),
                ],
            )
        ],
    )

    segments = build_segments_from_document(doc)
    assert len(segments) == 1
    seg = segments[0]
    assert seg.start_page is None
    assert seg.end_page is None
    assert seg.detected_heading == "1. Overview"
    assert seg.detected_concept == ""
    assert "Pashu Ayurveda treats animals holistically." in seg.extracted_text
    assert "- Vata balancing herbs" in seg.extracted_text
