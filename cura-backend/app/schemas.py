"""Boundary validation. Invalid input is rejected plainly (or quarantined), never coerced."""
import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

FREQUENCIES = {"OD", "BD", "TDS", "QID", "HS", "PRN", "WEEKLY", "STAT", "NOCTE", "MANE", "UNKNOWN"}
UNITS = {"mg", "ml", "mcg", "g", "iu", "units", "mg/ml", "puff", "drops", "tablet", "capsule"}
FLAG_TYPES = {"DOSE_INCREASED", "DOSE_DECREASED", "FREQUENCY_CHANGED", "NEW_MEDICINE", "NOT_LISTED_LATER", "OUTDATED_COURSE", "LOW_CONFIDENCE", "VERIFIED"}
FLAG_STATUS = {"open", "approved", "rejected", "needs_info"}
CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_text(value: str, max_len: int = 500) -> str:
    """Strip control characters, trim, enforce a hard length limit."""
    if not isinstance(value, str):
        raise ValueError("This value must be text.")
    value = CONTROL_RE.sub("", value).strip()
    if len(value) > max_len:
        raise ValueError(f"Please keep this under {max_len} characters.")
    return value


def normalize_abha(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) != 14:
        raise ValueError("ABHA number must contain exactly 14 digits, for example 12-3456-7890-1234.")
    return digits


def display_abha(digits: str) -> str:
    return f"{digits[:2]}-{digits[2:6]}-{digits[6:10]}-{digits[10:]}"


def parse_any_date(raw) -> date:
    if isinstance(raw, date) and not isinstance(raw, datetime):
        return raw
    if isinstance(raw, datetime):
        return raw.date()
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError("A real date is required.")
    text = raw.strip()
    for fmt in ("%Y-%m-%d", "%d %b %Y", "%d %B %Y", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"'{text}' is not a real date. Use YYYY-MM-DD or DD Mon YYYY.")


class PatientSignup(BaseModel):
    name: str
    abha_number: str
    abha_address: str | None = None
    mobile: str | None = None
    dob: date | None = None
    password: str

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = clean_text(v, 120)
        if not v:
            raise ValueError("Name cannot be empty.")
        return v

    @field_validator("abha_number")
    @classmethod
    def _abha(cls, v: str) -> str:
        return normalize_abha(v)

    @field_validator("abha_address")
    @classmethod
    def _address(cls, v):
        return clean_text(v, 120) if v else None

    @field_validator("mobile")
    @classmethod
    def _mobile(cls, v):
        if not v:
            return None
        v = re.sub(r"[\s\-()]", "", clean_text(v, 24))
        if not re.fullmatch(r"\+[1-9][0-9]{7,14}", v):
            raise ValueError("Use an E.164 mobile number including the country code, for example +919876543210.")
        return v

    @field_validator("password")
    @classmethod
    def _password(cls, v: str) -> str:
        if len(v) < 10:
            raise ValueError("Password must be at least 10 characters.")
        if len(v) > 128:
            raise ValueError("Password must be under 128 characters.")
        return v


class ProfessionalSignup(PatientSignup):
    hpr_id: str
    specialty: str
    facility: str

    @field_validator("hpr_id")
    @classmethod
    def _hpr(cls, v: str) -> str:
        v = clean_text(v, 60)
        if not re.fullmatch(r"[A-Za-z0-9\-]{4,60}", v):
            raise ValueError("HPR ID looks invalid.")
        return v

    @field_validator("specialty", "facility")
    @classmethod
    def _required(cls, v: str) -> str:
        v = clean_text(v, 160)
        if not v:
            raise ValueError("This field is required for professionals.")
        return v


class LoginRequest(BaseModel):
    abha_number: str
    password: str
    portal: Literal["patient", "professional"]

    @field_validator("abha_number")
    @classmethod
    def _abha(cls, v: str) -> str:
        return normalize_abha(v)


