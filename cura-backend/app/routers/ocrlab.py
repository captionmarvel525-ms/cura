"""OCR Lab: real upload -> engine -> preprocess toggles -> raw text/boxes/parsed template."""
import base64
import io
from dataclasses import asdict

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from PIL import Image

from ..config import settings
from ..deps import current_user
from ..pipeline import OcrUnavailable, process_document
from ..storage import sniff_mime

router = APIRouter(tags=["ocr-lab"])


@router.post("/ocr-lab")
async def run_lab(
    file: UploadFile = File(...),
    engine: str = Form("auto"),
    grayscale: bool = Form(True),
    deskew: bool = Form(True),
    denoise: bool = Form(True),
    threshold: bool = Form(False),
    upscale: bool = Form(True),
    user=Depends(current_user),
):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Please choose a non-empty PDF, PNG or JPG file.")
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="The file is over the 10 MB limit.")
    mime = sniff_mime(data)
    if not mime or mime not in settings.allowed_mimes:
        raise HTTPException(status_code=415, detail="Only PDF, PNG and JPG files are supported.")
    if engine not in {"auto", "gemini", "local", "easyocr", "tesseract", "textract", "custom"}:
        raise HTTPException(status_code=422, detail="Unknown engine. Choose auto, gemini, local, easyocr, tesseract, textract or custom.")

    toggles = {"grayscale": grayscale, "deskew": deskew, "denoise": denoise, "threshold": threshold, "upscale": upscale}
    try:
        template, warnings, original, prepared, result, engine_used, applied = process_document(
            data, mime, None, clinic="OCR lab", engine=engine, toggles=toggles
        )
    except OcrUnavailable as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"This file could not be read: {exc}") from exc

    img = Image.open(io.BytesIO(prepared))
    original_img = Image.open(io.BytesIO(original))
    preview = base64.b64encode(prepared).decode()
    original_preview = base64.b64encode(original).decode()
    return {
        "engine_requested": engine, "engine_used": engine_used,
        "text": result.text, "warnings": warnings,
        "lines": [asdict(line) for line in result.lines],
        "words": [asdict(word) for word in result.words],
        "template": template.model_dump(mode="json"),
        "preprocess": applied, "image_size": [img.width, img.height],
        "original_size": [original_img.width, original_img.height],
        "preview": f"data:image/png;base64,{preview}",
        "original_preview": f"data:image/png;base64,{original_preview}",
        "auto_attempts": result.meta.get("auto_attempts", []),
    }


@router.get("/ocr-lab/engines")
def engines(user=Depends(current_user)):
    return {
        "engines": [
            {"id": "auto", "label": "Auto", "note": "Gemini vision, then local EasyOCR, then Tesseract. Records which engine succeeded."},
            {"id": "gemini", "label": "Gemini vision", "note": "Needs GEMINI_API_KEY. Pretrained handwriting reader; sends the image to Google."},
            {"id": "local", "label": "Local EasyOCR", "note": "Pretrained local model. First run downloads weights once; later runs are offline."},
            {"id": "tesseract", "label": "Tesseract", "note": "Last-resort local printed-text fallback. Only used when already installed."},
            {"id": "textract", "label": "AWS Textract", "note": "Explicit opt-in only; needs AWS credentials."},
            {"id": "custom", "label": "Custom (TrOCR)", "note": "Stub interface for local weights."},
        ]
    }
