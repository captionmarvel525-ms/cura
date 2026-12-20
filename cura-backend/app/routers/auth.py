"""Auth portals: password sign-in, single-stage signup, lockout and audit events."""
import time
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import audit, current_user
from ..models import PatientProfile, ProfessionalProfile, User, utcnow
from ..schemas import LoginRequest, PatientSignup, ProfessionalSignup
from ..security import abha_verifier, create_token, hash_password, verify_password, new_csrf_token

router = APIRouter(prefix="/auth", tags=["auth"])

# Tiny in-process rate limiter (per IP). slowapi is wired in main for global limits.
_attempts: dict[str, list[float]] = {}


def _rate_limit(request: Request, bucket: str, limit: int, window: int) -> None:
    key = f"{bucket}:{request.client.host if request.client else 'local'}"
    now = time.time()
    hits = [t for t in _attempts.get(key, []) if now - t < window]
    if len(hits) >= limit:
        raise HTTPException(status_code=429, detail="Too many attempts. Please wait a few minutes and try again.")
    hits.append(now)
    _attempts[key] = hits


def _set_session(response: Response, user: User) -> str:
    token = create_token(user.id, user.role)
    csrf = new_csrf_token()
    common = {"httponly": False, "secure": settings.cookie_secure, "samesite": settings.cookie_samesite, "max_age": settings.session_ttl_minutes * 60, "path": "/"}
    response.set_cookie(settings.cookie_name, token, httponly=True, secure=settings.cookie_secure, samesite=settings.cookie_samesite, max_age=settings.session_ttl_minutes * 60, path="/")
    response.set_cookie(settings.csrf_cookie, csrf, **common)
    return csrf


def _user_payload(user: User) -> dict:
    profile = user.patient_profile or user.professional_profile
    return {
        "id": user.id, "role": user.role, "patient_id": user.patient_id,
        "abha_number": f"{user.abha_number[:2]}-{user.abha_number[2:6]}-{user.abha_number[6:10]}-{user.abha_number[10:]}",
        "abha_address": user.abha_address, "name": user.name, "mobile": user.mobile,
        "dob": user.dob.isoformat() if user.dob else None,
        "patient_profile": _profile_dict(profile) if user.role == "patient" else None,
        "professional_profile": _profile_dict(profile) if user.role == "professional" else None,
    }


def _profile_dict(profile) -> dict | None:
    if not profile:
        return None
    if isinstance(profile, PatientProfile):
        return {"sex": profile.sex, "address": profile.address, "emergency_contact": profile.emergency_contact, "language": profile.language, "accessibility_needs": profile.accessibility_needs}
    return {"hpr_id": profile.hpr_id, "specialty": profile.specialty, "facility": profile.facility, "verified": profile.verified}


def _signup(payload: PatientSignup | ProfessionalSignup, role: str, request: Request, response: Response, db: Session):
    _rate_limit(request, "signup", 10, 60)
    if db.query(User).filter(User.abha_number == payload.abha_number).first():
        raise HTTPException(status_code=409, detail="An account already exists for this ABHA number. Try signing in.")
    verified = abha_verifier().verify(payload.abha_number)
    if not verified.get("verified"):
        raise HTTPException(status_code=400, detail=verified.get("message", "ABHA could not be verified."))

    data = payload.model_dump(mode="json")
    password = data.pop("password")
    user = User(
        role=role, abha_number=data["abha_number"], abha_address=data.get("abha_address"),
        name=data["name"], mobile=data.get("mobile"),
        dob=datetime.strptime(data["dob"], "%Y-%m-%d").date() if data.get("dob") else None,
        password_hash=hash_password(password),
    )
    db.add(user)
    db.flush()
    if role == "patient":
        user.patient_id = f"pat_{user.id:03d}"
        db.add(PatientProfile(user_id=user.id))
    else:
        db.add(ProfessionalProfile(
            user_id=user.id, hpr_id=data.get("hpr_id"), specialty=data.get("specialty"),
            facility=data.get("facility"), verified=True,
        ))
    audit(db, user.name, user.role, "auth.signup", f"user:{user.id}", f"{role.title()} account created.")
    db.commit()
    db.refresh(user)
    csrf = _set_session(response, user)
    return {"user": _user_payload(user), "csrf_token": csrf}


