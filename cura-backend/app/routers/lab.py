"""C04 import pipeline: validate every row, quarantine bad rows, keep good rows, never crash."""
import csv
import io
import json
import re
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from ..config import BASE_DIR
from ..database import get_db
from ..deps import audit, patient_user
from ..models import Document, Flag, MedLine, Quarantine, User
from ..schemas import ImportRequest, MedLineInput, clean_text, parse_any_date

router = APIRouter(tags=["lab"])
SAMPLE_BAD = BASE_DIR / "samples" / "sample_bad.csv"


def _rows(req: ImportRequest) -> list[tuple[str, dict]]:
    if req.format == "json":
        try:
            data = json.loads(req.content)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=422, detail=f"The JSON is malformed: {exc.msg} (line {exc.lineno}).") from exc
        if not isinstance(data, list):
            raise HTTPException(status_code=422, detail="The JSON import must be an array of medicine rows.")
        return [(f"item {i}", row if isinstance(row, dict) else {"_value": row}) for i, row in enumerate(data, start=1)]
    try:
        reader = csv.DictReader(io.StringIO(req.content))
        if not reader.fieldnames:
            raise HTTPException(status_code=422, detail="The CSV needs a header row with at least 'drug' and 'strength'.")
        return [(f"row {i}", {str(k).strip().lower(): v for k, v in row.items() if k is not None})
                for i, row in enumerate(reader, start=2)]
    except csv.Error as exc:
        raise HTTPException(status_code=422, detail=f"The CSV is malformed near line {getattr(exc, 'line_num', '?')}.") from exc


def _number(value):
    if isinstance(value, bool) or value is None:
        raise ValueError("Strength must be a number greater than 0 and below 10000.")
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str) and re.fullmatch(r"[+-]?\d+(\.\d+)?", value.strip()):
        return float(value)
    raise ValueError(f"Strength must be a number greater than 0 and below 10000 (received {value!r}).")


