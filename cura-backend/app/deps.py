"""Request dependencies: session auth, CSRF, RBAC helpers and audit writing."""
from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .database import get_db
from .models import AuditLog, Flag, ShareGrant, User
from .security import decode_token

MUTATING = {"POST", "PATCH", "PUT", "DELETE"}


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get("cura_session")
    payload = decode_token(token) if token else None
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Please sign in to continue.")
    user = db.get(User, int(payload.get("sub", 0)))
    if not user or user.role != payload.get("role"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Your session is no longer valid. Please sign in again.")
    if request.method in MUTATING:
        header = request.headers.get("x-csrf-token", "")
        cookie = request.cookies.get("cura_csrf", "")
        if not header or not cookie or header != cookie:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Security check failed. Refresh the page and try again.")
    return user


def patient_user(user: User = Depends(current_user)) -> User:
    if user.role != "patient":
        raise HTTPException(status_code=403, detail="This area is for patients only.")
    return user


def professional_user(user: User = Depends(current_user)) -> User:
    if user.role != "professional":
        raise HTTPException(status_code=403, detail="This area is for medical professionals only.")
    return user


def audit(db: Session, actor: str, role: str, action: str, target: str = "", note: str = "") -> AuditLog:
    row = AuditLog(actor=actor, role=role, action=action, target=target, note=note)
    db.add(row)
    db.flush()
    return row


def can_access_patient(db: Session, user: User, patient_id: str) -> bool:
    if user.role == "patient":
        return user.patient_id == patient_id
    if user.role == "professional":
        return db.query(ShareGrant).filter(
            ShareGrant.patient_id == patient_id,
            ShareGrant.professional_id == user.id,
            ShareGrant.status == "active",
        ).first() is not None
    return False


def can_access_document(db: Session, user: User, document_id: int) -> bool:
    from .models import Document

    doc = db.get(Document, document_id)
    if not doc or doc.deleted_at is not None:
        return False
    if user.role == "patient":
        return doc.patient_id == user.patient_id
    return db.query(ShareGrant).filter(
        ShareGrant.document_id == document_id,
        ShareGrant.professional_id == user.id,
        ShareGrant.status == "active",
    ).first() is not None


def can_access_flag(db: Session, user: User, flag: Flag) -> bool:
    if user.role == "patient":
        return user.patient_id == flag.patient_id
    if flag.assigned_professional_id == user.id:
        return True
    return db.query(ShareGrant).filter(
        ShareGrant.patient_id == flag.patient_id,
        ShareGrant.professional_id == user.id,
        ShareGrant.status == "active",
    ).first() is not None


def professional_scope(db: Session, user: User):
    """Document ids visible to a professional."""
    rows = db.query(ShareGrant.document_id).filter(
        ShareGrant.professional_id == user.id, ShareGrant.status == "active"
    ).all()
    return [r[0] for r in rows]
