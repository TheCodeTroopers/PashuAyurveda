from pathlib import Path
import re
from zipfile import BadZipFile
import docx
from docx.document import Document as DocxDocumentType
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
from app.extractors.base import (
    DOCX_MIME_TYPE,
    BaseExtractor,
    DocumentValidationError,
    validate_file_signature,
)
from app.schemas.document import ExtractedBlock, ExtractedDocument, ExtractedPage

_HEADING_RE = re.compile(r"^Heading\s*(\d+)$", re.IGNORECASE)
_W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _paragraph_has_explicit_page_break(paragraph: Paragraph) -> bool:
    if paragraph.paragraph_format.page_break_before:
        return True
    for br in paragraph._element.findall(f".//{_W_NS}br"):
        if br.get(f"{_W_NS}type") == "page":
            return True
    return False


def _detect_list_style(paragraph: Paragraph) -> str | None:
    p_pr = paragraph._element.find(f"{_W_NS}pPr")
    if p_pr is not None and p_pr.find(f"{_W_NS}numPr") is not None:
        style_name = (paragraph.style.name if paragraph.style else "") or ""
        if "number" in style_name.lower() or "ordered" in style_name.lower():
            return "ordered"
        return "unordered"

    style_name = ((paragraph.style.name if paragraph.style else "") or "").lower()
    if "list number" in style_name or "numbered" in style_name:
        return "ordered"
    if "list bullet" in style_name or "list" in style_name:
        return "unordered"
    return None


def _detect_heading_level(paragraph: Paragraph) -> int | None:
    style_name = ((paragraph.style.name if paragraph.style else "") or "").strip()
    if not style_name:
        return None
    if style_name.lower() == "title":
        return 1
    if style_name.lower() == "subtitle":
        return 2
    match = _HEADING_RE.match(style_name)
    if match:
        level = int(match.group(1))
        return max(1, min(level, 6))
    return None


class DocxExtractor(BaseExtractor):
    """DOCX extractor preserving element order without inventing page numbers."""

    def extract(self, file_path: Path, *, filename: str) -> ExtractedDocument:
        validate_file_signature(file_path, DOCX_MIME_TYPE)

        try:
            doc: DocxDocumentType = docx.Document(str(file_path))
        except (BadZipFile, ValueError, KeyError, OSError) as exc:
            raise DocumentValidationError(
                f"Corrupt or unreadable DOCX file: {exc}", code="CORRUPT_DOCX"
            ) from exc
        except Exception as exc:
            raise DocumentValidationError(
                f"Unable to open DOCX file: {exc}", code="CORRUPT_DOCX"
            ) from exc

        blocks: list[ExtractedBlock] = []
        explicit_page_breaks = 0

        for child in doc.element.body.iterchildren():
            if isinstance(child, CT_P):
                para = Paragraph(child, doc)
                if _paragraph_has_explicit_page_break(para):
                    explicit_page_breaks += 1
                    blocks.append(
                        ExtractedBlock(
                            type="page_break",
                            text="",
                            page=None,
                            extraction_method="native",
                        )
                    )

                text = (para.text or "").strip()
                if not text:
                    continue

                heading_level = _detect_heading_level(para)
                if heading_level is not None:
                    blocks.append(
                        ExtractedBlock(
                            type="heading",
                            text=text,
                            page=None,
                            heading_level=heading_level,
                            extraction_method="native",
                        )
                    )
                    continue

                list_style = _detect_list_style(para)
                if list_style is not None:
                    blocks.append(
                        ExtractedBlock(
                            type="list_item",
                            text=text,
                            page=None,
                            list_style=list_style,  # type: ignore[arg-type]
                            extraction_method="native",
                        )
                    )
                    continue

                style_name = (para.style.name if para.style else "") or ""
                if style_name and style_name.lower() not in (
                    "normal",
                    "body text",
                    "no spacing",
                ):
                    blocks.append(
                        ExtractedBlock(
                            type="paragraph",
                            text=text,
                            page=None,
                            extraction_method="native",
                        )
                    )
                else:
                    blocks.append(
                        ExtractedBlock(
                            type="paragraph",
                            text=text,
                            page=None,
                            extraction_method="native",
                        )
                    )

            elif isinstance(child, CT_Tbl):
                tbl = Table(child, doc)
                rows: list[list[str]] = []
                for row in tbl.rows:
                    cleaned_cells = [
                        (cell.text or "").strip() for cell in row.cells
                    ]
                    if any(c != "" for c in cleaned_cells):
                        rows.append(cleaned_cells)
                if rows:
                    blocks.append(
                        ExtractedBlock(
                            type="table",
                            text="",
                            page=None,
                            rows=rows,
                            extraction_method="native",
                        )
                    )

        # Capture embedded image metadata without storing base64 inside JSONB
        embedded_images: list[dict[str, object]] = []
        for rel in doc.part.rels.values():
            if rel.reltype.endswith("/image"):
                part = rel.target_part
                blob = getattr(part, "blob", b"")
                img_meta = {
                    "r_id": rel.rId,
                    "filename": Path(str(getattr(part, "partname", "image"))).name,
                    "content_type": str(getattr(part, "content_type", "")),
                    "byte_size": len(blob),
                }
                embedded_images.append(img_meta)
                blocks.append(
                    ExtractedBlock(
                        type="image_ref",
                        text=f"[Embedded image: {img_meta['filename']}]",
                        page=None,
                        extraction_method="native",
                        image_meta=img_meta,
                    )
                )

        # Capture section headers and footers as metadata
        headers: list[str] = []
        footers: list[str] = []
        for sec in doc.sections:
            h_text = "\n".join(
                p.text.strip() for p in sec.header.paragraphs if p.text.strip()
            )
            f_text = "\n".join(
                p.text.strip() for p in sec.footer.paragraphs if p.text.strip()
            )
            if h_text and h_text not in headers:
                headers.append(h_text)
            if f_text and f_text not in footers:
                footers.append(f_text)

        core = doc.core_properties
        doc_metadata = {
            k: str(v)
            for k, v in {
                "title": core.title,
                "author": core.author,
                "subject": core.subject,
                "created": core.created.isoformat() if core.created else None,
                "modified": core.modified.isoformat() if core.modified else None,
            }.items()
            if v
        }
        if headers:
            doc_metadata["headers"] = headers
        if footers:
            doc_metadata["footers"] = footers
        if embedded_images:
            doc_metadata["embedded_image_count"] = len(embedded_images)
        if explicit_page_breaks > 0:
            doc_metadata["explicit_page_breaks"] = explicit_page_breaks

        return ExtractedDocument(
            filename=filename,
            mime_type=DOCX_MIME_TYPE,
            parser="python-docx",
            parser_version=getattr(docx, "__version__", "unknown"),
            page_count=None,  # DOCX pagination is renderer-dependent
            metadata=doc_metadata,
            pages=[
                ExtractedPage(
                    page_number=None,
                    blocks=blocks,
                    ocr_used=False,
                )
            ],
            warnings=[],
            ocr_used=False,
            ocr_pages=[],
        )
