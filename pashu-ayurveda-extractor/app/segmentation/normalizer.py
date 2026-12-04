from app.schemas.document import ExtractedBlock


def clean_whitespace_only(text: str) -> str:
    """Normalize line endings and trailing spaces without altering terminology or spelling."""
    if not text:
        return ""
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    return "\n".join(lines).strip()


def render_blocks_as_plain_text(blocks: list[ExtractedBlock]) -> str:
    """Render structured blocks (paragraphs, lists, tables) into deterministic plain text."""
    parts: list[str] = []
    for blk in blocks:
        if blk.type == "heading":
            txt = clean_whitespace_only(blk.text)
            if txt:
                parts.append(txt)
        elif blk.type == "list_item":
            txt = clean_whitespace_only(blk.text)
            if txt:
                prefix = "1." if blk.list_style == "ordered" else "-"
                parts.append(f"{prefix} {txt}")
        elif blk.type == "table" and blk.rows:
            row_lines = [" | ".join(cell.strip() for cell in row) for row in blk.rows]
            parts.append("\n".join(row_lines))
        elif blk.type == "page_break":
            parts.append("--- [Page Break] ---")
        elif blk.type == "image_ref":
            txt = clean_whitespace_only(blk.text)
            if txt:
                parts.append(txt)
        else:
            txt = clean_whitespace_only(blk.text)
            if txt:
                parts.append(txt)
    return "\n\n".join(parts).strip()
