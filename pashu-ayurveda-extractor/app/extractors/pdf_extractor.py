import io
from pathlib import Path
import statistics
import fitz  # PyMuPDF
from PIL import Image
from app.extractors.base import (
    PDF_MIME_TYPE,
    BaseExtractor,
    DocumentValidationError,
    validate_file_signature,
)
from app.extractors.ocr_extractor import (
    OcrFallbackExtractor,
    OcrLanguageUnavailableError,
)
from app.extractors.table_extractor import extract_pdf_tables_for_page
from app.schemas.document import ExtractedBlock, ExtractedDocument, ExtractedPage


def _bbox_inside_any(
    block_bbox: list[float] | None, table_bboxes: list[list[float] | None]
) -> bool:
    if not block_bbox or len(block_bbox) != 4:
        return False
    bx0, by0, bx1, by1 = block_bbox
    cx = (bx0 + bx1) / 2.0
    cy = (by0 + by1) / 2.0
    for tb in table_bboxes:
        if not tb or len(tb) != 4:
            continue
        tx0, ty0, tx1, ty1 = tb
        if tx0 - 4 <= cx <= tx1 + 4 and ty0 - 4 <= cy <= ty1 + 4:
            return True
    return False


def is_low_text_quality(
    text: str, *, min_chars: int = 40, min_printable_ratio: float = 0.75
) -> bool:
    stripped = "".join(ch for ch in text if not ch.isspace())
    if len(stripped) < min_chars:
        return True
    printable = sum(1 for ch in stripped if ch.isprintable() and ch != "\ufffd")
    ratio = printable / max(1, len(stripped))
    return ratio < min_printable_ratio


