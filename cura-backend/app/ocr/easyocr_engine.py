"""Local EasyOCR engine (pretrained deep-learning reader, CPU).

EasyOCR downloads its detection and recognition weights on first use (about
100 MB) into ``~/.EasyOCR``. That first run therefore needs internet; later runs
are fully offline. If the download is blocked, the error says so and the auto
chain falls through to Tesseract when it is installed.
"""
from __future__ import annotations

import io
import threading

from PIL import Image

from .base import OcrEngine, OcrLine, OcrResult, OcrUnavailable, OcrWord

_READER = None
_LOCK = threading.Lock()


def _reader():
    global _READER
    if _READER is not None:
        return _READER
    try:
        import easyocr  # type: ignore
    except Exception as exc:  # noqa: BLE001 - optional dependency
        raise OcrUnavailable(
            "EasyOCR is not installed. Run 'pip install easyocr' or choose Tesseract.",
            status_code=503,
        ) from exc
    with _LOCK:
        if _READER is None:
            try:
                # English is enough for the synthetic evaluation set and most
                # Indian prescription Latin script. CPU keeps setup simple.
                _READER = easyocr.Reader(["en"], gpu=False, verbose=False)
            except Exception as exc:  # noqa: BLE001
                message = str(exc)[:300]
                hint = (
                    " The first EasyOCR run downloads model weights; connect to the internet once "
                    "and retry."
                    if "download" in message.lower() or "url" in message.lower() or "connection" in message.lower()
                    else ""
                )
                raise OcrUnavailable(
                    f"EasyOCR could not start: {message}.{hint}",
                    status_code=503,
                ) from exc
    return _READER


class EasyOcrEngine(OcrEngine):
    name = "easyocr"

    def run(self, data: bytes) -> OcrResult:
        reader = _reader()
        image = Image.open(io.BytesIO(data)).convert("RGB")
        try:
            import numpy as np

            result = reader.readtext(np.array(image), detail=1, paragraph=False)
        except Exception as exc:  # noqa: BLE001
            raise OcrUnavailable(f"EasyOCR could not read this file: {exc}", status_code=422) from exc

        lines: list[OcrLine] = []
        words: list[OcrWord] = []
        for box, text, confidence in result or []:
            clean = str(text or "").strip()
            if not clean:
                continue
            xs = [float(point[0]) for point in box]
            ys = [float(point[1]) for point in box]
            bbox = [min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys)]
            conf = min(max(float(confidence), 0.0), 1.0)
            lines.append(OcrLine(text=clean, bbox=bbox, conf=conf))
            words.append(OcrWord(text=clean, bbox=bbox, conf=conf))

        return OcrResult(
            text="\n".join(line.text for line in lines),
            lines=lines,
            words=words,
            engine=self.name,
            meta={"backend": "easyocr", "gpu": False, "first_run_needs_internet": True},
            width=image.width,
            height=image.height,
        )
