import io
from pathlib import Path
import fitz
from PIL import Image, ImageDraw
import pytest

from app.extractors.base import DocumentValidationError
from app.extractors.ocr_extractor import OcrFallbackExtractor, OcrPageResult
from app.extractors.pdf_extractor import PdfExtractor, is_low_text_quality


class _StubOcrExtractor(OcrFallbackExtractor):
    def __init__(self, responses: list[OcrPageResult] | None = None, fail: bool = False) -> None:
        super().__init__(languages="eng", dpi=150)
        self.calls = 0
        self.responses = responses or [
            OcrPageResult(
                text="Scanned Ayurvedic Treatment Protocol\nGive Guduchi decoction orally.",
                confidence=91.5,
                lines=["Scanned Ayurvedic Treatment Protocol", "Give Guduchi decoction orally."],
            )
        ]
        self.fail = fail

    def extract_image(self, image: Image.Image) -> OcrPageResult:
        self.calls += 1
        if self.fail:
            raise RuntimeError("Simulated OCR crash")
        idx = min(self.calls - 1, len(self.responses) - 1)
        return self.responses[idx]


def _make_scanned_png_bytes(label: str = "SCANNED") -> bytes:
    img = Image.new("RGB", (400, 200), color="white")
    draw = ImageDraw.Draw(img)
    draw.text((20, 40), label, fill="black")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_digital_multipage_pdf_headings_and_paragraphs(tmp_path: Path) -> None:
    pdf_path = tmp_path / "digital.pdf"
    doc = fitz.open()

    p1 = doc.new_page()
    p1.insert_text((72, 72), "CHAPTER 1: BOVINE DIGESTIVE CARE", fontsize=18)
    p1.insert_text(
        (72, 110),
        "Triphala churna supports healthy ruminal motility and balances Vata in cattle.",
        fontsize=11,
    )

    p2 = doc.new_page()
    p2.insert_text((72, 72), "Dosage Schedule", fontsize=15)
    p2.insert_text(
        (72, 110),
        "Administer 30 grams mixed with lukewarm water twice daily after feeding.",
        fontsize=11,
    )
    doc.save(str(pdf_path))
    doc.close()

    ocr_stub = _StubOcrExtractor()
    extractor = PdfExtractor(ocr_enabled=True, ocr_extractor=ocr_stub)
    result = extractor.extract(pdf_path, filename="digital.pdf")

    assert result.page_count == 2
    assert result.ocr_used is False
    assert ocr_stub.calls == 0
    assert result.pages[0].page_number == 1
    assert result.pages[1].page_number == 2
    assert any(b.type == "heading" and "CHAPTER 1" in b.text for b in result.pages[0].blocks)
    assert any("Triphala churna" in b.text for b in result.pages[0].blocks)
    assert any("30 grams" in b.text for b in result.pages[1].blocks)


def test_pdf_table_extraction(tmp_path: Path) -> None:
    pdf_path = tmp_path / "table_doc.pdf"
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 40), "Formulation Dosage Table", fontsize=14)

    # Draw a crisp 3x2 grid for pdfplumber's line-based table detector
    x_cols = [50, 220, 420]
    y_rows = [70, 100, 130, 160]
    for y in y_rows:
        page.draw_line((x_cols[0], y), (x_cols[-1], y))
    for x in x_cols:
        page.draw_line((x, y_rows[0]), (x, y_rows[-1]))

    page.insert_text((60, 90), "Herb", fontsize=10)
    page.insert_text((230, 90), "Dose", fontsize=10)
    page.insert_text((60, 120), "Haritaki", fontsize=10)
    page.insert_text((230, 120), "25 g", fontsize=10)
    page.insert_text((60, 150), "Amalaki", fontsize=10)
    page.insert_text((230, 150), "20 g", fontsize=10)

    doc.save(str(pdf_path))
    doc.close()

    extractor = PdfExtractor(ocr_enabled=False)
    result = extractor.extract(pdf_path, filename="table_doc.pdf")

    table_blocks = [b for b in result.pages[0].blocks if b.type == "table"]
    assert len(table_blocks) == 1
    assert table_blocks[0].rows[0] == ["Herb", "Dose"]
    assert ["Haritaki", "25 g"] in table_blocks[0].rows


