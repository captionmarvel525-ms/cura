"""Deterministic medication reconciliation. No LLM, no automatic resolutions."""
from datetime import date, timedelta

from rapidfuzz import fuzz
from sqlalchemy.orm import Session

from .config import settings
from .models import Document, Flag, MedLine, utcnow
from .ocr.parser import normalize_drug

FLAG_LABELS = {
    "DOSE_INCREASED": "Strength is higher in the newer document",
    "DOSE_DECREASED": "Strength is lower in the newer document",
    "FREQUENCY_CHANGED": "Frequency differs between visits",
    "NEW_MEDICINE": "Only listed in the latest prescription",
    "NOT_LISTED_LATER": "Not listed in newer prescription. Clinician to confirm.",
    "OUTDATED_COURSE": "Recorded course ended before the latest visit",
    "LOW_CONFIDENCE": "OCR confidence below 80%",
    "VERIFIED": "All recorded values agree",
}


def source_ref(doc_id: int, line_no: int) -> str:
    return f"Doc{doc_id}:L{line_no}"


def _entry(med: MedLine, doc: Document) -> dict:
    return {
        "medline_id": med.id, "document_id": doc.id, "doc_date": doc.doc_date.isoformat() if doc.doc_date else None,
        "clinic": doc.clinic, "filename": doc.filename, "drug": med.drug, "strength": med.strength, "unit": med.unit,
        "form": med.form, "frequency": med.frequency, "duration_days": med.duration_days,
        "start_date": med.start_date.isoformat() if med.start_date else None,
        "instructions": med.instructions, "line_no": med.line_no, "source_text": med.source_text,
        "bbox": med.bbox, "confidence": med.confidence,
        "source_ref": source_ref(doc.id, med.line_no),
    }


def _group_medicines(rows: list[tuple[MedLine, Document]]) -> list[dict]:
    """Group exact names, then merge likely spelling variants (RapidFuzz >= 90, never auto-fix a value)."""
    groups: list[dict] = []
    for med, doc in sorted(rows, key=lambda pair: (pair[1].doc_date, pair[0].line_no)):
        key = normalize_drug(med.drug)
        target = None
        for group in groups:
            if group["key"] == key or fuzz.token_sort_ratio(group["key"], key) >= 90:
                target = group
                break
        if target is None:
            target = {"key": key, "label": med.drug, "entries": []}
            groups.append(target)
        target["entries"].append(_entry(med, doc))
        if med.drug != target["label"] and fuzz.token_sort_ratio(med.drug, target["label"]) > 92:
            target["label"] = med.drug
    return groups


