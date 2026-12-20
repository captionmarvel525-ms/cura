"""Patient-controlled ShareGrant lifecycle. Professionals see only actively shared documents."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import audit, patient_user, current_user
from ..models import Document, Flag, ShareGrant, User, utcnow
from ..schemas import ShareIn

router = APIRouter(tags=["sharing"])


def _grant_payload(grant: ShareGrant, db: Session) -> dict:
    doc = db.get(Document, grant.document_id)
    pro = db.get(User, grant.professional_id)
    profile = pro.professional_profile if pro else None
    return {
        "id": grant.id, "patient_id": grant.patient_id, "professional_id": grant.professional_id,
        "professional_name": pro.name if pro else None,
        "specialty": profile.specialty if profile else None,
        "facility": profile.facility if profile else None,
        "hpr_id": profile.hpr_id if profile else None,
        "document_id": grant.document_id,
        "document": {"id": doc.id, "filename": doc.filename, "clinic": doc.clinic, "doc_date": doc.doc_date.isoformat()} if doc else None,
        "status": grant.status,
        "created_at": grant.created_at.isoformat() + "Z",
        "revoked_at": grant.revoked_at.isoformat() + "Z" if grant.revoked_at else None,
    }


@router.post("/sharing", status_code=201)
def share(payload: ShareIn, user: User = Depends(patient_user), db: Session = Depends(get_db)):
    professional = db.get(User, payload.professional_id)
    if not professional or professional.role != "professional":
        raise HTTPException(status_code=404, detail="That medical professional was not found.")
    docs = db.query(Document).filter(
        Document.id.in_(payload.document_ids), Document.patient_id == user.patient_id, Document.deleted_at.is_(None)
    ).all()
    if len(docs) != len(set(payload.document_ids)):
        raise HTTPException(status_code=403, detail="You can only share your own documents.")
    created = []
    for doc in docs:
        grant = db.query(ShareGrant).filter(
            ShareGrant.patient_id == user.patient_id, ShareGrant.professional_id == professional.id,
            ShareGrant.document_id == doc.id,
        ).first()
        if grant:
            grant.status = "active"
            grant.revoked_at = None
        else:
            grant = ShareGrant(patient_id=user.patient_id, professional_id=professional.id, document_id=doc.id)
            db.add(grant)
        db.flush()
        created.append(grant)
    assigned = 0
    if payload.flag_ids:
        flags = db.query(Flag).filter(Flag.id.in_(payload.flag_ids), Flag.patient_id == user.patient_id).all()
        for flag in flags:
            flag.assigned_professional_id = professional.id
            assigned += 1
    audit(db, user.name, user.role, "sharing.created", f"professional:{professional.id}",
          f"{len(created)} document(s) shared; {assigned} flag(s) assigned. {payload.note}".strip())
    db.commit()
    return {
        "grants": [_grant_payload(g, db) for g in created],
        "flags_assigned": assigned,
        "message": f"Shared with {professional.name}. They can now review the selected records.",
    }


@router.get("/sharing")
def list_sharing(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role == "patient":
        grants = db.query(ShareGrant).filter(ShareGrant.patient_id == user.patient_id).order_by(ShareGrant.created_at.desc()).all()
        return {"grants": [_grant_payload(g, db) for g in grants], "count": len(grants)}

    grants = db.query(ShareGrant).filter(ShareGrant.professional_id == user.id, ShareGrant.status == "active").all()
    by_patient: dict[str, dict] = {}
    for grant in grants:
        patient = db.query(User).filter(User.patient_id == grant.patient_id).first()
        entry = by_patient.setdefault(grant.patient_id, {
            "patient_id": grant.patient_id, "name": patient.name if patient else grant.patient_id,
            "documents": [], "grant_ids": [],
        })
        doc = db.get(Document, grant.document_id)
        if doc:
            entry["documents"].append({"id": doc.id, "filename": doc.filename, "clinic": doc.clinic, "doc_date": doc.doc_date.isoformat()})
        entry["grant_ids"].append(grant.id)
    return {"shared_patients": list(by_patient.values())}


@router.delete("/sharing/{grant_id}")
def revoke(grant_id: int, user: User = Depends(patient_user), db: Session = Depends(get_db)):
    grant = db.get(ShareGrant, grant_id)
    if not grant or grant.patient_id != user.patient_id:
        raise HTTPException(status_code=404, detail="Share not found.")
    grant.status = "revoked"
    grant.revoked_at = utcnow()
    # Unassign flags tied to this document that were assigned to this professional.
    db.query(Flag).filter(
        Flag.patient_id == user.patient_id,
        Flag.assigned_professional_id == grant.professional_id,
    ).update({"assigned_professional_id": None})
    audit(db, user.name, user.role, "sharing.revoked", f"grant:{grant.id}", "Patient revoked access.")
    db.commit()
    return {"ok": True, "revoked": grant.id}