def test_scanned_pdf_triggers_ocr_fallback(tmp_path: Path) -> None:
    pdf_path = tmp_path / "scanned.pdf"
    doc = fitz.open()
    page = doc.new_page()
    page.insert_image(fitz.Rect(20, 20, 500, 300), stream=_make_scanned_png_bytes())
    doc.save(str(pdf_path))
    doc.close()

    ocr_stub = _StubOcrExtractor()
    extractor = PdfExtractor(ocr_enabled=True, ocr_extractor=ocr_stub)
    result = extractor.extract(pdf_path, filename="scanned.pdf")

    assert ocr_stub.calls == 1
    assert result.ocr_used is True
    assert result.pages[0].ocr_used is True
    assert result.pages[0].ocr_confidence == 91.5
    assert "Guduchi" in result.pages[0].blocks[0].text


def test_mixed_digital_and_scanned_pdf_runs_ocr_only_where_needed(tmp_path: Path) -> None:
    pdf_path = tmp_path / "mixed.pdf"
    doc = fitz.open()

    digital_page = doc.new_page()
    digital_page.insert_text(
        (72, 72),
        "Digital Ayurveda Veterinary Text: Neem bark decoction is used externally for wound cleansing in bovines.",
        fontsize=11,
    )

    scanned_page = doc.new_page()
    scanned_page.insert_image(fitz.Rect(20, 20, 500, 300), stream=_make_scanned_png_bytes())

    doc.save(str(pdf_path))
    doc.close()

    ocr_stub = _StubOcrExtractor()
    extractor = PdfExtractor(ocr_enabled=True, ocr_extractor=ocr_stub)
    result = extractor.extract(pdf_path, filename="mixed.pdf")

    assert ocr_stub.calls == 1
    assert result.pages[0].ocr_used is False
    assert result.pages[1].ocr_used is True
    assert "Neem bark" in result.pages[0].blocks[0].text
    assert "Guduchi" in result.pages[1].blocks[0].text


def test_corrupt_and_invalid_signature_pdf_raise_validation_error(tmp_path: Path) -> None:
    bad_sig = tmp_path / "not_a_pdf.pdf"
    bad_sig.write_bytes(b"NOT A PDF HEADER")
    extractor = PdfExtractor(ocr_enabled=False)

    with pytest.raises(DocumentValidationError) as exc1:
        extractor.extract(bad_sig, filename="not_a_pdf.pdf")
    assert exc1.value.code == "INVALID_PDF_SIGNATURE"

    corrupt_pdf = tmp_path / "corrupt.pdf"
    corrupt_pdf.write_bytes(b"%PDF-1.4\n%%corrupted-binary-stream")
    with pytest.raises(DocumentValidationError) as exc2:
        extractor.extract(corrupt_pdf, filename="corrupt.pdf")
    assert exc2.value.code == "CORRUPT_PDF"


def test_empty_blank_pdf_returns_no_blocks_without_crashing(tmp_path: Path) -> None:
    empty_pdf = tmp_path / "blank.pdf"
    doc = fitz.open()
    doc.new_page()
    doc.save(str(empty_pdf))
    doc.close()

    extractor = PdfExtractor(ocr_enabled=False)
    result = extractor.extract(empty_pdf, filename="blank.pdf")
    assert result.page_count == 1
    assert result.pages[0].blocks == []


def test_low_text_quality_heuristic() -> None:
    assert is_low_text_quality("short") is True
    assert is_low_text_quality("This is a complete veterinary clinical paragraph with clear ASCII characters.") is False
    assert is_low_text_quality("\ufffd" * 50) is True
