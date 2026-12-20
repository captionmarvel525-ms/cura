"""Append-only quarantine view. There is deliberately no edit or delete route."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import current_user
from ..models import Quarantine, ShareGrant, User

router = APIRouter(tags=["quarantine"])


@router.get("/quarantine")
def list_quarantine(limit: int = Query(200, ge=1, le=1000), user: User = Depends(current_user), db: Session = Depends(get_db)):
    query = db.query(Quarantine)
    if user.role == "patient":
        query = query.filter(Quarantine.patient_id == user.patient_id)
    else:
        shared = [g.patient_id for g in db.query(ShareGrant).filter(
            ShareGrant.professional_id == user.id, ShareGrant.status == "active"
        ).all()]
        query = query.filter(Quarantine.patient_id.in_(shared or ["-"]))
    rows = query.order_by(Quarantine.ts.desc(), Quarantine.id.desc()).limit(limit).all()
    return {
        "items": [
            {
                "id": r.id, "source": r.source, "row_ref": r.row_ref, "reason": r.reason,
                "original_value": r.original_value, "ts": r.ts.isoformat() + "Z",
            }
            for r in rows
        ],
        "count": len(rows), "append_only": True,
    }
