"""Custom line-level (TrOCR) engine stub.

Drop weights into app/ocr/models/ and implement `run`. The rest of the app only
depends on OcrResult, so swapping this in does not touch parsing or storage.
"""
from pathlib import Path

from .base import OcrEngine, OcrResult, OcrUnavailable

MODEL_DIR = Path(__file__).parent / "models"


class CustomEngine(OcrEngine):
    name = "custom"

    def run(self, data: bytes) -> OcrResult:
        if not MODEL_DIR.exists() or not any(MODEL_DIR.iterdir()):
            raise OcrUnavailable(
                "Custom OCR models are not installed. Add weights to app/ocr/models and implement CustomEngine.run."
            )
        # Sketch for a TrOCR line-level pipeline:
        # 1. reuse tesseract's line boxes (or a detector) 2. crop each line
        # 3. run TrOCRProcessor + VisionEncoderDecoderModel 4. return OcrResult.
        raise OcrUnavailable("Custom OCR engine is a stub. Implement CustomEngine.run.")
