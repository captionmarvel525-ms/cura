"""Real upload -> OCR -> parsed medication lines, duplicate warning and MIME rejection."""
import io
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from app.config import BASE_DIR

from helpers import csrf, sign_in, sign_out

HANDWRITING = BASE_DIR / "samples" / "handwriting_1.png"


def _clean_prescription() -> bytes:
    """Render a clean printed prescription so Tesseract can read every digit.

    The seeded handwriting sample is deliberately ambiguous ("Smg", "50Omg").
    Cura must not guess those doses, which is covered by its own test below.
    """
    image = Image.new("RGB", (1000, 430), "white")
    draw = ImageDraw.Draw(image)
    try:
        font = ImageFont.truetype("arial.ttf", 34)
    except OSError:  # pragma: no cover - only on hosts without Arial
        font = ImageFont.load_default()
    lines = [
        "Patient: Asha Verma",
        "Clinic: Clinic A",
        "Date: 02 Mar 2026",
        "Amlodipine 5 mg OD for 30 days",
        "Metformin 500 mg BD for 30 days",
    ]
    y = 36
    for line in lines:
        draw.text((40, y), line, font=font, fill="#111111")
        y += 62
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def _upload(client, data: bytes, mime: str, name: str, headers: dict):
    return client.post(
        "/upload",
        files=[("files", (name, data, mime))],
        data={"clinic": "Test clinic", "doc_date": "2026-06-01", "tags": "test,upload"},
        headers=headers,
    )


def test_real_png_upload_runs_ocr_and_saves_medlines(client):
    sign_in(client, "12345678901234")
    headers = {"X-CSRF-Token": csrf(client)}
    sample = _clean_prescription()

    response = _upload(client, sample, "image/png", "test-prescription.png", headers)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["duplicates"] == []
    assert len(body["documents"]) == 1

    document = body["documents"][0]
    assert document["mime"] == "image/png"
    assert document["clinic"] == "Test clinic"
    assert document["doc_date"] == "2026-06-01"
    assert document["ocr_status"] in {"parsed", "needs_review"}
    assert document["ocr_engine"]
    assert document["sha256"]

    detail = client.get(f"/documents/{document['id']}")
    assert detail.status_code == 200, detail.text
    saved = detail.json()
    assert saved["medline_count"] >= 1
    assert saved["medlines"][0]["drug"]
    assert saved["medlines"][0]["strength"] > 0

    preview = client.get(f"/documents/{document['id']}/preview")
    assert preview.status_code == 200
    assert preview.headers["content-type"].startswith("image/png")
    assert len(preview.content) > 100

    file_response = client.get(f"/documents/{document['id']}/file")
    assert file_response.status_code == 200
    assert file_response.content == sample

    duplicate = _upload(client, sample, "image/png", "test-prescription-copy.png", headers)
    assert duplicate.status_code == 201, duplicate.text
    duplicates = duplicate.json()["duplicates"]
    assert duplicates and duplicates[0]["existing_id"] == document["id"]
    assert "already" in duplicates[0]["message"].lower()
    sign_out(client)


def test_ambiguous_handwriting_is_not_guessed(client):
    """Letters in the dose ("Smg", "50Omg") must stay unread, not become 5/500."""
    sign_in(client, "12345678901234")
    headers = {"X-CSRF-Token": csrf(client)}

    response = _upload(client, HANDWRITING.read_bytes(), "image/png", "handwriting.png", headers)
    assert response.status_code == 201, response.text
    body = response.json()
    document = body["documents"][0]
    assert document["ocr_status"] == "needs_review"

    detail = client.get(f"/documents/{document['id']}").json()
    assert detail["medline_count"] == 0

    messages = " ".join(body["warnings"][0]["messages"]).lower()
    assert "no dose was guessed" in messages or "no medicine rows" in messages
    sign_out(client)


def test_wrong_file_type_is_rejected(client):
    sign_in(client, "12345678901234")
    headers = {"X-CSRF-Token": csrf(client)}
    response = client.post(
        "/upload",
        files=[("files", ("notes.txt", b"just text, not a prescription", "text/plain"))],
        data={"clinic": "Test clinic"},
        headers=headers,
    )
    assert response.status_code == 415
    assert "PDF, PNG or JPG" in response.json()["detail"]
    sign_out(client)


def test_upload_requires_csrf(client):
    sign_in(client, "12345678901234")
    response = client.post(
        "/upload",
        files=[("files", ("scan.png", _clean_prescription(), "image/png"))],
        data={"clinic": "Test clinic"},
    )
    assert response.status_code == 403
    sign_out(client)
