"""C04: validation, quarantine, malformed input and type safety."""
import pytest
from pydantic import ValidationError

from app.schemas import MedLineInput, clean_text, parse_any_date
from app.storage import safe_filename, sniff_mime
from helpers import csrf, sign_in, sign_out


def test_sample_bad_csv_saves_good_rows_and_quarantines_bad_ones(client):
    sign_in(client, "11223344556677")
    response = client.post("/lab/inject-bad-data", headers={"X-CSRF-Token": csrf(client)})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["total"] == 8
    assert result["saved"] == 3
    assert result["quarantined"] == 5
    assert result["message"] == "3 saved, 5 quarantined."
    assert result["after"]["quarantine"] - result["before"]["quarantine"] == 5

    quarantine = client.get("/quarantine").json()
    assert quarantine["count"] == 5
    blob = " ".join(row["reason"] for row in quarantine["items"])
    assert "32 Oct 2026" in blob
    assert "greater than 0" in blob
    assert "Duplicate row" in blob
    assert "Drug name cannot be empty" in blob
    assert "number" in blob

    stats = client.get("/lab/stats").json()
    assert stats["counts"]["quarantine"] == 5
    sign_out(client)


def test_malformed_json_is_rejected_plainly(client):
    sign_in(client, "11223344556677")
    response = client.post("/import", json={
        "content": "{not json", "filename": "broken.json", "format": "json",
    }, headers={"X-CSRF-Token": csrf(client)})
    assert response.status_code == 422
    assert "malformed" in response.json()["detail"].lower()
    sign_out(client)


def test_import_never_coerces_negative_strength(client):
    sign_in(client, "11223344556677")
    response = client.post("/import", json={
        "content": "drug,strength,unit,frequency,date\nAspirin,-10,mg,OD,2026-06-01\nParacetamol,500,mg,OD,2026-06-01\n",
        "filename": "negative.csv", "format": "csv",
    }, headers={"X-CSRF-Token": csrf(client)})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["saved"] == 1
    assert result["quarantined"] == 1
    assert "greater than 0" in result["items"][0]["reason"]
    sign_out(client)


def test_pydantic_boundaries():
    with pytest.raises(ValidationError):
        MedLineInput(drug="", strength=5)
    with pytest.raises(ValidationError):
        MedLineInput(drug="Amlodipine", strength=-5)
    with pytest.raises(ValidationError):
        MedLineInput(drug="Amlodipine", strength=10, frequency="WHENEVER")
    with pytest.raises(ValidationError):
        MedLineInput(drug="Amlodipine", strength=10, unit="spoons")
    with pytest.raises(ValueError):
        parse_any_date("32 Oct 2026")
    assert parse_any_date("02 Mar 2026").isoformat() == "2026-03-02"
    assert parse_any_date("2026-03-02").isoformat() == "2026-03-02"


def test_text_and_filename_hardening():
    assert clean_text("  Amlodipine\x00  ") == "Amlodipine"
    with pytest.raises(ValueError):
        clean_text("x" * 501)
    assert safe_filename("../../etc/passwd.png") == "passwd.png"
    assert "\\" not in safe_filename("..\\..\\evil name.png")
    assert sniff_mime(b"\x89PNG\r\n\x1a\nrest") == "image/png"
    assert sniff_mime(b"%PDF-1.7") == "application/pdf"
    assert sniff_mime(b"hello") is None


def test_quarantine_is_scoped_per_patient(client):
    # Rohan owns the rows created above; Asha must not see them.
    sign_in(client, "12345678901234")
    rows = client.get("/quarantine").json()
    assert rows["count"] == 0
    sign_out(client)
