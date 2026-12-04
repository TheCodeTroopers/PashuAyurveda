from dataclasses import dataclass
from pathlib import Path
import pdfplumber


@dataclass
class ExtractedTableResult:
    rows: list[list[str]]
    bbox: list[float] | None = None


def extract_pdf_tables_for_page(
    file_path: Path, page_index: int
) -> list[ExtractedTableResult]:
    """Extract tables from a single 0-based PDF page index using pdfplumber."""
    tables: list[ExtractedTableResult] = []
    try:
        with pdfplumber.open(str(file_path)) as pdf:
            if page_index < 0 or page_index >= len(pdf.pages):
                return []
            page = pdf.pages[page_index]
            found_tables = page.find_tables() or []
            for tbl in found_tables:
                raw_rows = tbl.extract() or []
                cleaned_rows: list[list[str]] = []
                for row in raw_rows:
                    cleaned_row = [
                        (cell or "").strip() if cell is not None else ""
                        for cell in row
                    ]
                    if any(cell != "" for cell in cleaned_row):
                        cleaned_rows.append(cleaned_row)
                if cleaned_rows:
                    bbox = [round(float(v), 2) for v in tbl.bbox] if tbl.bbox else None
                    tables.append(ExtractedTableResult(rows=cleaned_rows, bbox=bbox))
    except Exception:
        # Table extraction must never discard native page text extracted by PyMuPDF
        return []
    return tables
