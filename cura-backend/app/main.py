"""Cura API entry point. Run: uvicorn app.main:app --reload"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import ensure_dirs, settings
from .database import Base, SessionLocal, engine
from .routers import audit, auth, documents, flags, lab, medlines, meta, ocrlab, patients, profiles, quarantine, sharing
from .seed import ensure_seed

logger = logging.getLogger("cura")
logger.setLevel(logging.INFO)


def _first_message(errors) -> str:
    if not errors:
        return "Please check the values you entered."
    first = errors[0]
    message = str(first.get("msg", "Invalid value.")).replace("Value error, ", "")
    location = [str(p) for p in first.get("loc", []) if p not in {"body", "query", "path"}]
    return f"{location[-1]}: {message}" if location else message


def startup_checks() -> None:
    """Print honest, actionable diagnostics instead of failing silently later."""
    logger.info("OCR engine setting: %s", settings.ocr_engine)
    logger.info("CORS origins: %s", ", ".join(settings.cors_origins) or "(none)")
    logger.info("CORS origin regex: %s", settings.cors_origin_regex or "(none)")

    if settings.jwt_secret.startswith("cura-local-dev") and settings.cookie_secure:
        logger.warning("JWT_SECRET is still the development default. Set a long random value before deploying.")

    if not settings.gemini_api_key:
        logger.warning(
            "GEMINI_API_KEY is not set. Handwritten OCR will use local EasyOCR, then Tesseract as a last resort."
        )
    else:
        logger.info("Gemini vision configured with model %s.", settings.gemini_model)

    try:
        import importlib.util

        if importlib.util.find_spec("easyocr"):
            logger.info("EasyOCR package is installed (local pretrained model; first run downloads weights).")
        else:
            logger.warning("EasyOCR is not installed. Install it with 'pip install easyocr'.")
    except Exception as exc:  # noqa: BLE001 - optional local model
        logger.warning("EasyOCR availability could not be checked (%s).", exc)

    try:
        from .ocr.tesseract_engine import tesseract_version

        logger.info("Tesseract available: %s", tesseract_version())
    except Exception as exc:  # noqa: BLE001 - we want any local failure to be visible
        logger.warning(
            "Tesseract is not available (%s). It is only a last-resort fallback; TESSERACT_CMD can point at "
            r"tesseract.exe, for example C:\Program Files\Tesseract-OCR\tesseract.exe.",
            exc,
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_dirs()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_seed(db)
    finally:
        db.close()
    startup_checks()
    yield


app = FastAPI(title="Cura API", version=settings.version, lifespan=lifespan,
              description="Medication reconciliation. Synthetic data only. Not medical advice.")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=()"
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"detail": _first_message(exc.errors())})


for router in (auth.router, meta.router, documents.router, medlines.router, patients.router,
               flags.router, sharing.router, audit.router, quarantine.router, lab.router, ocrlab.router, profiles.router):
    app.include_router(router)


@app.get("/")
def root():
    return {"app": "Cura", "docs": "/docs", "health": "/health", "synthetic": True, "message": "Synthetic data. Not medical advice."}
