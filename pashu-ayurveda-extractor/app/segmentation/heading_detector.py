import re
from app.schemas.document import ExtractedBlock

_NUMBERED_HEADING_RE = re.compile(r"^(\d+(?:\.\d+)*)[.)]?\s+([A-Z].{2,100})$")


def detect_heading_candidate(block: ExtractedBlock) -> tuple[bool, int | None]:
    """Identify whether a block should begin a new structural segment."""
    if block.type == "heading":
        return True, block.heading_level or 2

    if block.type in ("paragraph", "generic_text"):
        text = block.text.strip()
        if not text or "\n" in text or len(text) > 100:
            return False, None

        # Numbered section heading like "1. Milk yield enhancement" or "2.3 Dosage"
        m = _NUMBERED_HEADING_RE.match(text)
        if m and not text.endswith("."):
            depth = min(6, len(m.group(1).split(".")))
            return True, depth

        # All-caps short standalone line (common in scanned/classical PDFs)
        alpha = [c for c in text if c.isalpha()]
        if len(alpha) >= 4 and text == text.upper() and not text.endswith("."):
            return True, 2

    return False, None
