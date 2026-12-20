"""Engine selection.

``auto`` follows the documented order:

1. Gemini vision (pretrained, cloud) when ``GEMINI_API_KEY`` is set.
2. EasyOCR (pretrained, local, CPU) when installed.
3. Tesseract (already-installed local fallback) only when the first two fail.

Every failure is collected and returned so the caller sees the real reason and
which engine actually produced the text.
"""
from ..config import settings
from .base import OcrEngine, OcrLine, OcrResult, OcrUnavailable, OcrWord
from .easyocr_engine import EasyOcrEngine
from .custom_engine import CustomEngine
from .gemini_engine import GeminiEngine
from .tesseract_engine import TesseractEngine
from .textract_engine import TextractEngine

ENGINES = {
    "gemini": GeminiEngine,
    "easyocr": EasyOcrEngine,
    "local": EasyOcrEngine,
    "tesseract": TesseractEngine,
    "textract": TextractEngine,
    "custom": CustomEngine,
}

# Order matters and is the single source of truth for the auto chain.
AUTO_ORDER = ("gemini", "easyocr", "tesseract")
SUPPORTED = ("auto", "gemini", "local", "easyocr", "tesseract", "textract", "custom")


def run_ocr(data: bytes, engine_name: str | None = None) -> OcrResult:
    name = (engine_name or settings.ocr_engine or "auto").lower()
    if name != "auto":
        if name not in ENGINES:
            raise OcrUnavailable(
                f"Unknown OCR engine '{name}'. Choose one of: {', '.join(SUPPORTED)}.",
                status_code=422,
            )
        return ENGINES[name]().run(data)

    errors: list[str] = []
    for candidate in AUTO_ORDER:
        try:
            result = ENGINES[candidate]().run(data)
            result.meta["auto_attempts"] = errors
            return result
        except OcrUnavailable as exc:
            errors.append(f"{candidate}: {exc}")
    raise OcrUnavailable(
        "No OCR engine could read this image. Set GEMINI_API_KEY for Gemini vision, install "
        "EasyOCR ('pip install easyocr'), or install Tesseract. " + " | ".join(errors),
        status_code=503,
    )


__all__ = [
    "AUTO_ORDER",
    "ENGINES",
    "SUPPORTED",
    "OcrEngine",
    "OcrLine",
    "OcrResult",
    "OcrUnavailable",
    "OcrWord",
    "run_ocr",
]