@router.post("/signup/patient", status_code=201)
def signup_patient(payload: PatientSignup, request: Request, response: Response, db: Session = Depends(get_db)):
    return _signup(payload, "patient", request, response, db)


@router.post("/signup/professional", status_code=201)
def signup_professional(payload: ProfessionalSignup, request: Request, response: Response, db: Session = Depends(get_db)):
    return _signup(payload, "professional", request, response, db)


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    _rate_limit(request, "login", 20, 60)
    user = db.query(User).filter(User.abha_number == payload.abha_number).first()
    generic = "ABHA number or password is incorrect."
    if not user:
        raise HTTPException(status_code=401, detail=generic)
    if user.role != payload.portal:
        raise HTTPException(status_code=403, detail=f"This ABHA is registered as a {user.role}. Use the {user.role} portal.")
    now = utcnow()
    if user.locked_until and user.locked_until > now:
        minutes = max(1, int((user.locked_until - now).total_seconds() // 60) + 1)
        raise HTTPException(status_code=423, detail=f"Too many failed attempts. Try again in {minutes} minute(s).")
    if not verify_password(payload.password, user.password_hash):
        user.failed_attempts += 1
        audit(db, user.name, user.role, "auth.failed", f"user:{user.id}", "Incorrect password.")
        if user.failed_attempts >= settings.max_login_failures:
            user.locked_until = now + timedelta(minutes=settings.lockout_minutes)
            user.failed_attempts = 0
            audit(db, user.name, user.role, "auth.locked", f"user:{user.id}", f"Locked for {settings.lockout_minutes} minutes.")
            db.commit()
            raise HTTPException(status_code=423, detail=f"Too many failed attempts. Locked for {settings.lockout_minutes} minutes.")
        db.commit()
        raise HTTPException(status_code=401, detail=generic)

    user.failed_attempts = 0
    user.locked_until = None
    csrf = _set_session(response, user)
    audit(db, user.name, user.role, "auth.login", f"user:{user.id}", "Password sign-in completed.")
    db.commit()
    return {"user": _user_payload(user), "csrf_token": csrf}


@router.post("/logout")
def logout(response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    audit(db, user.name, user.role, "auth.logout", f"user:{user.id}", "Session cleared.")
    db.commit()
    response.delete_cookie(settings.cookie_name, path="/")
    response.delete_cookie(settings.csrf_cookie, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(current_user)):
    return {"user": _user_payload(user)}


@router.get("/demo-accounts")
def demo_accounts(db: Session = Depends(get_db)):
    users = db.query(User).filter(User.role.in_(["patient", "professional"])).order_by(User.id).all()
    return {
        "password": settings.demo_password,
        "accounts": [
            {"role": u.role, "name": u.name, "abha_number": f"{u.abha_number[:2]}-{u.abha_number[2:6]}-{u.abha_number[6:10]}-{u.abha_number[10:]}", "patient_id": u.patient_id}
            for u in users[:6]
        ],
        "note": "Synthetic accounts. Sign in with the ABHA number and password only.",
    }


@router.get("/professionals")
def professionals(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.query(User).filter(User.role == "professional").all()
    return {"items": [
        {
            "id": u.id, "name": u.name,
            "specialty": u.professional_profile.specialty if u.professional_profile else None,
            "facility": u.professional_profile.facility if u.professional_profile else None,
            "hpr_id": u.professional_profile.hpr_id if u.professional_profile else None,
            "verified": u.professional_profile.verified if u.professional_profile else False,
        }
        for u in rows
    ]}
