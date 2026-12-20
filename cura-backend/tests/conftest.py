"""Test harness: a throw-away SQLite database and storage root, seeded once."""
import os
import tempfile
from pathlib import Path

import pytest

_TMP = Path(tempfile.mkdtemp(prefix="cura-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["STORAGE_DIR"] = str(_TMP / "storage")
os.environ["ABHA_VERIFIER"] = "mock"
os.environ["OCR_ENGINE"] = "tesseract"
os.environ["JWT_SECRET"] = "test-secret-not-for-production-32bytes"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    auth_router._attempts.clear()
    yield
    auth_router._attempts.clear()
