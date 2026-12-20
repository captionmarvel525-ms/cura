"""Toggleable preprocessing. OpenCV is used when available; Pillow is the fallback."""
import io

from PIL import Image, ImageFilter, ImageOps

try:  # OpenCV-headless is optional at runtime so the app still starts without it.
    import cv2
    import numpy as np
    HAS_CV2 = True
except Exception:  # pragma: no cover - depends on local install
    HAS_CV2 = False

DEFAULTS = {"grayscale": True, "deskew": True, "denoise": True, "threshold": False, "upscale": True}


def _pil_from(data: bytes) -> Image.Image:
    return Image.open(io.BytesIO(data)).convert("RGB")


def _to_png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _deskew(img: Image.Image) -> Image.Image:
    if not HAS_CV2:
        return img
    arr = np.array(img.convert("L"))
    coords = np.column_stack(np.where(arr < 200))
    if len(coords) < 50:
        return img
    angle = cv2.minAreaRect(coords.astype("float32"))[-1]
    if angle < -45:
        angle = 90 + angle
    if abs(angle) < 0.3 or abs(angle) > 20:
        return img
    return img.rotate(angle, expand=True, fillcolor="white")


def preprocess(data: bytes, toggles: dict | None = None) -> tuple[bytes, dict]:
    """Return (PNG bytes, applied settings). Unknown toggles are ignored."""
    settings = {**DEFAULTS, **(toggles or {})}
    img = _pil_from(data)

    if settings.get("grayscale"):
        img = ImageOps.grayscale(img).convert("RGB")
    if settings.get("deskew"):
        img = _deskew(img)
    if settings.get("denoise"):
        if HAS_CV2:
            arr = cv2.fastNlMeansDenoising(np.array(img.convert("L")), None, 10, 7, 21)
            img = Image.fromarray(arr).convert("RGB")
        else:
            img = img.filter(ImageFilter.MedianFilter(3))
    if settings.get("upscale") and img.width < 1600:
        scale = 1600 / max(img.width, 1)
        img = img.resize((int(img.width * scale), int(img.height * scale)), Image.LANCZOS)
    if settings.get("threshold"):
        if HAS_CV2:
            arr = cv2.adaptiveThreshold(
                np.array(img.convert("L")), 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 11
            )
            img = Image.fromarray(arr).convert("RGB")
        else:
            img = img.convert("L").point(lambda p: 255 if p > 160 else 0).convert("RGB")

    return _to_png(img), {k: bool(settings.get(k)) for k in DEFAULTS}