def _flag_specs(label: str, entries: list[dict], docs: list[Document]) -> list[dict]:
    """Build flag proposals for one medicine group. Detail always names both sources."""
    latest = docs[-1]
    ordered = sorted(entries, key=lambda e: e["doc_date"] or "")
    by_doc: dict[int, dict] = {}
    for entry in ordered:
        by_doc[entry["document_id"]] = entry
    in_latest = latest.id in by_doc
    specs: list[dict] = []

    def add(kind: str, detail: str, doc_a: int | None, doc_b: int | None):
        specs.append({"type": kind, "drug": label, "detail": detail, "doc_a": doc_a, "doc_b": doc_b})

    # Consecutive visits that both list the medicine.
    previous = None
    for entry in ordered:
        if previous and previous["document_id"] != entry["document_id"]:
            if entry["strength"] != previous["strength"]:
                kind = "DOSE_INCREASED" if entry["strength"] > previous["strength"] else "DOSE_DECREASED"
                add(
                    kind,
                    f"{FLAG_LABELS[kind]}: {previous['strength']:g} {previous['unit']} ({source_ref(previous['document_id'], previous['line_no'])}) "
                    f"vs {entry['strength']:g} {entry['unit']} ({source_ref(entry['document_id'], entry['line_no'])}). Clinician to review.",
                    previous["document_id"], entry["document_id"],
                )
            if entry["frequency"] != previous["frequency"]:
                add(
                    "FREQUENCY_CHANGED",
                    f"{FLAG_LABELS['FREQUENCY_CHANGED']}: {previous['frequency']} ({source_ref(previous['document_id'], previous['line_no'])}) "
                    f"vs {entry['frequency']} ({source_ref(entry['document_id'], entry['line_no'])}).",
                    previous["document_id"], entry["document_id"],
                )
        previous = entry

    if not in_latest:
        last = ordered[-1]
        ended = None
        base = date.fromisoformat(last["start_date"]) if last.get("start_date") else date.fromisoformat(last["doc_date"])
        if last.get("duration_days") is not None:
            ended = base + timedelta(days=last["duration_days"])
        if ended and ended < latest.doc_date:
            add(
                "OUTDATED_COURSE",
                f"{FLAG_LABELS['OUTDATED_COURSE']}: {last['drug']} {last['strength']:g} {last['unit']} from "
                f"{source_ref(last['document_id'], last['line_no'])} ended {ended.isoformat()}; latest visit is "
                f"{latest.doc_date.isoformat()} ({source_ref(latest.id, 1)}).",
                last["document_id"], latest.id,
            )
        else:
            add(
                "NOT_LISTED_LATER",
                f"{FLAG_LABELS['NOT_LISTED_LATER']} Listed in {source_ref(last['document_id'], last['line_no'])} "
                f"({last['clinic']}, {last['doc_date']}) but absent from the newer {source_ref(latest.id, 1)} "
                f"({latest.clinic}, {latest.doc_date.isoformat()}).",
                last["document_id"], latest.id,
            )
    elif docs[0].id not in by_doc:
        first_seen = ordered[0]
        add(
            "NEW_MEDICINE",
            f"{FLAG_LABELS['NEW_MEDICINE']}: {label} is absent from the earliest visit "
            f"{source_ref(docs[0].id, 1)} and appears at {source_ref(first_seen['document_id'], first_seen['line_no'])}. "
            "Clinician to confirm.",
            None, first_seen["document_id"],
        )

    low = [e for e in ordered if (e.get("confidence") or 1) < settings.low_confidence]
    for entry in low:
        add(
            "LOW_CONFIDENCE",
            f"{FLAG_LABELS['LOW_CONFIDENCE']} ({entry['confidence']:.0%}) at {source_ref(entry['document_id'], entry['line_no'])}: “{entry['source_text'][:120]}”.",
            entry["document_id"], None,
        )

    if not specs:
        add(
            "VERIFIED",
            f"{FLAG_LABELS['VERIFIED']} across {len(by_doc)} visit(s). Sources: "
            + ", ".join(source_ref(e["document_id"], e["line_no"]) for e in ordered) + ".",
            latest.id, None,
        )
    return specs


