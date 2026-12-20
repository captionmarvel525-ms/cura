"""Editable profiles. Empty placeholders are valid; new accounts work with no data."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import audit, current_user
from ..models import PatientProfile, User
from ..schemas import clean_text, parse_any_date
from .auth import _user_payload, professionals

router = APIRouter(tags=["profiles"])


@router.get("/profile")
def get_profile(user: User = Depends(current_user)):
    return {"user": _user_payload(user), "demo": False}


@router.patch("/profile")
def patch_profile(payload: dict, user: User = Depends(current_user), db: Session = Depends(get_db)):
    changed = []
    if "name" in payload:
        user.name = clean_text(str(payload["name"]), 120)
        if not user.name:
            raise HTTPException(status_code=422, detail="Name cannot be empty.")
        changed.append("name")
    if "mobile" in payload:
        user.mobile = clean_text(str(payload["mobile"] or ""), 20) or None
        changed.append("mobile")
    if "abha_address" in payload:
        user.abha_address = clean_text(str(payload["abha_address"] or ""), 120) or None
        changed.append("abha_address")
    if "dob" in payload and payload["dob"]:
        user.dob = parse_any_date(payload["dob"])
        changed.append("dob")

    if user.role == "patient":
        profile = user.patient_profile or PatientProfile(user_id=user.id)
        db.add(profile)
        for field in ("sex", "address", "emergency_contact", "language", "accessibility_needs"):
            if field in payload:
                setattr(profile, field, clean_text(str(payload[field] or ""), 500) or None)
                changed.append(field)
    else:
        profile = user.professional_profile
        for field in ("specialty", "facility"):
            if field in payload and profile:
                setattr(profile, field, clean_text(str(payload[field] or ""), 160) or None)
                changed.append(field)

    if not changed:
        raise HTTPException(status_code=422, detail="No editable fields were provided.")
    audit(db, user.name, user.role, "profile.updated", f"user:{user.id}", ", ".join(changed))
    db.commit()
    db.refresh(user)
    return {"user": _user_payload(user), "changed": changed}


router.add_api_route("/professionals", professionals, methods=["GET"], tags=["profiles"])
