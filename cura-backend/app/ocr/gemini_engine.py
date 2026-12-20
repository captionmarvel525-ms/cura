"""Google Gemini vision engine using the official ``google-genai`` SDK.

This is the primary reader for handwritten prescriptions. It sends the preprocessed
page to Gemini and asks for strict JSON: full text, per-line boxes and a medicine
table. Nothing is guessed locally: the model is told to return ``null`` for
unreadable values and the parser keeps those rows for human review.

Credentials come from ``GEMINI_API_KEY`` and the model from ``GEMINI_MODEL``.
Neither is logged. To check which models a brand-new key can use, run:

    python -m app.ocr.gemini_engine --list-models
"""
from __future__ import annotations

import json
import re
import sys

from ..config import settings
from .base import OcrEngine, OcrLine, OcrResult, OcrUnavailable

PROMPT = """You are reading a photographed medical prescription for a medication
reconciliation tool. Return ONLY a JSON object, with no markdown fences and no
commentary, using exactly this shape:

{
  "full_text": "all visible text, line by line",
  "patient_name": string or null,
  "age_sex": string or null,
  "clinic": string or null,
  "doctor_name": string or null,
  "doctor_reg_no": string or null,
  "doc_date": "YYYY-MM-DD" or null,
  "lines": [
    {"text": "one source line", "bbox": [x, y, width, height], "confidence": 0.0}
  ],
  "medicines": [
    {
      "drug": string or null,
      "strength": number or null,
      "unit": string or null,
      "frequency": "OD" | "BD" | "TDS" | "QID" | "HS" | "PRN" | "WEEKLY" | "STAT" | "NOCTE" | "MANE" | null,
      "duration_days": number or null,
      "instructions": string or null,
      "source_text": "the exact source line this row came from",
      "bbox": [x, y, width, height] or null,
      "confidence": 0.0
    }
  ]
}

Rules that must be followed:
1. bbox values are fractions of the image width and height, from 0 to 1.
2. confidence is your own certainty from 0 to 1. Use a low value when the ink
   is ambiguous. Never inflate confidence.
3. Do NOT correct spelling, expand abbreviations, or infer a drug name from
   what is usually prescribed. Copy exactly what is written. If a drug name is
   unreadable, use null. Do not replace it with a similar medicine.
4. Do NOT infer a dose, strength, frequency or duration that is not visible.
   Use null when it is absent or unreadable.
5. Every medicine row must include source_text with the exact line it came from.
6. Only include a medicine when a medicine is actually written on the page.
"""


def _strip_json(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def _read_structured(text: str) -> dict | None:
    try:
        value = json.loads(_strip_json(text))
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


def _client():
    """Build a SDK client without logging the key."""
    if not settings.gemini_api_key:
        raise OcrUnavailable(
            "GEMINI_API_KEY is not set, so Gemini vision is unavailable. "
            "Set it on the backend or choose the local EasyOCR engine.",
            status_code=503,
        )
    try:
        from google import genai
        from google.genai import types
    except Exception as exc:  # noqa: BLE001 - optional dependency
        raise OcrUnavailable(
            "The google-genai package is not installed. Run 'pip install google-genai' "
            "or choose the local EasyOCR engine.",
            status_code=503,
        ) from exc

    options = None
    if settings.gemini_api_base:
        options = types.HttpOptions(base_url=settings.gemini_api_base, timeout=90_000)
    return genai.Client(api_key=settings.gemini_api_key, http_options=options)


class GeminiEngine(OcrEngine):
    name = "gemini"

    def run(self, data: bytes) -> OcrResult:
        client = _client()
        try:
            from google.genai import types
        except Exception as exc:  # noqa: BLE001
            raise OcrUnavailable(
                "The google-genai package could not be imported.",
                status_code=503,
            ) from exc

        try:
            from PIL import Image
            import io

            with Image.open(io.BytesIO(data)) as probe:
                width, height = probe.size
        except Exception:  # noqa: BLE001 - the SDK will report a bad image
            width = height = 0

        image = types.Part.from_bytes(data=data, mime_type="image/png")
        config = types.GenerateContentConfig(
            temperature=0,
            response_mime_type="application/json",
            max_output_tokens=8192,
        )

        try:
            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=[PROMPT, image],
                config=config,
            )
        except Exception as exc:  # noqa: BLE001 - map SDK errors to honest statuses
            raise _translate(exc) from exc

        text = getattr(response, "text", None) or ""
        if not text.strip():
            raise OcrUnavailable(
                "Gemini returned no text. The image may be blank, too dark or unsupported. "
                "Try a clearer photo or use the local engine.",
                status_code=422,
            )

        structured = _read_structured(text)
        lines: list[OcrLine] = []
        if structured:
            for raw in structured.get("lines") or []:
                if not isinstance(raw, dict):
                    continue
                line_text = str(raw.get("text") or "").strip()
                if not line_text:
                    continue
                bbox = raw.get("bbox") if isinstance(raw.get("bbox"), list) else []
                coords = [float(v) for v in bbox[:4]]
                # The prompt asks for fractions, but guard against a model that
                # returns pixels: keep every line box in pixels for the API.
                if width and height and coords and max(coords) <= 1.0:
                    x, y, w, h = coords
                    coords = [x * width, y * height, w * width, h * height]
                conf = raw.get("confidence")
                try:
                    conf_value = min(max(float(conf), 0.0), 1.0) if conf is not None else 0.5
                except (TypeError, ValueError):
                    conf_value = 0.5
                lines.append(OcrLine(text=line_text, bbox=coords, conf=conf_value))

        if not lines:
            lines = [
                OcrLine(text=part.strip(), bbox=[], conf=0.5)
                for part in (structured or {}).get("full_text", text).splitlines()
                if part.strip()
            ]

        full_text = str((structured or {}).get("full_text") or "\n".join(line.text for line in lines))
        return OcrResult(
            text=full_text,
            lines=lines,
            words=[],
            engine=self.name,
            meta={
                "model": settings.gemini_model,
                "structured": structured,
                "json_parsed": structured is not None,
            },
            width=width,
            height=height,
        )


