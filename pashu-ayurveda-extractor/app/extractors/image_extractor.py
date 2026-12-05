from __future__ import annotations

from dataclasses import dataclass
import hashlib
import io
from pathlib import Path
import zipfile
from PIL import Image, ImageOps


DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
PDF_MIME = "application/pdf"


@dataclass
class ExtractedImage:
    filename: str
    content_bytes: bytes
    mime_type: str
    width: int
    height: int
    page_number: int | None
    original_size: int
    compressed_size: int


def compress_image_bytes(
    raw_bytes: bytes,
    *,
    max_dimension: int = 1280,
    quality: int = 80,
    min_dimension: int = 64,
    min_bytes: int = 1024,
) -> tuple[bytes, int, int, str] | None:
    """Validate, resize, and JPEG-compress raw image bytes using Pillow.

    Returns ``(compressed_bytes, width, height, mime_type)`` or ``None`` for
    invalid/tiny decorative icons below ``min_dimension`` or ``min_bytes``.
    """
    if not raw_bytes or len(raw_bytes) < min_bytes:
        return None

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            width, height = img.size
            if width < min_dimension or height < min_dimension:
                return None

            largest = max(width, height)
            if largest > max_dimension:
                scale = max_dimension / float(largest)
                new_size = (
                    max(1, int(round(width * scale))),
                    max(1, int(round(height * scale))),
                )
                img = img.resize(new_size, Image.Resampling.LANCZOS)
                width, height = img.size

            if img.mode in ("RGBA", "LA", "P"):
                rgba = img.convert("RGBA")
                background = Image.new("RGB", rgba.size, (255, 255, 255))
                background.paste(rgba, mask=rgba.split()[3])
                rgb = background
            elif img.mode != "RGB":
                rgb = img.convert("RGB")
            else:
                rgb = img

            buf = io.BytesIO()
            rgb.save(buf, format="JPEG", quality=quality, optimize=True)
            compressed = buf.getvalue()
            return (compressed, width, height, "image/jpeg")
    except Exception:
        return None


def _build_unique_image_name(raw_bytes: bytes, idx: int, page_number: int | None) -> str:
    digest = hashlib.sha256(raw_bytes).hexdigest()[:10]
    page_part = f"p{page_number}-" if page_number is not None else ""
    return f"img-{page_part}{idx:02d}-{digest}.jpg"


def extract_and_compress_images(
    file_path: Path,
    mime_type: str,
    *,
    max_images: int = 12,
    max_dimension: int = 1280,
    quality: int = 80,
) -> list[ExtractedImage]:
    """Extract embedded images from DOCX or PDF documents and compress them."""
    results: list[ExtractedImage] = []
    seen_hashes: set[str] = set()

    if mime_type == DOCX_MIME:
        with zipfile.ZipFile(file_path, "r") as zf:
            media_names = sorted(
                n for n in zf.namelist() if n.startswith("word/media/") and not n.endswith("/")
            )
            for idx, name in enumerate(media_names, start=1):
                if len(results) >= max_images:
                    break
                raw = zf.read(name)
                digest = hashlib.sha256(raw).hexdigest()
                if digest in seen_hashes:
                    continue
                compressed = compress_image_bytes(
                    raw, max_dimension=max_dimension, quality=quality
                )
                if not compressed:
                    continue
                seen_hashes.add(digest)
                out_bytes, w, h, out_mime = compressed
                results.append(
                    ExtractedImage(
                        filename=_build_unique_image_name(out_bytes, idx, None),
                        content_bytes=out_bytes,
                        mime_type=out_mime,
                        width=w,
                        height=h,
                        page_number=None,
                        original_size=len(raw),
                        compressed_size=len(out_bytes),
                    )
                )
        return results

    if mime_type == PDF_MIME:
        import fitz

        doc = fitz.open(file_path)
        try:
            seen_xrefs: set[int] = set()
            img_counter = 0
            for page_idx in range(len(doc)):
                if len(results) >= max_images:
                    break
                page = doc.load_page(page_idx)
                for img_info in page.get_images(full=True):
                    if len(results) >= max_images:
                        break
                    xref = int(img_info[0])
                    if xref in seen_xrefs:
                        continue
                    seen_xrefs.add(xref)
                    extracted = doc.extract_image(xref)
                    raw = extracted.get("image") if isinstance(extracted, dict) else None
                    if not isinstance(raw, (bytes, bytearray)):
                        continue
                    raw_bytes = bytes(raw)
                    digest = hashlib.sha256(raw_bytes).hexdigest()
                    if digest in seen_hashes:
                        continue
                    compressed = compress_image_bytes(
                        raw_bytes, max_dimension=max_dimension, quality=quality
                    )
                    if not compressed:
                        continue
                    seen_hashes.add(digest)
                    img_counter += 1
                    out_bytes, w, h, out_mime = compressed
                    page_num = page_idx + 1
                    results.append(
                        ExtractedImage(
                            filename=_build_unique_image_name(
                                out_bytes, img_counter, page_num
                            ),
                            content_bytes=out_bytes,
                            mime_type=out_mime,
                            width=w,
                            height=h,
                            page_number=page_num,
                            original_size=len(raw_bytes),
                            compressed_size=len(out_bytes),
                        )
                    )
        finally:
            doc.close()
        return results

    return results
