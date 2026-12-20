"""Passwords, JWTs, CSRF and the pluggable ABHA identity verifier."""
import secrets
from datetime import datetime, timedelta, timezone
from typing import Protocol

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, VerificationError, InvalidHashError

from .config import settings

_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return _hasher.verify(hashed, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def create_token(user_id: int, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "role": role,
        "iat": now,
        "exp": now + timedelta(minutes=settings.session_ttl_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        return None


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


class AbhaVerifier(Protocol):
    def verify(self, abha_number: str) -> dict:
        ...


class MockAbhaVerifier:
    def verify(self, abha_number: str) -> dict:
        return {"verified": True, "provider": "mock", "abha_number": abha_number, "message": "ABHA verified in mock mode."}


class AbdmAbhaVerifier:
    """ABDM sandbox stub. Replace with real ABDM session calls."""

    def verify(self, abha_number: str) -> dict:
        # TODO: ABDM sandbox verification.
        return {"verified": False, "provider": "abdm", "abha_number": abha_number, "message": "ABDM verifier is not configured."}


def abha_verifier() -> AbhaVerifier:
    return AbdmAbhaVerifier() if settings.abha_verifier == "abdm" else MockAbhaVerifier()