def _translate(exc: Exception) -> OcrUnavailable:
    """Turn a google-genai exception into a readable OcrUnavailable with a status code."""
    code = getattr(exc, "code", None)
    if isinstance(code, str):
        code = int(code) if code.isdigit() else None
    message = str(getattr(exc, "message", "") or exc)[:400]
    name = type(exc).__name__
    model = settings.gemini_model

    if isinstance(exc, (TimeoutError,)) or "timeout" in name.lower() or "timed out" in message.lower():
        return OcrUnavailable(
            f"Gemini vision timed out after 90 seconds. Try again or use the local engine. ({message})",
            status_code=504,
        )
    if code in {401, 403}:
        return OcrUnavailable(
            "Gemini rejected the API key. Check GEMINI_API_KEY on the backend. "
            f"(HTTP {code}: {message})",
            status_code=503,
        )
    if code == 429:
        return OcrUnavailable(
            "Gemini quota or rate limit reached. Wait and retry, or switch to the local engine. "
            f"(HTTP 429: {message})",
            status_code=429,
        )
    if code == 404 or "not found" in message.lower() or "unsupported model" in message.lower():
        return OcrUnavailable(
            f"Gemini model '{model}' was not found or is not available to this key. "
            "Run 'python -m app.ocr.gemini_engine --list-models' to see available models, "
            f"then set GEMINI_MODEL. (HTTP {code or 'n/a'}: {message})",
            status_code=503,
        )
    if code in {400, 413, 415}:
        return OcrUnavailable(
            "Gemini could not read this image. It may be corrupt or an unsupported format. "
            f"(HTTP {code}: {message})",
            status_code=422,
        )
    if isinstance(code, int) and code >= 500:
        return OcrUnavailable(
            f"Gemini vision failed with HTTP {code}: {message or 'no detail returned'}",
            status_code=502,
        )
    return OcrUnavailable(
        f"Gemini vision could not be reached ({name}): {message or 'no detail returned'}",
        status_code=502,
    )


def list_models() -> int:
    """Print the model names this key can use. Honest failure when no key is set."""
    try:
        client = _client()
    except OcrUnavailable as exc:
        print(f"Cannot list Gemini models: {exc}")
        return 2
    try:
        models = list(client.models.list())
    except Exception as exc:  # noqa: BLE001
        print(f"Cannot list Gemini models: {_translate(exc)}")
        return 1
    usable = []
    for model in models:
        actions = getattr(model, "supported_actions", None) or []
        if actions and "generateContent" not in actions:
            continue
        name = getattr(model, "name", "") or ""
        usable.append(name.removeprefix("models/"))
    if not usable:
        print("The API returned no models that support generateContent for this key.")
        return 1
    print("Models that support generateContent for this key:")
    for name in sorted(usable):
        print(f"  {name}")
    print(f"\nConfigured default: {settings.gemini_model}")
    return 0


if __name__ == "__main__":
    if "--list-models" in sys.argv:
        sys.exit(list_models())
    print("Usage: python -m app.ocr.gemini_engine --list-models")
    sys.exit(0)
