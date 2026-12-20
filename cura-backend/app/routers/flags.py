"""Flags, source lines, professional review queue and append-only decisions."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..compare import serialize_flag, source_ref
from ..database import get_db
from ..deps import audit, can_access_flag, current_user, professional_user
from ..models import Document, Flag, MedLine, ReviewDecision, ShareGrant, User
from ..schemas import DecisionIn
from rapidfuzz import fuzz

router = APIRouter(tags=["flags"])


def _sources(db: Session, flag: Flag) -> list[dict]:
    doc_ids = [d for d in (flag.doc_a, flag.doc_b) if d]
    docs = db.query(Document).filter(Document.id.in_(doc_ids or [-1])).all() if doc_ids else []
    entries = []
    for doc in docs:
        for med in doc.medlines:
            if fuzz.token_sort_ratio(med.drug.lower(), flag.drug.lower()) >= 88:
                entries.append({
                    "medline_id": med.id, "document_id": doc.id, "filename": doc.filename, "clinic": doc.clinic,
                    "doc_date": doc.doc_date.isoformat(), "line_no": med.line_no,
                    "source_text": med.source_text, "drug": med.drug, "strength": med.strength,
                    "unit": med.unit, "frequency": med.frequency, "duration_days": med.duration_days,
                    "instructions": med.instructions, "bbox": med.bbox, "confidence": med.confidence,
                    "source_ref": source_ref(doc.id, med.line_no),
                })
    return entries


@router.get("/flags")
def list_flags(
    status: str | None = Query(None),
    patient_id: str | None = Query(None),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Flag)
    if user.role == "patient":
        query = query.filter(Flag.patient_id == user.patient_id)
    else:
        shared_patients = [g.patient_id for g in db.query(ShareGrant).filter(ShareGrant.professional_id == user.id, ShareGrant.status == "active").all()]
        query = query.filter(or_(Flag.assigned_professional_id == user.id, Flag.patient_id.in_(shared_patients or ["-"])))
    if status:
        if status not in {"open", "approved", "rejected", "needs_info"}:
            raise HTTPException(status_code=422, detail="Unknown status filter.")
        query = query.filter(Flag.status == status)
    if patient_id:
        query = query.filter(Flag.patient_id == patient_id)
    flags = query.order_by(Flag.status.asc(), Flag.created_at.desc()).all()
    return {"items": [serialize_flag(f) for f in flags], "count": len(flags)}


@router.get("/flags/{flag_id}")
def get_flag(flag_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    flag = db.get(Flag, flag_id)
    if not flag or not can_access_flag(db, user, flag):
        raise HTTPException(status_code=404, detail="Flag not found, or you do not have access.")
    data = serialize_flag(flag)
    data["sources"] = _sources(db, flag)
    data["decisions"] = [
        {"id": d.id, "decision": d.decision, "comment": d.comment, "professional_id": d.professional_id, "ts": d.ts.isoformat() + "Z"}
        for d in db.query(ReviewDecision).filter(ReviewDecision.flag_id == flag.id).order_by(ReviewDecision.ts.asc()).all()
    ]
    return data


@router.post("/flags/{flag_id}/decision")
@router.post("/review/{flag_id}/decision")
def decide(flag_id: int, payload: DecisionIn, user: User = Depends(professional_user), db: Session = Depends(get_db)):
    flag = db.get(Flag, flag_id)
    if not flag or not can_access_flag(db, user, flag):
        raise HTTPException(status_code=404, detail="Flag not found, or you do not have access.")
    if payload.decision in {"rejected", "needs_info"} and not payload.comment.strip():
        raise HTTPException(status_code=422, detail="Please add a short comment explaining this decision.")
    flag.status = payload.decision
    decision = ReviewDecision(flag_id=flag.id, professional_id=user.id, decision=payload.decision, comment=payload.comment)
    db.add(decision)
    audit(db, user.name, user.role, f"flag.{payload.decision}", f"flag:{flag.id}", f"{flag.drug} · {payload.comment or 'No comment'}")
    db.commit()
    db.refresh(flag)
    return {
        "flag": serialize_flag(flag),
        "decision": {"id": decision.id, "decision": decision.decision, "comment": decision.comment, "ts": decision.ts.isoformat() + "Z"},
    }


@router.get("/review-queue")
def review_queue(user: User = Depends(professional_user), db: Session = Depends(get_db)):
    shared_patients = [g.patient_id for g in db.query(ShareGrant).filter(ShareGrant.professional_id == user.id, ShareGrant.status == "active").all()]
    flags = (
        db.query(Flag)
        .filter(or_(Flag.assigned_professional_id == user.id, Flag.patient_id.in_(shared_patients or ["-"])))
        .order_by(Flag.status.asc(), Flag.created_at.desc()).all()
    )
    patients = []
    for pid in sorted(set(shared_patients)):
        patient = db.query(User).filter(User.patient_id == pid).first()
        if patient:
            docs = db.query(Document).filter(
                Document.patient_id == pid, Document.id.in_(
                    [g.document_id for g in db.query(ShareGrant).filter(ShareGrant.professional_id == user.id, ShareGrant.status == "active").all()]
                )
            ).all()
            patients.append({
                "patient_id": pid, "name": patient.name, "documents": len(docs),
                "open_flags": sum(1 for f in flags if f.patient_id == pid and f.status == "open"),
            })
    return {
        "flags": [serialize_flag(f) for f in flags],
        "shared_patients": patients,
        "counts": {
            "open": sum(1 for f in flags if f.status == "open"),
            "approved": sum(1 for f in flags if f.status == "approved"),
            "rejected": sum(1 for f in flags if f.status == "rejected"),
            "needs_info": sum(1 for f in flags if f.status == "needs_info"),
        },
    }
