from dataclasses import dataclass
from typing import Any
from PIL import Image
import pytesseract
from pytesseract import Output, TesseractNotFoundError


class OcrLanguageUnavailableError(Exception):
    def __init__(self, requested: str, available: list[str]) -> None:
        super().__init__(
            f"Requested OCR language pack(s) '{requested}' unavailable. Installed: {available}"
        )
        self.requested = requested
        self.available = available


@dataclass
class OcrPageResult:
    text: str
    confidence: float | None
    lines: list[str]


class OcrFallbackExtractor:
    """Page-level Tesseract OCR fallback invoked only for low-text PDF pages."""

    def __init__(self, *, languages: str = "eng", dpi: int = 220) -> None:
        self.languages = languages
        self.dpi = dpi

    def check_languages_available(self) -> list[str]:
        try:
            available = pytesseract.get_languages(config="")
        except TesseractNotFoundError as exc:
            raise RuntimeError(
                "Tesseract OCR executable is not installed or not on PATH."
            ) from exc

        requested_parts = [p.strip() for p in self.languages.split("+") if p.strip()]
        missing = [lang for lang in requested_parts if lang not in available]
        if missing:
            raise OcrLanguageUnavailableError(self.languages, available)
        return available

    def extract_image(self, image: Image.Image) -> OcrPageResult:
        self.check_languages_available()

        data: dict[str, Any] = pytesseract.image_to_data(
            image,
            lang=self.languages,
            output_type=Output.DICT,
        )

        words: list[str] = []
        confidences: list[float] = []
        line_map: dict[tuple[int, int, int], list[str]] = {}

        texts = data.get("text", [])
        confs = data.get("conf", [])
        block_nums = data.get("block_num", [])
        par_nums = data.get("par_num", [])
        line_nums = data.get("line_num", [])

        for idx, raw_word in enumerate(texts):
            word = str(raw_word or "").strip()
            if not word:
                continue
            words.append(word)
            key = (
                int(block_nums[idx]) if idx < len(block_nums) else 0,
                int(par_nums[idx]) if idx < len(par_nums) else 0,
                int(line_nums[idx]) if idx < len(line_nums) else 0,
            )
            line_map.setdefault(key, []).append(word)

            if idx < len(confs):
                try:
                    conf_val = float(confs[idx])
                    if conf_val >= 0:
                        confidences.append(conf_val)
                except (TypeError, ValueError):
                    pass

        lines = [" ".join(line_words) for line_words in line_map.values() if line_words]
        full_text = "\n".join(lines) if lines else " ".join(words)
        mean_conf = (
            round(sum(confidences) / len(confidences), 2) if confidences else None
        )

        return OcrPageResult(text=full_text.strip(), confidence=mean_conf, lines=lines)
