"""Runtime configuration. Every value has a zero-config local default."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _env(name: str, default: str) -> str:
    value = os.getenv(name)
    return default if value is None or value == "" else value


def _bool(name: str, default: bool) -> bool:
    return _env(name, str(default)).lower() in {"1", "true", "yes", "on"}


def _database_url() -> str:
    """Accept the URL shapes hosting providers emit and pick the psycopg driver."""
    value = _env("DATABASE_URL", f"sqlite:///{(BASE_DIR / 'cura.db').as_posix()}")
    if value.startswith("postgres://"):
        return "postgresql+psycopg://" + value[len("postgres://"):]
    if value.startswith("postgresql://") and "+" not in value.split("://", 1)[0]:
        return "postgresql+psycopg://" + value[len("postgresql://"):]
    return value


class Settings:
    app_name = "Cura"
    version = "1.0.0"

    database_url = _database_url()
    storage_backend = _env("STORAGE_BACKEND", "local").lower()
    storage_dir = Path(_env("STORAGE_DIR", str(BASE_DIR / "storage")))
    s3_bucket = _env("S3_BUCKET", "")
    aws_region = _env("AWS_REGION", "ap-south-1")

    ocr_engine = _env("OCR_ENGINE", "auto").lower()
    tesseract_cmd = _env("TESSERACT_CMD", "")
    gemini_api_key = _env("GEMINI_API_KEY", "")
    # New API keys should use a current model. Google's model docs (Nov 2026)
    # recommend Gemini 3.5 Flash-Lite for new projects; 2.5 models are limited
    # to existing users. Override with GEMINI_MODEL after checking your key.
    gemini_model = _env("GEMINI_MODEL", "gemini-3.5-flash-lite")
    gemini_api_base = _env("GEMINI_API_BASE", "").rstrip("/")
    abha_verifier = _env("ABHA_VERIFIER", "mock").lower()

    jwt_secret = _env("JWT_SECRET", "cura-local-dev-secret-change-me-please")
    jwt_algorithm = "HS256"
    session_ttl_minutes = int(_env("SESSION_TTL_MINUTES", "480"))
    default_cors = "http://localhost:5173,http://127.0.0.1:5173,http://172.19.192.1:5173"
    cors_origins = [o.strip() for o in _env("CORS_ORIGINS", default_cors).split(",") if o.strip()]
    # Development on a phone or another laptop needs the LAN address without editing .env.
    cors_origin_regex = _env(
        "CORS_ORIGIN_REGEX",
        r"https?://(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?",
    )

    cookie_name = "cura_session"
    csrf_cookie = "cura_csrf"
    cookie_secure = _bool("COOKIE_SECURE", False)
    cookie_samesite = _env("COOKIE_SAMESITE", "lax")

    max_upload_bytes = 10 * 1024 * 1024
    allowed_mimes = {"image/png", "image/jpeg", "image/jpg", "application/pdf"}
    max_login_failures = 5
    lockout_minutes = 15
    low_confidence = 0.8

    demo_password = "Demo@12345"


settings = Settings()


def ensure_dirs() -> None:
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    (BASE_DIR / "samples").mkdir(parents=True, exist_ok=True)
