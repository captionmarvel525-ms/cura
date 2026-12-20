"""Audited medication-line correction. Never silently fixes OCR values."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..compare import serialize_medline
from ..database import get_db
from ..deps import audit, can_access_document, current_user
from ..models import MedLine, User, utcnow
from ..schemas import MedLinePatch

router = APIRouter(tags=["medlines"])


@router.patch("/medlines/{med_id}")
def patch_medline(med_id: int, payload: MedLinePatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    med = db.get(MedLine, med_id)
    if not med or not can_access_document(db, user, med.document_id):
        raise HTTPException(status_code=404, detail="Medication line not found, or you do not have access.")
    updates = payload.model_dump(exclude_unset=True)
    note = updates.pop("note", None)
    if not updates:
        raise HTTPException(status_code=422, detail="No changes were provided.")
    changes = []
    for field, value in updates.items():
        old = getattr(med, field)
        if old != value:
            changes.append(f"{field}: {old!r} → {value!r}")
            setattr(med, field, value)
    if not changes:
        return {"medline": serialize_medline(med), "changed": []}
    med.edited_by = user.id
    med.edited_at = utcnow()
    audit(db, user.name, user.role, "medline.edited", f"medline:{med.id}", (note + " | " if note else "") + "; ".join(changes))
    db.commit()
    db.refresh(med)
    return {"medline": serialize_medline(med), "changed": changes}


@router.post("/medlines/{med_id}/confirm")
def confirm_medline(med_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Human confirmation of an OCR value. The original confidence and audit trail are kept."""
    med = db.get(MedLine, med_id)
    if not med or not can_access_document(db, user, med.document_id):
        raise HTTPException(status_code=404, detail="Medication line not found, or you do not have access.")
    previous = med.confidence
    med.edited_by = user.id
    med.edited_at = utcnow()
    audit(db, user.name, user.role, "medline.confirmed", f"medline:{med.id}", f"OCR confidence {previous:.0%} confirmed by human; value unchanged.")
    db.commit()
    return {"medline": serialize_medline(med), "confirmed": True}
