"""Patient-scoped comparison + ReportLab handover. RBAC is enforced on every read."""
import io
from datetime import datetime
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from ..compare import build_comparison, serialize_flag
from ..config import settings
from ..database import get_db
from ..deps import audit, can_access_patient, current_user
from ..models import ShareGrant, User

router = APIRouter(tags=["patients"])


def _patient(db: Session, patient_id: str) -> User:
    patient = db.query(User).filter(User.patient_id == patient_id, User.role == "patient").first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")
    return patient


def _scope(db: Session, user: User, patient_id: str) -> list[int] | None:
    if not can_access_patient(db, user, patient_id):
        raise HTTPException(status_code=403, detail="You do not have access to this patient's records.")
    if user.role == "patient":
        return None
    return [g.document_id for g in db.query(ShareGrant).filter(
        ShareGrant.patient_id == patient_id, ShareGrant.professional_id == user.id, ShareGrant.status == "active"
    ).all()]


@router.get("/patients/{patient_id}/comparison")
def comparison(
    patient_id: str,
    doc_ids: str | None = Query(None, description="Optional comma-separated document ids"),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    patient = _patient(db, patient_id)
    allowed = _scope(db, user, patient_id)
    selected = None
    if doc_ids:
        try:
            selected = [int(v) for v in doc_ids.split(",") if v.strip()]
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Document ids must be numbers.") from exc
        if len(selected) != len(set(selected)) or len(selected) > 10:
            raise HTTPException(status_code=422, detail="Choose distinct documents (maximum 10).")
        if user.role == "patient":
            owned = {d.id for d in patient_profile_docs(db, patient_id)}
            if not set(selected).issubset(owned):
                raise HTTPException(status_code=403, detail="You can only compare your own documents.")
        elif not set(selected).issubset(set(allowed or [])):
            raise HTTPException(status_code=403, detail="You can only compare documents shared with you.")
    data = build_comparison(db, patient_id, doc_ids=selected if selected is not None else allowed)
    data["patient"] = {
        "patient_id": patient.patient_id, "name": patient.name, "abha_address": patient.abha_address,
        "dob": patient.dob.isoformat() if patient.dob else None,
    }
    data["viewer_role"] = user.role
    return data


def patient_profile_docs(db: Session, patient_id: str):
    from ..models import Document

    return db.query(Document).filter(Document.patient_id == patient_id, Document.deleted_at.is_(None)).all()


@router.get("/patients/{patient_id}/handover.pdf")
def handover(patient_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    patient = _patient(db, patient_id)
    allowed = _scope(db, user, patient_id)
    data = build_comparison(db, patient_id, doc_ids=allowed)
    pdf = _render_pdf(patient, data, user)
    audit(db, user.name, user.role, "handover.generated", f"patient:{patient_id}", "Printable PDF generated.")
    db.commit()
    filename = f"cura-handover-{patient_id}.pdf"
    return Response(
        content=pdf, media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "private, no-store"},
    )


def _render_pdf(patient: User, data: dict, viewer: User) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=18 * mm, bottomMargin=16 * mm, title=f"Cura handover — {patient.name}")
    styles = getSampleStyleSheet()
    h1 = ParagraphStyle("h1x", parent=styles["Heading1"], fontSize=17, textColor=colors.HexColor("#0F2A4A"), spaceAfter=4)
    h2 = ParagraphStyle("h2x", parent=styles["Heading2"], fontSize=11, textColor=colors.HexColor("#1D4ED8"), spaceBefore=8, spaceAfter=4)
    body = ParagraphStyle("bodyx", parent=styles["BodyText"], fontSize=8.5, leading=12)
    small = ParagraphStyle("smallx", parent=body, fontSize=7.5, textColor=colors.HexColor("#475569"))
    warn = ParagraphStyle("warnx", parent=body, fontSize=8, textColor=colors.HexColor("#9A3412"))

    story = [
        Paragraph("Cura medication reconciliation handover", h1),
        Paragraph(f"Synthetic data. Not medical advice. Generated {datetime.now().strftime('%d %b %Y, %H:%M')} for {escape(patient.name)} ({escape(patient.patient_id or '')}).", small),
        Spacer(1, 4 * mm),
    ]
    docs = data["documents"]
    story.append(Paragraph("Visit timeline", h2))
    timeline = [["Doc", "Date", "Clinic", "File", "Medicines"]]
    for d in docs:
        timeline.append([f"Doc{d['id']}", d["doc_date"] or "—", d["clinic"], d["filename"], str(d["medline_count"])])
    story.append(_table(timeline, [14 * mm, 24 * mm, 45 * mm, 55 * mm, 20 * mm], small))

    story.append(Paragraph("Current medication picture", h2))
    rows = [["Medicine", "Latest strength", "Frequency", "Duration", "Source"]]
    for group in data["drugs"]:
        entries = group["entries"]
        latest = entries[-1] if entries else None
        if latest:
            rows.append([
                Paragraph(escape(str(latest["drug"])), body),
                f"{latest['strength']:g} {latest['unit']}", latest["frequency"],
                f"{latest['duration_days']} days" if latest.get("duration_days") else "—",
                latest["source_ref"],
            ])
    if len(rows) == 1:
        rows.append(["No medicines recorded", "—", "—", "—", "—"])
    story.append(_table(rows, [45 * mm, 28 * mm, 22 * mm, 24 * mm, 35 * mm], small))

    story.append(Paragraph("Review flags (never auto-resolved)", h2))
    open_flags = [f for f in data["flags"] if f["status"] == "open"]
    if not open_flags:
        story.append(Paragraph("No open flags. All recorded values agree or were reviewed.", body))
    for flag in open_flags[:40]:
        story.append(Paragraph(f"<b>{escape(flag['type'])} · {escape(flag['drug'])}</b> — {escape(flag['detail'])}", warn))
        story.append(Spacer(1, 1.2 * mm))

    story.append(Paragraph("Source references", h2))
    story.append(Paragraph(
        "Every extracted value keeps a Doc:L reference. Click-to-source is available in the app; "
        "this PDF records the references for the handover conversation. Removed medicines are shown as "
        "\"Not listed in newer prescription. Clinician to confirm.\"", body))
    story.append(Spacer(1, 3 * mm))
    story.append(Paragraph(
        "Cura does not prescribe, substitute medicines, recommend dose changes, or advise stopping any medicine. "
        "A qualified clinician must confirm every discrepancy. Synthetic data only.", small))

    def footer(canvas, _doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(colors.HexColor("#64748B"))
        canvas.drawString(15 * mm, 8 * mm, "Synthetic data. Not medical advice.")
        canvas.drawRightString(A4[0] - 15 * mm, 8 * mm, f"Cura · page {canvas.getPageNumber()}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()


def _table(rows, widths, style):
    table = Table(rows, colWidths=widths, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E2E8F0")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#0F2A4A")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
    ]))
    return table
