"""Idempotent synthetic seed: demo accounts, three visits, sample images, flags and a share."""
import hashlib
import io
import json
from datetime import date
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from sqlalchemy.orm import Session

from .compare import build_comparison
from .config import BASE_DIR, settings
from .models import AuditLog, Document, Flag, MedLine, PatientProfile, ProfessionalProfile, ShareGrant, User
from .security import hash_password
from .storage import build_key, get_storage, safe_filename

SAMPLES = BASE_DIR / "samples"
EVAL = Path(__file__).parent / "ocr" / "eval" / "samples"

VISITS = [
    {
        "clinic": "Clinic A", "date": "2026-03-02", "file": "clinic_a_visit.png",
        "doctor": "Dr. Kavita Shah", "reg": "MH-44721", "tags": ["routine", "cardiology"],
        "meds": [
            ("Amlodipine", 5, "mg", "OD", 30, 0.96),
            ("Atorvastatin", 10, "mg", "HS", 90, 0.94),
            ("Metformin", 500, "mg", "BD", 30, 0.93),
        ],
    },
    {
        "clinic": "Clinic B", "date": "2026-04-15", "file": "clinic_b_visit.png",
        "doctor": "Dr. Sameer Kulkarni", "reg": "MH-51208", "tags": ["follow-up"],
        "meds": [
            ("Amlodipine", 10, "mg", "OD", 30, 0.95),
            ("Atorvastatin", 10, "mg", "HS", 90, 0.92),
            ("Amoxicillin", 500, "mg", "TDS", 5, 0.91),
            ("Metformin", 500, "mg", "BD", 30, 0.97),
        ],
    },
    {
        "clinic": "Discharge", "date": "2026-05-20", "file": "discharge_summary.png",
        "doctor": "Dr. Meera Iyer", "reg": "MH-33890", "tags": ["discharge", "review"],
        "meds": [
            ("Amlodipine", 5, "mg", "OD", 30, 0.74),
            ("Amoxicillin", 500, "mg", "TDS", 5, 0.9),
            ("Metformin", 500, "mg", "BD", 30, 0.96),
        ],
    },
]


def _font(size: int, handwriting: bool = False):
    names = ["segoepr.ttf", "comic.ttf"] if handwriting else ["arial.ttf", "segoeui.ttf"]
    for name in names:
        path = Path(r"C:\Windows\Fonts") / name
        if path.exists():
            try:
                return ImageFont.truetype(str(path), size)
            except Exception:
                pass
    return ImageFont.load_default()


def _render_visit(visit: dict, patient_name: str, handwriting: bool = False) -> bytes:
    img = Image.new("RGB", (1240, 1560), "white")
    draw = ImageDraw.Draw(img)
    title = _font(34, False)
    body = _font(28, handwriting)
    small = _font(22, handwriting)
    draw.rectangle([28, 28, 1212, 1532], outline="#94A3B8", width=2)
    draw.text((60, 55), "CURA SYNTHETIC PRESCRIPTION", font=title, fill="#0F2A4A")
    draw.text((60, 110), f"Patient: {patient_name}", font=body, fill="#0F2A4A")
    draw.text((60, 155), f"Clinic: {visit['clinic']}", font=body, fill="#0F2A4A")
    draw.text((60, 200), f"Date: {date.fromisoformat(visit['date']).strftime('%d %b %Y')}", font=body, fill="#0F2A4A")
    draw.text((60, 245), f"Doctor: {visit['doctor']}    Reg No: {visit['reg']}", font=small, fill="#334155")
    draw.line([60, 290, 1180, 290], fill="#CBD5E1", width=2)
    draw.text((60, 310), "Rx", font=title, fill="#1D4ED8")
    y = 370
    for index, (drug, strength, unit, freq, duration, _conf) in enumerate(visit["meds"], start=1):
        line = f"{index}. {drug} {strength:g}{unit}   {freq}   for {duration} days"
        draw.text((80, y), line, font=body, fill="#111827")
        y += 62
    draw.text((60, 1380), "Synthetic data. Not medical advice.", font=small, fill="#B91C1C")
    draw.text((60, 1425), "Signature: ____________________", font=small, fill="#475569")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _raw_text(visit: dict, patient_name: str) -> str:
    lines = [
        "CURA SYNTHETIC PRESCRIPTION", f"Patient: {patient_name}", f"Clinic: {visit['clinic']}",
        f"Date: {date.fromisoformat(visit['date']).strftime('%d %b %Y')}",
        f"Doctor: {visit['doctor']}    Reg No: {visit['reg']}", "Rx",
    ]
    for index, (drug, strength, unit, freq, duration, _conf) in enumerate(visit["meds"], start=1):
        lines.append(f"{index}. {drug} {strength:g}{unit}   {freq}   for {duration} days")
    lines.append("Synthetic data. Not medical advice.")
    return "\n".join(lines)