class MedLineInput(BaseModel):
    drug: str
    strength: float
    unit: str = "mg"
    frequency: str = "OD"
    duration_days: int | None = None
    start_date: date | None = None
    form: str | None = None
    instructions: str | None = None
    source_text: str = ""

    @field_validator("drug")
    @classmethod
    def _drug(cls, v: str) -> str:
        v = clean_text(v, 160)
        if not v:
            raise ValueError("Drug name cannot be empty.")
        return v

    @field_validator("strength")
    @classmethod
    def _strength(cls, v: float) -> float:
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            raise ValueError("Strength must be a number greater than 0 and below 10000.")
        if not (0 < v < 10000):
            raise ValueError("Strength must be greater than 0 and below 10000.")
        return float(v)

    @field_validator("unit")
    @classmethod
    def _unit(cls, v: str) -> str:
        v = clean_text(v, 30).lower()
        if v not in UNITS:
            raise ValueError(f"Unit must be one of: {', '.join(sorted(UNITS))}.")
        return v

    @field_validator("frequency")
    @classmethod
    def _frequency(cls, v: str) -> str:
        v = clean_text(v, 20).upper()
        if v not in FREQUENCIES:
            raise ValueError(f"Frequency must be one of: {', '.join(sorted(FREQUENCIES))}.")
        return v

    @field_validator("duration_days")
    @classmethod
    def _duration(cls, v):
        if v is None:
            return None
        if isinstance(v, bool) or not isinstance(v, int):
            raise ValueError("Duration must be a whole number of days.")
        if not (0 <= v <= 3650):
            raise ValueError("Duration must be between 0 and 3650 days.")
        return v

    @field_validator("form", "instructions", "source_text")
    @classmethod
    def _optional_text(cls, v):
        return clean_text(v, 1000) if v else v


class MedLinePatch(BaseModel):
    drug: str | None = None
    strength: float | None = None
    unit: str | None = None
    frequency: str | None = None
    duration_days: int | None = None
    start_date: date | None = None
    form: str | None = None
    instructions: str | None = None
    note: str | None = None

    @field_validator("drug")
    @classmethod
    def _drug(cls, v):
        if v is None:
            return v
        v = clean_text(v, 160)
        if not v:
            raise ValueError("Drug name cannot be empty.")
        return v

    @field_validator("strength")
    @classmethod
    def _strength(cls, v):
        if v is None:
            return v
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not (0 < v < 10000):
            raise ValueError("Strength must be greater than 0 and below 10000.")
        return float(v)

    @field_validator("frequency")
    @classmethod
    def _frequency(cls, v):
        if v is None:
            return v
        v = v.upper()
        if v not in FREQUENCIES:
            raise ValueError(f"Frequency must be one of: {', '.join(sorted(FREQUENCIES))}.")
        return v

    @field_validator("duration_days")
    @classmethod
    def _duration(cls, v):
        if v is None:
            return v
        if isinstance(v, bool) or not isinstance(v, int) or not (0 <= v <= 3650):
            raise ValueError("Duration must be between 0 and 3650 days.")
        return v

    @field_validator("note", "instructions", "form")
    @classmethod
    def _text(cls, v):
        return clean_text(v, 1000) if v else v


class DecisionIn(BaseModel):
    decision: Literal["approved", "rejected", "needs_info"]
    comment: str = ""

    @field_validator("comment")
    @classmethod
    def _comment(cls, v: str) -> str:
        return clean_text(v, 2000)


class ShareIn(BaseModel):
    professional_id: int
    document_ids: list[int] = Field(min_length=1, max_length=20)
    flag_ids: list[int] = Field(default_factory=list, max_length=50)
    note: str = ""

    @field_validator("note")
    @classmethod
    def _note(cls, v: str) -> str:
        return clean_text(v, 500)


class ImportRequest(BaseModel):
    content: str
    filename: str = "import.csv"
    format: Literal["csv", "json"] = "csv"
    patient_id: str | None = None
    clinic: str = "Imported data"
    doc_date: date | None = None

    @field_validator("filename")
    @classmethod
    def _filename(cls, v: str) -> str:
        v = clean_text(v, 200)
        if not v:
            raise ValueError("Filename cannot be empty.")
        return v

    @field_validator("content")
    @classmethod
    def _content(cls, v: str) -> str:
        if len(v) > 2_000_000:
            raise ValueError("Import is too large (2 MB maximum).")
        return CONTROL_RE.sub("", v)


class MedicineTemplate(BaseModel):
    drug: str
    strength: float = 0
    unit: str = "mg"
    form: str | None = None
    frequency: str = "OD"
    duration_days: int | None = None
    route: str | None = None
    instructions: str | None = None
    source_doc: int | None = None
    line_no: int | None = None
    bbox: list[float] | None = None
    confidence: float = 1.0
    engine: str = "manual"
    match_note: str | None = None
    source_text: str = ""


class TemplateV1(BaseModel):
    patient_name: str = ""
    age_sex: str = ""
    doc_date: date | None = None
    clinic: str = ""
    doctor_name: str = ""
    doctor_reg_no: str = ""
    medicines: list[MedicineTemplate] = Field(default_factory=list)
