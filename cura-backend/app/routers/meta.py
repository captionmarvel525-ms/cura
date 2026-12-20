"""Health, scoped metadata and synthetic sample files."""
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..config import BASE_DIR, settings
from ..database import get_db
from ..deps import current_user
from ..models import Document, Flag, MedLine, Quarantine, ShareGrant, User

router = APIRouter(tags=["meta"])
SAMPLES = BASE_DIR / "samples"


@router.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {"status": "ok", "db": "ok"}
    except Exception:
        return {"status": "degraded", "db": "error"}


@router.get("/meta")
def meta(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role == "patient":
        docs = db.query(Document).filter(Document.patient_id == user.patient_id, Document.deleted_at.is_(None)).all()
        doc_ids = [d.id for d in docs]
        medlines = db.query(MedLine).filter(MedLine.document_id.in_(doc_ids or [-1])).count()
        flags = db.query(Flag).filter(Flag.patient_id == user.patient_id).all()
        quarantine_count = db.query(Quarantine).filter(Quarantine.patient_id == user.patient_id).count()
    else:
        grants = db.query(ShareGrant).filter(ShareGrant.professional_id == user.id, ShareGrant.status == "active").all()
        shared_ids = [g.document_id for g in grants]
        shared_patients = [g.patient_id for g in grants]
        docs = db.query(Document).filter(Document.id.in_(shared_ids or [-1])).all()
        medlines = db.query(MedLine).filter(MedLine.document_id.in_(shared_ids or [-1])).count()
        flags = db.query(Flag).filter(Flag.assigned_professional_id == user.id).all()
        quarantine_count = db.query(Quarantine).filter(Quarantine.patient_id.in_(shared_patients or ["-"])).count()
    return {
        "app": "Cura", "version": settings.version, "synthetic": True,
        "patient_id": user.patient_id,
        "counts": {
            "documents": len(docs), "medlines": medlines, "flags": len(flags),
            "open_flags": sum(1 for f in flags if f.status == "open"),
            "quarantine": quarantine_count,
        },
        "config": {
            "storage_backend": settings.storage_backend, "ocr_engine": settings.ocr_engine,
            "abha_verifier": settings.abha_verifier,
        },
        "sample_files": {"bad_csv": "/samples/sample_bad.csv", "images": ["/samples/handwriting_1.png", "/samples/handwriting_2.png", "/samples/handwriting_3.png"]},
        "demo_password": settings.demo_password,
    }


@router.get("/samples/{name}")
def sample_file(name: str):
    safe = Path(name).name
    path = (SAMPLES / safe).resolve()
    if not path.is_file() or not path.is_relative_to(SAMPLES.resolve()):
        raise HTTPException(status_code=404, detail="Sample not found.")
    media = "text/csv" if safe.endswith(".csv") else "image/png" if safe.endswith(".png") else "application/json"
    return FileResponse(path, media_type=media, filename=safe)
