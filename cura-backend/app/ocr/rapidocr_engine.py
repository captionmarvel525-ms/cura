"""Optional offline OCR fallback (RapidOCR/ONNX). Used only when Tesseract is absent.

This keeps `make dev` running on machines without the Tesseract binary while the
Tesseract engine remains the documented local default.
"""
import io

from PIL import Image

from .base import OcrEngine, OcrLine, OcrResult, OcrUnavailable, OcrWord


class RapidOcrEngine(OcrEngine):
    name = "rapidocr"

    def run(self, data: bytes) -> OcrResult:
        try:
            from rapidocr_onnxruntime import RapidOCR
        except Exception as exc:
            raise OcrUnavailable("RapidOCR is not installed.") from exc
        try:
            engine = RapidOCR()
            result, _ = engine(data)
        except Exception as exc:
            raise OcrUnavailable(f"RapidOCR could not read this file: {exc}") from exc
        img = Image.open(io.BytesIO(data))
        lines = []
        words = []
        for item in result or []:
            box, text, conf = item
            xs = [p[0] for p in box]
            ys = [p[1] for p in box]
            bbox = [min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys)]
            lines.append(OcrLine(text=str(text), bbox=bbox, conf=float(conf)))
            words.append(OcrWord(text=str(text), bbox=bbox, conf=float(conf)))
        return OcrResult(
            text="\n".join(line.text for line in lines), lines=lines, words=words,
            engine=self.name, meta={"backend": "rapidocr-onnxruntime"},
            width=img.width, height=img.height,
        )