def _write_samples() -> None:
    SAMPLES.mkdir(parents=True, exist_ok=True)
    EVAL.mkdir(parents=True, exist_ok=True)
    bad = SAMPLES / "sample_bad.csv"
    if not bad.exists():
        bad.write_text(
            "drug,strength,unit,frequency,duration_days,date\n"
            "Amlodipine,5,mg,OD,30,2026-06-01\n"
            "Atorvastatin,-50,mg,HS,30,2026-06-01\n"
            "Metformin,500,mg,BD,30,32 Oct 2026\n"
            "Metformin,500,mg,BD,30,2026-06-01\n"
            "Metformin,500,mg,BD,30,2026-06-01\n"
            ",10,mg,OD,30,2026-06-01\n"
            "Metformín,500,mg,BD,30,2026-06-01\n"
            "Losartan,high,mg,OD,30,2026-06-01\n",
            encoding="utf-8",
        )
    # Three handwriting-style samples for the OCR eval dataset.
    eval_specs = [
        ("sample_1.png", "Patient: Asha Verma\nClinic: Clinic A\nDate: 02 Mar 2026\nAmlodipine 5mg OD 30 days\nMetformin 500mg BD 30 days"),
        ("sample_2.png", "Patient: Asha Verma\nClinic: Clinic B\nDate: 15 Apr 2026\nAtorvastatin 10mg HS 30 days\nAmoxicillin 500mg TDS 5 days"),
        ("sample_3.png", "Patient: Asha Verma\nClinic: Discharge\nDate: 20 May 2026\nAmlodipine 10mg OD 30 days\nMetformin 500 mg BD 30 days"),
    ]
    for index, (filename, text) in enumerate(eval_specs, start=1):
        path = EVAL / filename
        if not path.exists():
            img = Image.new("RGB", (1100, 700), "white")
            draw = ImageDraw.Draw(img)
            font = _font(28, handwriting=True)
            y = 50
            for line in text.splitlines():
                draw.text((50, y), line, font=font, fill="#111827")
                y += 52
            img.save(path)
        # The same synthetic handwriting samples are downloadable from /samples.
        sample_path = SAMPLES / f"handwriting_{index}.png"
        if not sample_path.exists():
            sample_path.write_bytes(path.read_bytes())
    # Preserve the hand-authored sample images that ship with the repo, if present.
    for index, source in enumerate(sorted((BASE_DIR / "sample_data").glob("handwriting_*.png")), start=1):
        target = SAMPLES / f"handwriting_{index}.png"
        if not target.exists():
            target.write_bytes(source.read_bytes())


