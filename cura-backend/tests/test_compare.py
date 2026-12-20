"""Deterministic comparison flags, source references and never-auto-resolve behaviour."""
from types import SimpleNamespace

from app.compare import _flag_specs
from helpers import sign_in


def test_seeded_comparison_flags_and_sources(client):
    sign_in(client, "12345678901234")
    response = client.get("/patients/pat_001/comparison")
    assert response.status_code == 200, response.text
    data = response.json()

    assert len(data["documents"]) == 3
    types = {flag["type"] for flag in data["flags"]}
    assert {"DOSE_INCREASED", "DOSE_DECREASED", "FREQUENCY_CHANGED", "NEW_MEDICINE",
            "NOT_LISTED_LATER", "LOW_CONFIDENCE", "VERIFIED"} - types == {"FREQUENCY_CHANGED"}

    atorvastatin = next(flag for flag in data["flags"] if flag["type"] == "NOT_LISTED_LATER")
    assert atorvastatin["drug"] == "Atorvastatin"
    assert "Not listed in newer prescription. Clinician to confirm." in atorvastatin["detail"]

    low = next(flag for flag in data["flags"] if flag["type"] == "LOW_CONFIDENCE")
    assert low["drug"] == "Amlodipine"
    assert "74%" in low["detail"]

    # No decision has been made automatically.
    assert all(flag["status"] == "open" for flag in data["flags"])

    # Every drug group keeps a Doc:L source reference for each appearance.
    for group in data["drugs"]:
        assert group["entries"]
        for entry in group["entries"]:
            assert entry["source_ref"].startswith("Doc")
            assert ":L" in entry["source_ref"]


def test_selecting_two_documents_limits_the_comparison(client):
    sign_in(client, "12345678901234")
    full = client.get("/patients/pat_001/comparison").json()
    first, second = full["documents"][0]["id"], full["documents"][1]["id"]
    response = client.get(f"/patients/pat_001/comparison?doc_ids={first},{second}")
    assert response.status_code == 200, response.text
    selected = response.json()
    assert [doc["id"] for doc in selected["documents"]] == [first, second]
    assert all(flag["drug"] for flag in selected["flags"])


def test_outdated_course_rule_is_deterministic():
    docs = [
        SimpleNamespace(id=1, doc_date=__import__("datetime").date(2026, 1, 1), clinic="A"),
        SimpleNamespace(id=2, doc_date=__import__("datetime").date(2026, 6, 1), clinic="B"),
    ]
    entries = [{
        "document_id": 1, "doc_date": "2026-01-01", "drug": "Cetirizine", "strength": 10,
        "unit": "mg", "frequency": "OD", "line_no": 9, "start_date": "2026-01-01",
        "duration_days": 5, "confidence": 0.95, "source_text": "Cetirizine 10mg OD for 5 days",
    }]
    specs = _flag_specs("Cetirizine", entries, docs)
    assert [spec["type"] for spec in specs] == ["OUTDATED_COURSE"]
    assert "ended 2026-01-06" in specs[0]["detail"]


def test_frequency_change_and_never_auto_fix():
    docs = [
        SimpleNamespace(id=1, doc_date=__import__("datetime").date(2026, 1, 1), clinic="A"),
        SimpleNamespace(id=2, doc_date=__import__("datetime").date(2026, 2, 1), clinic="B"),
    ]
    entries = [
        {"document_id": 1, "doc_date": "2026-01-01", "drug": "Metformin", "strength": 500, "unit": "mg",
         "frequency": "BD", "line_no": 4, "start_date": "2026-01-01", "duration_days": 30,
         "confidence": 0.93, "source_text": "Metformin 500mg BD"},
        {"document_id": 2, "doc_date": "2026-02-01", "drug": "Metformin", "strength": 500, "unit": "mg",
         "frequency": "TDS", "line_no": 5, "start_date": "2026-02-01", "duration_days": 30,
         "confidence": 0.93, "source_text": "Metformin 500mg TDS"},
    ]
    specs = _flag_specs("Metformin", entries, docs)
    assert [spec["type"] for spec in specs] == ["FREQUENCY_CHANGED"]
    assert "BD" in specs[0]["detail"] and "TDS" in specs[0]["detail"]
