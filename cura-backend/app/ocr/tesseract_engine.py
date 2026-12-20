"""Tesseract engine. Falls back gracefully with a plain error if the binary is missing."""
import io
import os
import shutil
from pathlib import Path

import pytesseract
from PIL import Image
from pytesseract import Output

from .base import OcrEngine, OcrLine, OcrResult, OcrUnavailable, OcrWord


def _configure() -> None:
    if os.getenv("TESSERACT_CMD"):
        pytesseract.pytesseract.tesseract_cmd = os.getenv("TESSERACT_CMD", "")
        return
    on_path = shutil.which("tesseract")
    if on_path:
        pytesseract.pytesseract.tesseract_cmd = on_path
        return
    candidates = [
        Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
        Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
        Path(os.path.expanduser("~")) / "AppData/Local/Programs/Tesseract-OCR/tesseract.exe",
        Path("/usr/bin/tesseract"),
        Path("/usr/local/bin/tesseract"),
    ]
    for path in candidates:
        if path.exists():
            pytesseract.pytesseract.tesseract_cmd = str(path)
            return


def tesseract_version() -> str:
    """Return the installed Tesseract version or raise a readable error."""
    _configure()
    try:
        return str(pytesseract.get_tesseract_version())
    except pytesseract.TesseractNotFoundError as exc:
        raise OcrUnavailable(
            "Tesseract is not installed or TESSERACT_CMD does not point at tesseract.exe."
        ) from exc



class TesseractEngine(OcrEngine):
    name = "tesseract"

    def run(self, data: bytes) -> OcrResult:
        _configure()
        img = Image.open(io.BytesIO(data)).convert("RGB")
        try:
            result = pytesseract.image_to_string(img)  # noqa: F841 - quick availability probe
            table = pytesseract.image_to_data(img, output_type=Output.DICT, config="--psm 6")
        except pytesseract.TesseractNotFoundError as exc:
            raise OcrUnavailable(
                "Tesseract OCR is not installed. Install it, set TESSERACT_CMD, or choose the auto engine."
            ) from exc
        except Exception as exc:
            raise OcrUnavailable(f"Tesseract could not read this file: {exc}") from exc

        grouped: dict[tuple, list[dict]] = {}
        words: list[OcrWord] = []
        for i, text in enumerate(table.get("text", [])):
            text = (text or "").strip()
            if not text:
                continue
            try:
                conf = float(table["conf"][i])
            except (TypeError, ValueError):
                conf = -1
            if conf < 0:
                continue
            x, y, w, h = (int(table[k][i]) for k in ("left", "top", "width", "height"))
            key = (table["block_num"][i], table["par_num"][i], table["line_num"][i])
            item = {"text": text, "x": x, "y": y, "w": w, "h": h, "conf": conf}
            grouped.setdefault(key, []).append(item)
            words.append(OcrWord(text=text, bbox=[x, y, w, h], conf=conf / 100))

        lines: list[OcrLine] = []
        for key in sorted(grouped):
            items = grouped[key]
            x = min(i["x"] for i in items)
            y = min(i["y"] for i in items)
            right = max(i["x"] + i["w"] for i in items)
            bottom = max(i["y"] + i["h"] for i in items)
            conf = sum(i["conf"] for i in items) / len(items) / 100
            lines.append(OcrLine(text=" ".join(i["text"] for i in items), bbox=[x, y, right - x, bottom - y], conf=round(conf, 4)))

        text = "\n".join(line.text for line in lines)
        return OcrResult(
            text=text, lines=lines, words=words, engine=self.name,
            meta={"psm": 6, "binary": pytesseract.pytesseract.tesseract_cmd},
            width=img.width, height=img.height,
        )