def run_import(db: Session, user: User, req: ImportRequest) -> dict:
    before = {
        "documents": db.query(Document).filter(Document.patient_id == user.patient_id).count(),
        "medlines": db.query(MedLine).join(Document).filter(Document.patient_id == user.patient_id).count(),
        "quarantine": db.query(Quarantine).filter(Quarantine.patient_id == user.patient_id).count(),
    }
    rows = _rows(req)
    if len(rows) > 2000:
        raise HTTPException(status_code=413, detail="Please import at most 2000 rows at a time.")
    valid: list[MedLineInput] = []
    quarantined: list[dict] = []
    seen: set[tuple] = set()
    default_date = req.doc_date or date.today()

    for row_ref, row in rows:
        source = clean_text(req.filename, 160) or "import"
        original = json.dumps(row, ensure_ascii=False, default=str)[:2000]
        try:
            if "_value" in row:
                raise ValueError("Each JSON row must be an object.")
            raw_date = row.get("date") or row.get("doc_date") or row.get("start_date")
            row_date = parse_any_date(raw_date) if raw_date not in (None, "") else default_date
            med = MedLineInput(
                drug=row.get("drug") or "",
                strength=_number(row.get("strength")),
                unit=(row.get("unit") or "mg"),
                frequency=(row.get("frequency") or "OD"),
                duration_days=int(row["duration_days"]) if row.get("duration_days") not in (None, "") else None,
                start_date=row_date,
                form=row.get("form"),
                instructions=row.get("instructions"),
                source_text=json.dumps(row, ensure_ascii=False)[:1000],
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if isinstance(exc, ValidationError):
                errors = exc.errors()
                reason = str(errors[0].get("msg", "Invalid row")).replace("Value error, ", "")
            else:
                reason = str(exc)
            quarantined.append({"row_ref": row_ref, "reason": reason, "original_value": original})
            db.add(Quarantine(patient_id=user.patient_id, source=source, row_ref=row_ref, reason=reason, original_value=original))
            audit(db, user.name, user.role, "import.quarantined", f"{source}:{row_ref}", reason)
            continue
        key = (med.drug.strip().lower(), med.strength, med.frequency)
        if key in seen:
            reason = "Duplicate row: same drug, strength and frequency already appeared in this import."
            quarantined.append({"row_ref": row_ref, "reason": reason, "original_value": original})
            db.add(Quarantine(patient_id=user.patient_id, source=source, row_ref=row_ref, reason=reason, original_value=original))
            audit(db, user.name, user.role, "import.quarantined", f"{source}:{row_ref}", reason)
            continue
        seen.add(key)
        valid.append(med)

    document = None
    if valid:
        doc_date = default_date
        document = Document(
            patient_id=user.patient_id, uploaded_by=user.id, clinic=clean_text(req.clinic, 160) or "Imported data",
            doc_date=doc_date, filename=f"{clean_text(req.filename, 120)}.import", storage_key="",
            sha256="import-" + str(abs(hash(req.content))), mime="text/csv", version=1,
            tags=["import"], ocr_engine="import", ocr_status="parsed", raw_text=req.content[:100000],
        )
        db.add(document)
        db.flush()
        for index, med in enumerate(valid, start=1):
            db.add(MedLine(
                document_id=document.id, line_no=index, drug=med.drug, strength=med.strength,
                unit=med.unit, form=med.form, frequency=med.frequency, duration_days=med.duration_days,
                start_date=med.start_date, instructions=med.instructions, source_text=med.source_text,
                confidence=1.0,
            ))
        audit(db, user.name, user.role, "import.completed", f"document:{document.id}",
              f"{len(valid)} saved, {len(quarantined)} quarantined from {req.filename}.")

    db.commit()
    db.refresh(document) if document else None
    after = {
        "documents": db.query(Document).filter(Document.patient_id == user.patient_id).count(),
        "medlines": db.query(MedLine).join(Document).filter(Document.patient_id == user.patient_id).count(),
        "quarantine": db.query(Quarantine).filter(Quarantine.patient_id == user.patient_id).count(),
    }
    return {
        "saved": len(valid), "quarantined": len(quarantined), "total": len(rows),
        "document_id": document.id if document else None, "before": before, "after": after,
        "items": quarantined,
        "message": f"{len(valid)} saved, {len(quarantined)} quarantined.",
    }


@router.post("/import")
def import_data(payload: ImportRequest, user: User = Depends(patient_user), db: Session = Depends(get_db)):
    return run_import(db, user, payload)


@router.post("/lab/inject-bad-data")
def inject_bad(user: User = Depends(patient_user), db: Session = Depends(get_db)):
    if not SAMPLE_BAD.exists():
        raise HTTPException(status_code=500, detail="The sample dataset is missing from the server.")
    req = ImportRequest(
        content=SAMPLE_BAD.read_text(encoding="utf-8"), filename="sample_bad.csv",
        format="csv", clinic="Constraint lab", doc_date=date.today(),
    )
    return run_import(db, user, req)


@router.get("/lab/stats")
def lab_stats(user: User = Depends(patient_user), db: Session = Depends(get_db)):
    doc_ids = [d.id for d in db.query(Document).filter(Document.patient_id == user.patient_id).all()]
    return {
        "counts": {
            "documents": len(doc_ids),
            "medlines": db.query(MedLine).filter(MedLine.document_id.in_(doc_ids or [-1])).count(),
            "flags": db.query(Flag).filter(Flag.patient_id == user.patient_id).count(),
            "quarantine": db.query(Quarantine).filter(Quarantine.patient_id == user.patient_id).count(),
        },
        "sample_bad": "/samples/sample_bad.csv",
        "validation_rules": [
            "Drug cannot be empty.", "Strength must be > 0 and < 10000.",
            "Frequency must be one of the known set.", "Dates must be real (32 Oct is rejected).",
            "Duplicate rows are quarantined, not stored twice.",
            "Strength values are never coerced or made positive.",
        ],
    }
