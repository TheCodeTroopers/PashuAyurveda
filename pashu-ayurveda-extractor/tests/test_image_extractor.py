import io
from pathlib import Path
import zipfile
import fitz
from PIL import Image

from app.extractors.image_extractor import (
    DOCX_MIME,
    PDF_MIME,
    compress_image_bytes,
    extract_and_compress_images,
)


def _make_png_bytes(width: int, height: int, color: tuple[int, int, int] = (40, 120, 80)) -> bytes:
    img = Image.new("RGB", (width, height), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_compress_image_bytes_resizes_large_image_and_drops_tiny_icon():
    large = _make_png_bytes(2400, 1200)
    compressed = compress_image_bytes(large, max_dimension=1280, quality=80)
    assert compressed is not None
    out_bytes, w, h, mime = compressed
    assert mime == "image/jpeg"
    assert w == 1280
    assert h == 640
    assert len(out_bytes) > 0

    tiny = _make_png_bytes(32, 32)
    assert compress_image_bytes(tiny, min_bytes=100) is None


def test_extract_and_compress_images_from_docx(tmp_path: Path):
    docx_path = tmp_path / "herb_plate.docx"
    big_img = _make_png_bytes(1600, 1200, (120, 80, 40))
    # Draw stripes so compressed PNG stays above min_bytes
    img_obj = Image.new("RGB", (1600, 1200))
    for x in range(0, 1600, 8):
        for y in range(0, 1200, 8):
            img_obj.putpixel((x, y), ((x * 3) % 255, (y * 5) % 255, 90))
    buf = io.BytesIO()
    img_obj.save(buf, format="PNG")
    rich_img = buf.getvalue()

    with zipfile.ZipFile(docx_path, "w") as zf:
        zf.writestr("word/document.xml", "<w:document/>")
        zf.writestr("word/media/image1.png", rich_img)
        zf.writestr("word/media/image2_dup.png", rich_img)  # duplicate hash should dedupe

    extracted = extract_and_compress_images(docx_path, DOCX_MIME)
    assert len(extracted) == 1
    assert extracted[0].width == 1280
    assert extracted[0].height == 960
    assert extracted[0].mime_type == "image/jpeg"
    assert extracted[0].page_number is None


def test_extract_and_compress_images_from_pdf(tmp_path: Path):
    pdf_path = tmp_path / "manual_with_figure.pdf"
    img_obj = Image.new("RGB", (1000, 800))
    for x in range(0, 1000, 4):
        for y in range(0, 800, 4):
            img_obj.putpixel((x, y), (x % 250, y % 250, 150))
    img_buf = io.BytesIO()
    img_obj.save(img_buf, format="PNG")

    doc = fitz.open()
    page = doc.new_page()
    page.insert_image(fitz.Rect(72, 72, 300, 272), stream=img_buf.getvalue())
    doc.save(pdf_path)
    doc.close()

    extracted = extract_and_compress_images(pdf_path, PDF_MIME)
    assert len(extracted) == 1
    assert extracted[0].page_number == 1
    assert extracted[0].mime_type == "image/jpeg"
    assert extracted[0].compressed_size > 0
