"""Upload -> preprocess -> OCR -> parse. Kept separate so each step is swappable."""
from dataclasses import asdict

from .ocr import OcrUnavailable, run_ocr
from .ocr.base import OcrResult
from .ocr.parser import parse_ocr
from .ocr.preprocess import preprocess
from .storage import image_bytes


def process_document(data: bytes, mime: str, doc_date, clinic: str = "", engine: str | None = None, toggles: dict | None = None):
    """Return (template, warnings, original_png, prepared_png, ocr_result, engine_used, applied).

    The original PNG is returned alongside the preprocessed one so callers can
    keep the untouched image for human review and for the crop viewer.
    """
    original = image_bytes(data, mime)
    prepared, applied = preprocess(original, toggles)
    result: OcrResult = run_ocr(prepared, engine)
    template, warnings = parse_ocr(result, doc_date=doc_date, clinic=clinic)
    template.doc_date = template.doc_date or doc_date
    template.clinic = template.clinic or clinic
    return template, warnings, original, prepared, result, result.engine, applied


__all__ = ["process_document", "OcrUnavailable", "asdict"]
