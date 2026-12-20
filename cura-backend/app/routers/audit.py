"""Read-only audit trail plus the patient's 'professionals who edited' cards."""
import re

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import current_user
from ..models import AuditLog, Document, Flag, MedLine, ShareGrant, User

router = APIRouter(tags=["audit"])


def _serialize(row: AuditLog) -> dict:
    return {
        "id": row.id, "ts": row.ts.isoformat() + "Z", "actor": row.actor, "role": row.role,
        "action": row.action, "target": row.target, "note": row.note,
    }


def _scope_ids(db: Session, user: User) -> tuple[set[int], set[int], set[int], set[int]]:
    if user.role == "patient":
        docs = db.query(Document).filter(Document.patient_id == user.patient_id).all()
        flag_ids = {f.id for f in db.query(Flag).filter(Flag.patient_id == user.patient_id).all()}
        grant_ids = {g.id for g in db.query(ShareGrant).filter(ShareGrant.patient_id == user.patient_id).all()}
    else:
        grants = db.query(ShareGrant).filter(
            ShareGrant.professional_id == user.id, ShareGrant.status == "active"
        ).all()
        doc_ids_shared = [g.document_id for g in grants]
        patient_ids = [g.patient_id for g in grants]
        docs = db.query(Document).filter(Document.id.in_(doc_ids_shared or [-1])).all()
        flag_ids = {f.id for f in db.query(Flag).filter(Flag.patient_id.in_(patient_ids or ["-"])).all()}
        grant_ids = {g.id for g in grants}
    doc_ids = {d.id for d in docs}
    med_ids = {m.id for d in docs for m in d.medlines}
    return doc_ids, med_ids, flag_ids, grant_ids


@router.get("/audit")
def list_audit(limit: int = Query(200, ge=1, le=1000), user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).order_by(AuditLog.ts.desc(), AuditLog.id.desc()).all()
    doc_ids, med_ids, flag_ids, grant_ids = _scope_ids(db, user)
    scoped = []
    for row in rows:
        kind, _, raw = row.target.partition(":")
        try:
            ident = int(raw)
        except ValueError:
            ident = -1
        if (kind == "document" and ident in doc_ids) or (kind == "medline" and ident in med_ids) \
           or (kind == "flag" and ident in flag_ids) or (kind == "grant" and ident in grant_ids) \
           or row.actor == user.name:
            scoped.append(row)
    return {"items": [_serialize(r) for r in scoped[:limit]], "count": len(scoped), "append_only": True}


@router.get("/audit/professionals")
def professional_edits(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role != "patient":
        return {"items": [], "empty": "Only patients see this view."}
    docs = {d.id: d for d in db.query(Document).filter(Document.patient_id == user.patient_id).all()}
    med_owner = {m.id: d for d in docs.values() for m in d.medlines}
    rows = (
        db.query(AuditLog)
        .filter(AuditLog.role == "professional", AuditLog.action.in_(["medline.edited", "medline.confirmed"]))
        .order_by(AuditLog.ts.desc()).all()
    )
    items = []
    for row in rows:
        match = re.search(r"medline:(\d+)", row.target)
        if not match:
            continue
        med_id = int(match.group(1))
        doc = med_owner.get(med_id)
        if not doc:
            continue
        med = db.get(MedLine, med_id)
        professional = db.query(User).filter(User.name == row.actor, User.role == "professional").first()
        profile = professional.professional_profile if professional else None
        items.append({
            "id": row.id, "name": row.actor,
            "specialty": profile.specialty if profile else None,
            "facility": profile.facility if profile else None,
            "hpr_id": profile.hpr_id if profile else None,
            "what": f"{med.drug if med else 'Medication line'} · {doc.filename} · {row.note}",
            "action": row.action, "when": row.ts.isoformat() + "Z",
        })
    return {"items": items, "empty": "No professional has edited your prescriptions yet." if not items else None}
