from pathlib import Path
import fitz
from PIL import Image
import pytest
from pytesseract import Output, TesseractNotFoundError

from app.extractors.base import DocumentValidationError
from app.extractors.ocr_extractor import (
    OcrFallbackExtractor,
    OcrLanguageUnavailableError,
)
from app.extractors.pdf_extractor import PdfExtractor


def test_ocr_extractor_aggregates_lines_and_confidence(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.extractors.ocr_extractor.pytesseract.get_languages",
        lambda config="": ["eng", "san"],
    )
    monkeypatch.setattr(
        "app.extractors.ocr_extractor.pytesseract.image_to_data",
        lambda _img, lang, output_type=Output.DICT: {
            "text": ["Ayurvedic", "Herb", "", "Dose"],
            "conf": ["90", "80", "-1", "70"],
            "block_num": [1, 1, 1, 1],
            "par_num": [1, 1, 1, 2],
            "line_num": [1, 1, 1, 1],
        },
    )

    ocr = OcrFallbackExtractor(languages="eng")
    result = ocr.extract_image(Image.new("RGB", (50, 50), color="white"))

    assert result.lines == ["Ayurvedic Herb", "Dose"]
    assert result.text == "Ayurvedic Herb\nDose"
    assert result.confidence == 80.0


def test_ocr_missing_language_raises_clear_error(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(
        "app.extractors.ocr_extractor.pytesseract.get_languages",
        lambda config="": ["eng"],
    )

    ocr = OcrFallbackExtractor(languages="eng+san")
    with pytest.raises(OcrLanguageUnavailableError) as exc:
        ocr.check_languages_available()
    assert "san" in exc.value.requested

    # Verify PdfExtractor surfaces OCR_LANGUAGE_UNAVAILABLE cleanly
    pdf_path = tmp_path / "scanned_lang.pdf"
    doc = fitz.open()
    doc.new_page()  # blank/low-text page triggers OCR check
    doc.save(str(pdf_path))
    doc.close()

    extractor = PdfExtractor(ocr_enabled=True, ocr_extractor=ocr)
    result = extractor.extract(pdf_path, filename="scanned_lang.pdf")
    assert result.ocr_used is False
    assert any("OCR skipped" in w and "san" in w for w in result.warnings)


def test_ocr_missing_binary_raises_runtime_error(monkeypatch) -> None:
    def _raise_missing(config=""):
        raise TesseractNotFoundError()

    monkeypatch.setattr(
        "app.extractors.ocr_extractor.pytesseract.get_languages",
        _raise_missing,
    )
    ocr = OcrFallbackExtractor(languages="eng")
    with pytest.raises(RuntimeError, match="not installed"):
        ocr.check_languages_available()


def test_ocr_failure_on_one_page_preserves_native_pages(tmp_path: Path) -> None:
    pdf_path = tmp_path / "partial_ocr_fail.pdf"
    doc = fitz.open()
    p1 = doc.new_page()
    p1.insert_text(
        (72, 72),
        "Digital veterinary text remains readable even when page two OCR encounters an error.",
        fontsize=11,
    )
    doc.new_page()  # page 2 needs OCR
    doc.save(str(pdf_path))
    doc.close()

    class _FailingOcr(OcrFallbackExtractor):
        def extract_image(self, image: Image.Image):
            raise RuntimeError("Transient tesseract page error")

    extractor = PdfExtractor(ocr_enabled=True, ocr_extractor=_FailingOcr())
    result = extractor.extract(pdf_path, filename="partial_ocr_fail.pdf")

    assert len(result.warnings) == 1
    assert "Page 2 OCR failed (native text preserved)" in result.warnings[0]
    assert "Digital veterinary text" in result.pages[0].blocks[0].text
