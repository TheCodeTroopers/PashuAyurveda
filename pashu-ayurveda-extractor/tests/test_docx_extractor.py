import io
from pathlib import Path
import docx
from docx.shared import Inches
from PIL import Image
import pytest

from app.extractors.base import DocumentValidationError
from app.extractors.docx_extractor import DocxExtractor


def test_docx_headings_lists_tables_page_breaks_and_images(tmp_path: Path) -> None:
    docx_path = tmp_path / "sample.docx"
    document = docx.Document()

    document.add_heading("Introduction to Pashu Ayurveda", level=1)
    document.add_paragraph(
        "Classical Indian veterinary medicine describes doshic balance in cattle, horses, and elephants."
    )
    document.add_heading("Key Herbs", level=2)
    document.add_paragraph("Ashwagandha root powder", style="List Bullet")
    document.add_paragraph("Shatavari root powder", style="List Number")

    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Herb"
    table.cell(0, 1).text = "Indication"
    table.cell(1, 0).text = "Musta"
    table.cell(1, 1).text = "Diarrhea"

    p_break = document.add_paragraph("After Page Break Section")
    p_break.paragraph_format.page_break_before = True

    img = Image.new("RGB", (40, 40), color="green")
    img_buf = io.BytesIO()
    img.save(img_buf, format="PNG")
    img_buf.seek(0)
    document.add_picture(img_buf, width=Inches(1.0))

    document.save(str(docx_path))

    extractor = DocxExtractor()
    result = extractor.extract(docx_path, filename="sample.docx")

    assert result.page_count is None
    assert result.ocr_used is False
    blocks = result.pages[0].blocks
    assert all(b.page is None for b in blocks)

    headings = [b for b in blocks if b.type == "heading"]
    assert [(h.heading_level, h.text) for h in headings] == [
        (1, "Introduction to Pashu Ayurveda"),
        (2, "Key Herbs"),
    ]

    list_items = [b for b in blocks if b.type == "list_item"]
    assert len(list_items) == 2
    assert list_items[0].list_style == "unordered"
    assert list_items[1].list_style == "ordered"

    tables = [b for b in blocks if b.type == "table"]
    assert len(tables) == 1
    assert tables[0].rows == [["Herb", "Indication"], ["Musta", "Diarrhea"]]

    assert any(b.type == "page_break" for b in blocks)
    assert any(b.type == "image_ref" and b.image_meta for b in blocks)


def test_corrupt_docx_raises_validation_error(tmp_path: Path) -> None:
    corrupt_zip = tmp_path / "broken.docx"
    corrupt_zip.write_bytes(b"PK\x03\x04corrupted-zip-contents")

    extractor = DocxExtractor()
    with pytest.raises(DocumentValidationError) as exc_info:
        extractor.extract(corrupt_zip, filename="broken.docx")
    assert exc_info.value.code == "CORRUPT_DOCX"

    bad_sig = tmp_path / "not_docx.docx"
    bad_sig.write_bytes(b"plain text disguised as docx")
    with pytest.raises(DocumentValidationError) as exc_sig:
        extractor.extract(bad_sig, filename="not_docx.docx")
    assert exc_sig.value.code == "INVALID_DOCX_SIGNATURE"
