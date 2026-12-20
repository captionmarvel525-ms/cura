"""Authorised document upload, filing, metadata, file streaming and crops."""
import hashlib
import io
import json
from dataclasses import asdict
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from PIL import Image
from sqlalchemy.orm import Session

from ..compare import serialize_document, serialize_medline
from ..config import settings
from ..database import get_db
from ..deps import audit, can_access_document, can_access_patient, current_user, patient_user
from ..models import Document, MedLine, ShareGrant, User, utcnow
from ..pipeline import OcrUnavailable, process_document
from ..schemas import UNITS, MedLineInput, clean_text, parse_any_date
from ..storage import build_key, get_storage, image_bytes, safe_filename, sniff_mime
from ..models import utcnow as _utcnow

router = APIRouter(tags=["documents"])
storage = get_storage()


def _thumb(png: bytes, width: int = 1000) -> bytes:
    img = Image.open(io.BytesIO(png)).convert("RGB")
    if img.width > width:
        img = img.resize((width, int(img.height * width / img.width)), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


@router.post("/upload", status_code=201)
async def upload(
    files: list[UploadFile] = File(...),
    clinic: str = Form("Unfiled"),
    doc_date: str | None = Form(None),
    tags: str = Form(""),
    engine: str | None = Form(None),
    grayscale: bool = Form(True),
    deskew: bool = Form(True),
    denoise: bool = Form(True),
    threshold: bool = Form(False),
    upscale: bool = Form(True),
    user: User = Depends(patient_user),
    db: Session = Depends(get_db),
):
    clinic = clean_text(clinic or "Unfiled", 160) or "Unfiled"
    try:
        visit_date = parse_any_date(doc_date) if doc_date else date.today()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    tag_list = [clean_text(t, 40) for t in tags.split(",") if clean_text(t, 40)][:12]
    toggles = {"grayscale": grayscale, "deskew": deskew, "denoise": denoise, "threshold": threshold, "upscale": upscale}
    documents, warnings, duplicates = [], [], []

    for upload_file in files[:10]:
        data = await upload_file.read()
        if not data:
            raise HTTPException(status_code=400, detail=f"'{upload_file.filename}' is empty.")
        if len(data) > settings.max_upload_bytes:
            raise HTTPException(status_code=413, detail=f"'{upload_file.filename}' is over the 10 MB limit.")
        mime = sniff_mime(data)
        if not mime or mime not in settings.allowed_mimes:
            raise HTTPException(status_code=415, detail=f"'{upload_file.filename}' is not a PDF, PNG or JPG file.")
        name = safe_filename(upload_file.filename or "upload")
        sha = hashlib.sha256(data).hexdigest()
        duplicate = db.query(Document).filter(
            Document.patient_id == user.patient_id, Document.sha256 == sha, Document.deleted_at.is_(None)
        ).first()
        if duplicate:
            duplicates.append({"filename": name, "existing_id": duplicate.id, "message": "This exact file is already in your records."})
        prior = db.query(Document).filter(Document.patient_id == user.patient_id, Document.filename == name).count()

        doc = Document(
            patient_id=user.patient_id, uploaded_by=user.id, clinic=clinic, doc_date=visit_date,
            filename=name, storage_key="", sha256=sha, mime=mime, version=prior + 1, tags=tag_list,
            ocr_engine=engine or settings.ocr_engine, ocr_status="processing",
        )
        db.add(doc)
        db.flush()
        suffix = "pdf" if mime == "application/pdf" else "png" if mime == "image/png" else "jpg"
        original_key = build_key(user.patient_id, visit_date.year, clinic, doc.id, name, suffix)
        storage.put(original_key, data, mime)
        doc.storage_key = original_key

        doc_warnings: list[str] = []
        try:
            template, parsed_warnings, _original, prepared, result, engine_used, applied = process_document(
                data, mime, visit_date, clinic=clinic, engine=engine, toggles=toggles
            )
            doc_warnings.extend(parsed_warnings)
            doc.ocr_engine = engine_used
            doc.raw_text = result.text
            doc.ocr_status = "parsed"
            storage.put(build_key(user.patient_id, visit_date.year, clinic, doc.id, "preprocessed", "png"), prepared, "image/png")
            try:
                storage.put(build_key(user.patient_id, visit_date.year, clinic, doc.id, "thumb", "png"), _thumb(prepared), "image/png")
            except Exception:
                pass
            ocr_json = {
                "engine": engine_used, "meta": result.meta, "text": result.text,
                "lines": [asdict(line) for line in result.lines],
                "template": template.model_dump(mode="json"), "preprocess": applied,
            }
            storage.put(build_key(user.patient_id, visit_date.year, clinic, doc.id, "ocr", "json"), json.dumps(ocr_json).encode(), "application/json")

            for med in template.medicines:
                if med.unit not in UNITS:
                    doc_warnings.append(
                        f"Line {med.line_no}: unit '{med.unit}' is not supported, so this row was left for review."
                    )
                    doc.ocr_status = "needs_review"
                    continue
                try:
                    validated = MedLineInput(
                        drug=med.drug, strength=med.strength, unit=med.unit,
                        frequency=med.frequency, duration_days=med.duration_days, start_date=visit_date,
                        form=med.form, instructions=med.instructions or med.match_note, source_text=med.source_text or med.drug,
                    )
                except Exception as exc:
                    doc_warnings.append(f"Line {med.line_no}: {exc}")
                    doc.ocr_status = "needs_review"
                    continue
                db.add(MedLine(
                    document_id=doc.id, line_no=med.line_no or 1, drug=validated.drug, strength=validated.strength,
                    unit=validated.unit, form=validated.form, frequency=validated.frequency,
                    duration_days=validated.duration_days, start_date=visit_date, instructions=med.instructions,
                    source_text=med.source_text or med.drug, bbox=med.bbox, confidence=med.confidence,
                ))
                if med.confidence < settings.low_confidence:
                    doc.ocr_status = "needs_review"
            if not template.medicines:
                doc.ocr_status = "needs_review"
        except OcrUnavailable as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        except HTTPException:
            raise
        except Exception as exc:  # corrupt PDF/image: report it instead of a silent failure
            raise HTTPException(
                status_code=422,
                detail=f"This file could not be read by the OCR pipeline: {exc}",
            ) from exc

        audit(db, user.name, user.role, "document.uploaded", f"document:{doc.id}", f"{name} · {clinic} · {visit_date.isoformat()}")
        warnings.append({"document_id": doc.id, "filename": name, "messages": doc_warnings})
        db.commit()
        db.refresh(doc)
        documents.append(serialize_document(doc))

    return {"documents": documents, "warnings": warnings, "duplicates": duplicates}


@router.get("/documents")
def list_documents(user: User = Depends(current_user), db: Session = Depends(get_db)):
    query = db.query(Document).filter(Document.deleted_at.is_(None))
    if user.role == "patient":
        query = query.filter(Document.patient_id == user.patient_id)
    else:
        ids = [g.document_id for g in db.query(ShareGrant).filter(ShareGrant.professional_id == user.id, ShareGrant.status == "active").all()]
        query = query.filter(Document.id.in_(ids or [-1]))
    docs = query.order_by(Document.doc_date.desc(), Document.id.desc()).all()
    tree: dict[str, dict[str, list]] = {}
    for doc in docs:
        year = str(doc.doc_date.year)
        tree.setdefault(year, {}).setdefault(doc.clinic, []).append({"id": doc.id, "filename": doc.filename, "doc_date": doc.doc_date.isoformat()})
    return {"items": [serialize_document(d) for d in docs], "count": len(docs), "tree": tree}


@router.get("/documents/{doc_id}")
def get_document(doc_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc or doc.deleted_at is not None or not can_access_document(db, user, doc_id):
        raise HTTPException(status_code=404, detail="Document not found, or you do not have access.")
    data = serialize_document(doc)
    data["medlines"] = [serialize_medline(m) for m in doc.medlines]
    return data


@router.get("/documents/{doc_id}/file")
def get_file(doc_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc or doc.deleted_at is not None or not can_access_document(db, user, doc_id):
        raise HTTPException(status_code=404, detail="Document not found, or you do not have access.")
    try:
        data = storage.get(doc.storage_key)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="The stored file is missing.") from exc
    headers = {"Content-Disposition": f'inline; filename="{safe_filename(doc.filename)}"', "Cache-Control": "private, no-store"}
    return Response(content=data, media_type=doc.mime, headers=headers)


@router.get("/documents/{doc_id}/preview")
def get_preview(doc_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc or doc.deleted_at is not None or not can_access_document(db, user, doc_id):
        raise HTTPException(status_code=404, detail="Document not found, or you do not have access.")
    try:
        png = image_bytes(storage.get(doc.storage_key), doc.mime)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="The stored file is missing.") from exc
    return Response(content=_thumb(png), media_type="image/png", headers={"Cache-Control": "private, no-store"})


@router.get("/documents/{doc_id}/crop")
def crop(doc_id: int, bbox: str = Query(...), user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc or doc.deleted_at is not None or not can_access_document(db, user, doc_id):
        raise HTTPException(status_code=404, detail="Document not found, or you do not have access.")
    try:
        values = [float(v) for v in bbox.split(",")]
        if len(values) != 4:
            raise ValueError
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Crop coordinates must be four numbers.") from exc
    png = image_bytes(storage.get(doc.storage_key), doc.mime)
    img = Image.open(io.BytesIO(png))
    w, h = img.size
    x, y, bw, bh = values
    pad = 20
    box = (max(0, int(x * w) - pad), max(0, int(y * h) - pad), min(w, int((x + bw) * w) + pad), min(h, int((y + bh) * h) + pad))
    crop_img = img.crop(box)
    buf = io.BytesIO()
    crop_img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png", headers={"Cache-Control": "private, no-store"})


@router.patch("/documents/{doc_id}")
def patch_document(doc_id: int, payload: dict, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc or doc.deleted_at is not None or not can_access_document(db, user, doc_id):
        raise HTTPException(status_code=404, detail="Document not found, or you do not have access.")
    if user.role == "professional" and "clinic" not in payload and "tags" not in payload:
        raise HTTPException(status_code=403, detail="Professionals can only edit filing tags on shared documents.")
    changes = []
    if "clinic" in payload:
        doc.clinic = clean_text(str(payload["clinic"]), 160) or doc.clinic
        changes.append("clinic")
    if "tags" in payload and isinstance(payload["tags"], list):
        doc.tags = [clean_text(str(t), 40) for t in payload["tags"]][:12]
        changes.append("tags")
    if "doc_date" in payload:
        if user.role != "patient":
            raise HTTPException(status_code=403, detail="Only the patient can change the visit date.")
        doc.doc_date = parse_any_date(payload["doc_date"])
        changes.append("doc_date")
    db.commit()
    audit(db, user.name, user.role, "document.metadata_updated", f"document:{doc.id}", ", ".join(changes))
    db.commit()
    return serialize_document(doc)


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: int, user: User = Depends(patient_user), db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc or doc.deleted_at is not None or doc.patient_id != user.patient_id:
        raise HTTPException(status_code=404, detail="Document not found.")
    doc.deleted_at = _utcnow()
    audit(db, user.name, user.role, "document.soft_deleted", f"document:{doc.id}", "Soft-deleted; file retained.")
    db.commit()
    return {"ok": True, "soft_deleted": doc.id}