def ensure_seed(db: Session) -> None:
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    _write_samples()
    if db.query(User).count() > 0:
        return
    storage = get_storage()
    password = hash_password(settings.demo_password)

    patient = User(
        role="patient", patient_id="pat_001", abha_number="12345678901234", abha_address="asha@abdm",
        name="Asha Verma", mobile="+919876543210", dob=date(1978, 8, 14), password_hash=password,
    )
    patient2 = User(
        role="patient", patient_id="pat_002", abha_number="11223344556677", abha_address="rohan@abdm",
        name="Rohan Nair", mobile="+919812345670", dob=date(1991, 2, 3), password_hash=password,
    )
    pro = User(
        role="professional", abha_number="98765432109876", abha_address="meera@hpr",
        name="Dr. Meera Iyer", mobile="+919900112233", dob=date(1982, 5, 21), password_hash=password,
    )
    pro2 = User(
        role="professional", abha_number="87654321098765", abha_address="arjun@hpr",
        name="Dr. Arjun Rao", mobile="+919900445566", dob=date(1979, 11, 9), password_hash=password,
    )
    db.add_all([patient, patient2, pro, pro2])
    db.flush()
    db.add_all([
        PatientProfile(user_id=patient.id, sex="Female", address="14 Rose Lane, Pune", emergency_contact="Suresh Verma · 9822001100", language="English", accessibility_needs=None),
        PatientProfile(user_id=patient2.id),
        ProfessionalProfile(user_id=pro.id, hpr_id="HPR-2024-8842", specialty="Cardiology", facility="Sunrise Multispecialty", verified=True),
        ProfessionalProfile(user_id=pro2.id, hpr_id="HPR-2023-1177", specialty="Internal Medicine", facility="City General Hospital", verified=True),
    ])

    documents: list[Document] = []
    all_meds: dict[str, list[MedLine]] = {}
    for visit in VISITS:
        png = _render_visit(visit, patient.name)
        doc = Document(
            patient_id=patient.patient_id, uploaded_by=patient.id, clinic=visit["clinic"],
            doc_date=date.fromisoformat(visit["date"]), filename=visit["file"],
            storage_key="", sha256=hashlib.sha256(png).hexdigest(), mime="image/png",
            version=1, tags=visit["tags"], ocr_engine="tesseract", ocr_status="parsed",
            raw_text=_raw_text(visit, patient.name),
        )
        db.add(doc)
        db.flush()
        year = doc.doc_date.year
        original_key = build_key(patient.patient_id, year, visit["clinic"], doc.id, visit["file"], "png")
        storage.put(original_key, png, "image/png")
        doc.storage_key = original_key
        storage.put(build_key(patient.patient_id, year, visit["clinic"], doc.id, "thumb", "png"), png, "image/png")
        storage.put(build_key(patient.patient_id, year, visit["clinic"], doc.id, "preprocessed", "png"), png, "image/png")
        ocr_json = {
            "engine": "tesseract", "text": doc.raw_text,
            "lines": [{"text": line, "bbox": [60, 300 + i * 62, 1000, 44], "conf": 0.92} for i, line in enumerate(doc.raw_text.splitlines())],
            "template": {"clinic": visit["clinic"], "doc_date": visit["date"], "medicines": [
                {"drug": m[0], "strength": m[1], "unit": m[2], "frequency": m[3], "duration_days": m[4], "confidence": m[5]}
                for m in visit["meds"]
            ]},
        }
        storage.put(build_key(patient.patient_id, year, visit["clinic"], doc.id, "ocr", "json"), json.dumps(ocr_json).encode(), "application/json")
        for index, (drug, strength, unit, freq, duration, conf) in enumerate(visit["meds"], start=1):
            med = MedLine(
                document_id=doc.id, line_no=index + 6, drug=drug, strength=strength, unit=unit,
                frequency=freq, duration_days=duration, start_date=doc.doc_date,
                instructions=f"{freq} for {duration} days", source_text=f"{index}. {drug} {strength:g}{unit}   {freq}   for {duration} days",
                bbox=[0.06, 0.2 + index * 0.04, 0.8, 0.03], confidence=conf,
            )
            db.add(med)
            all_meds.setdefault(drug, []).append(med)
        documents.append(doc)
    db.commit()

    # Demo professional has edited one OCR line (shows the patient-facing card).
    amlodipine_b = next((m for m in all_meds.get("Amlodipine", []) if m.document_id == documents[1].id), None)
    if amlodipine_b:
        db.add(AuditLog(actor=pro.name, role="professional", action="medline.confirmed", target=f"medline:{amlodipine_b.id}", note="Confirmed Amlodipine 10 mg OD from Clinic B."))

    # Patient 1 shares all three documents with Dr. Meera Iyer; flags assigned.
    db.flush()
    for doc in documents:
        db.add(ShareGrant(patient_id=patient.patient_id, professional_id=pro.id, document_id=doc.id, status="active"))
    audit_flags = db.query(Flag).filter(Flag.patient_id == patient.patient_id).all()
    for flag in audit_flags:
        flag.assigned_professional_id = pro.id
    db.add(AuditLog(actor="system", role="system", action="seed.created", target="patient:pat_001", note="Synthetic demo data: 3 visits, 10 medicine lines, shared with one professional."))
    db.commit()

    # Build deterministic flags after documents/medlines exist.
    build_comparison(db, patient.patient_id)
    # Assign any newly-created flags too.
    for flag in db.query(Flag).filter(Flag.patient_id == patient.patient_id).all():
        if flag.assigned_professional_id is None:
            flag.assigned_professional_id = pro.id
    db.commit()