class PdfExtractor(BaseExtractor):
    def __init__(
        self,
        *,
        ocr_enabled: bool = True,
        ocr_languages: str = "eng",
        ocr_min_chars: int = 40,
        ocr_min_printable_ratio: float = 0.75,
        ocr_dpi: int = 220,
        ocr_extractor: OcrFallbackExtractor | None = None,
        table_extractor_fn=extract_pdf_tables_for_page,
    ) -> None:
        self.ocr_enabled = ocr_enabled
        self.ocr_min_chars = ocr_min_chars
        self.ocr_min_printable_ratio = ocr_min_printable_ratio
        self.ocr_dpi = ocr_dpi
        self.ocr_extractor = ocr_extractor or OcrFallbackExtractor(
            languages=ocr_languages, dpi=ocr_dpi
        )
        self.table_extractor_fn = table_extractor_fn

    def extract(self, file_path: Path, *, filename: str) -> ExtractedDocument:
        validate_file_signature(file_path, PDF_MIME_TYPE)

        try:
            doc = fitz.open(str(file_path))
        except Exception as exc:
            raise DocumentValidationError(
                f"Corrupt or unreadable PDF file: {exc}", code="CORRUPT_PDF"
            ) from exc

        try:
            if doc.is_encrypted:
                raise DocumentValidationError(
                    "Encrypted/password-protected PDFs are not supported.",
                    code="ENCRYPTED_PDF",
                )

            page_count = doc.page_count
            if page_count == 0:
                raise DocumentValidationError(
                    "PDF document contains 0 pages.", code="EMPTY_PDF"
                )

            # First pass: collect span sizes to calibrate heading heuristic
            all_font_sizes: list[float] = []
            raw_page_dicts: list[dict] = []
            for page_idx in range(page_count):
                page = doc.load_page(page_idx)
                page_dict = page.get_text("dict")
                raw_page_dicts.append(page_dict)
                for blk in page_dict.get("blocks", []):
                    if blk.get("type") != 0:
                        continue
                    for line in blk.get("lines", []):
                        for span in line.get("spans", []):
                            size = span.get("size")
                            text_val = (span.get("text") or "").strip()
                            if size and text_val:
                                all_font_sizes.append(float(size))

            body_font_size = (
                statistics.median(all_font_sizes) if all_font_sizes else 11.0
            )

            pages_out: list[ExtractedPage] = []
            warnings_out: list[str] = []
            ocr_pages: list[int] = []

            for page_idx in range(page_count):
                page_num = page_idx + 1
                page = doc.load_page(page_idx)
                page_dict = raw_page_dicts[page_idx]
                page_warnings: list[str] = []

                extracted_tables = self.table_extractor_fn(file_path, page_idx)
                table_bboxes = [t.bbox for t in extracted_tables]

                native_blocks: list[ExtractedBlock] = []
                native_text_parts: list[str] = []

                for blk in page_dict.get("blocks", []):
                    if blk.get("type") != 0:
                        continue
                    bbox = (
                        [round(float(v), 2) for v in blk["bbox"]]
                        if blk.get("bbox")
                        else None
                    )
                    line_texts: list[str] = []
                    span_sizes: list[float] = []
                    bold_chars = 0
                    total_chars = 0

                    for line in blk.get("lines", []):
                        span_strs: list[str] = []
                        for span in line.get("spans", []):
                            st = span.get("text") or ""
                            if st:
                                span_strs.append(st)
                            cleaned_len = len(st.strip())
                            if cleaned_len > 0:
                                total_chars += cleaned_len
                                flags = int(span.get("flags") or 0)
                                is_bold = bool(flags & 16) or (
                                    "bold" in str(span.get("font") or "").lower()
                                )
                                if is_bold:
                                    bold_chars += cleaned_len
                                if span.get("size"):
                                    span_sizes.append(float(span["size"]))
                        joined_line = "".join(span_strs).strip()
                        if joined_line:
                            line_texts.append(joined_line)

                    block_text = "\n".join(line_texts).strip()
                    if not block_text:
                        continue
                    native_text_parts.append(block_text)

                    # Avoid duplicating text already inside an extracted table
                    if _bbox_inside_any(bbox, table_bboxes):
                        continue

                    max_size = max(span_sizes) if span_sizes else body_font_size
                    is_mostly_bold = total_chars > 0 and (bold_chars / total_chars) >= 0.7
                    is_short = len(block_text) <= 120 and len(line_texts) <= 3

                    if max_size >= body_font_size * 1.45 and is_short:
                        native_blocks.append(
                            ExtractedBlock(
                                type="heading",
                                text=block_text,
                                page=page_num,
                                heading_level=1,
                                bbox=bbox,
                                extraction_method="native",
                            )
                        )
                    elif (max_size >= body_font_size * 1.2 or is_mostly_bold) and is_short:
                        native_blocks.append(
                            ExtractedBlock(
                                type="heading",
                                text=block_text,
                                page=page_num,
                                heading_level=2,
                                bbox=bbox,
                                extraction_method="native",
                            )
                        )
                    else:
                        native_blocks.append(
                            ExtractedBlock(
                                type="paragraph",
                                text=block_text,
                                page=page_num,
                                bbox=bbox,
                                extraction_method="native",
                            )
                        )

                for tbl in extracted_tables:
                    native_blocks.append(
                        ExtractedBlock(
                            type="table",
                            text="",
                            page=page_num,
                            rows=tbl.rows,
                            bbox=tbl.bbox,
                            extraction_method="native",
                        )
                    )
                    for r in tbl.rows:
                        native_text_parts.append(" ".join(r))

                combined_native_text = "\n".join(native_text_parts).strip()
                page_ocr_used = False
                page_ocr_conf: float | None = None

                if is_low_text_quality(
                    combined_native_text,
                    min_chars=self.ocr_min_chars,
                    min_printable_ratio=self.ocr_min_printable_ratio,
                ):
                    if not self.ocr_enabled:
                        msg = f"Page {page_num} has low native text and OCR_ENABLED=false."
                        page_warnings.append(msg)
                        warnings_out.append(msg)
                    else:
                        try:
                            pix = page.get_pixmap(dpi=self.ocr_dpi)
                            img = Image.open(io.BytesIO(pix.tobytes("png")))
                            ocr_res = self.ocr_extractor.extract_image(img)
                            if ocr_res.text:
                                page_ocr_used = True
                                page_ocr_conf = ocr_res.confidence
                                ocr_pages.append(page_num)
                                for para in ocr_res.text.split("\n\n"):
                                    cleaned = para.strip()
                                    if cleaned:
                                        native_blocks.append(
                                            ExtractedBlock(
                                                type="paragraph",
                                                text=cleaned,
                                                page=page_num,
                                                extraction_method="ocr",
                                                ocr_confidence=ocr_res.confidence,
                                            )
                                        )
                            else:
                                msg = f"OCR returned no text for low-text page {page_num}."
                                page_warnings.append(msg)
                                warnings_out.append(msg)
                        except OcrLanguageUnavailableError as lang_err:
                            msg = f"Page {page_num} OCR skipped: {lang_err}"
                            page_warnings.append(msg)
                            warnings_out.append(msg)
                        except Exception as ocr_err:
                            msg = f"Page {page_num} OCR failed (native text preserved): {ocr_err}"
                            page_warnings.append(msg)
                            warnings_out.append(msg)

                pages_out.append(
                    ExtractedPage(
                        page_number=page_num,
                        blocks=native_blocks,
                        ocr_used=page_ocr_used,
                        ocr_confidence=page_ocr_conf,
                        warnings=page_warnings,
                    )
                )

            raw_meta = doc.metadata or {}
            clean_meta = {
                k: str(v) for k, v in raw_meta.items() if v is not None and str(v).strip()
            }

            return ExtractedDocument(
                filename=filename,
                mime_type=PDF_MIME_TYPE,
                parser="pymupdf",
                parser_version=getattr(fitz, "__doc__", "") and fitz.version[0]
                if hasattr(fitz, "version")
                else "unknown",
                page_count=page_count,
                metadata=clean_meta,
                pages=pages_out,
                warnings=warnings_out,
                ocr_used=len(ocr_pages) > 0,
                ocr_pages=ocr_pages,
            )
        finally:
            doc.close()