def build_comparison(db: Session, patient_id: str, persist_flags: bool = True, doc_ids: list[int] | None = None) -> dict:
    query = db.query(Document).filter(Document.patient_id == patient_id, Document.deleted_at.is_(None))
    if doc_ids is not None:
        query = query.filter(Document.id.in_(doc_ids or [-1]))
    docs = query.order_by(Document.doc_date.asc(), Document.id.asc()).all()
    rows: list[tuple[MedLine, Document]] = []
    for doc in docs:
        for med in doc.medlines:
            rows.append((med, doc))
    groups = _group_medicines(rows)
    existing = db.query(Flag).filter(Flag.patient_id == patient_id).all()
    existing_keys = {(f.drug, f.type, f.doc_a, f.doc_b) for f in existing}
    proposed: list[Flag] = []
    drugs = []
    counters = {key: 0 for key in FLAG_LABELS}

    for group in groups:
        specs = _flag_specs(group["label"], group["entries"], docs) if docs else []
        for spec in specs:
            counters[spec["type"]] = counters.get(spec["type"], 0) + 1
            key = (spec["drug"], spec["type"], spec["doc_a"], spec["doc_b"])
            if spec["type"] == "VERIFIED" and any(
                f.drug == spec["drug"] and f.type == "VERIFIED" for f in existing
            ):
                continue
            if key in existing_keys:
                continue
            flag = Flag(patient_id=patient_id, **spec)
            db.add(flag)
            proposed.append(flag)
            existing_keys.add(key)

        cells = {}
        for entry in group["entries"]:
            cells[str(entry["document_id"])] = entry
        severity = [s["type"] for s in specs if s["type"] != "VERIFIED"]
        status = severity[0] if severity else "VERIFIED"
        drugs.append({
            "drug": group["label"], "status": status,
            "flags": [s["type"] for s in specs],
            "entries": sorted(group["entries"], key=lambda e: e["doc_date"] or ""),
            "cells": cells,
            "not_listed": "NOT_LISTED_LATER" in severity,
            "outdated": "OUTDATED_COURSE" in severity,
        })

    if proposed:
        db.commit()

    flag_query = db.query(Flag).filter(Flag.patient_id == patient_id)
    if doc_ids is not None:
        flag_query = flag_query.filter(
            (Flag.doc_a.in_(doc_ids or [-1])) | (Flag.doc_b.in_(doc_ids or [-1])) | (Flag.assigned_professional_id.is_not(None))
        )
    flags = flag_query.order_by(Flag.status.asc(), Flag.created_at.desc()).all()
    open_count = sum(1 for f in flags if f.status == "open")
    total_meds = len(drugs) or 1
    verified = counters.get("VERIFIED", 0)
    stats = {
        "conflicts": counters.get("DOSE_INCREASED", 0) + counters.get("DOSE_DECREASED", 0) + counters.get("FREQUENCY_CHANGED", 0),
        "omissions": counters.get("NOT_LISTED_LATER", 0),
        "outdated": counters.get("OUTDATED_COURSE", 0),
        "low_confidence": counters.get("LOW_CONFIDENCE", 0),
        "new_medicine": counters.get("NEW_MEDICINE", 0),
        "verified": verified,
        "total_meds": len(drugs),
        "open": open_count,
        "verified_pct": round((verified / total_meds) * 100),
    }
    return {
        "patient_id": patient_id,
        "documents": [serialize_document(doc) for doc in docs],
        "drugs": drugs,
        "flags": [serialize_flag(f) for f in flags],
        "stats": stats,
        "last_updated": utcnow().isoformat() + "Z",
    }


def serialize_document(doc: Document, include_medlines: bool = True) -> dict:
    data = {
        "id": doc.id, "patient_id": doc.patient_id, "clinic": doc.clinic,
        "doc_date": doc.doc_date.isoformat() if doc.doc_date else None,
        "filename": doc.filename, "mime": doc.mime, "version": doc.version,
        "tags": doc.tags or [], "deleted_at": doc.deleted_at.isoformat() if doc.deleted_at else None,
        "ocr_engine": doc.ocr_engine, "ocr_status": doc.ocr_status,
        "raw_text": doc.raw_text, "line_count": len(doc.raw_text.splitlines()) if doc.raw_text else 0,
        "sha256": doc.sha256, "created_at": (doc.created_at.isoformat() + "Z") if doc.created_at else None,
        "medline_count": len(doc.medlines),
    }
    if include_medlines:
        data["medlines"] = [serialize_medline(m) for m in doc.medlines]
    return data


def serialize_medline(med: MedLine) -> dict:
    return {
        "id": med.id, "document_id": med.document_id, "line_no": med.line_no,
        "drug": med.drug, "strength": med.strength, "unit": med.unit, "form": med.form,
        "frequency": med.frequency, "duration_days": med.duration_days,
        "start_date": med.start_date.isoformat() if med.start_date else None,
        "instructions": med.instructions, "source_text": med.source_text,
        "bbox": med.bbox, "confidence": med.confidence,
        "edited_by": med.edited_by, "edited_at": (med.edited_at.isoformat() + "Z") if med.edited_at else None,
    }


def serialize_flag(flag: Flag) -> dict:
    return {
        "id": flag.id, "patient_id": flag.patient_id, "doc_a": flag.doc_a, "doc_b": flag.doc_b,
        "drug": flag.drug, "type": flag.type, "status": flag.status, "detail": flag.detail,
        "assigned_professional_id": flag.assigned_professional_id,
        "created_at": (flag.created_at.isoformat() + "Z") if flag.created_at else None,
    }
