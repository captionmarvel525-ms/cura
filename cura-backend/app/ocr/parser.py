"""Deterministic OCR-text -> fixed template v1 parser.

Rules are intentionally small and commented so they can be tuned without touching
the API. Anything uncertain keeps its source line and a low confidence. Values are
never silently corrected: a possible formulary match is only a note for the
reviewer, and a fuzzy digit is never turned into a dose.
"""
import csv
import re
from datetime import date
from functools import lru_cache
from pathlib import Path

from rapidfuzz import fuzz, process

from ..schemas import MedicineTemplate, TemplateV1, parse_any_date
from .base import OcrResult

FORMULARY_PATH = Path(__file__).parent / "formulary.csv"
FORM_WORDS = {"tab", "tablet", "cap", "capsule", "syp", "syrup", "inj", "injection", "susp", "suspension", "drops", "oint", "cream", "inhaler", "respules"}

FREQ_MAP = {
    "OD": ["od", "o.d", "1-0-0", "once daily", "once a day", "daily", "1x", "1 x"],
    "BD": ["bd", "b.d", "1-0-1", "twice daily", "twice a day", "2x", "2 x"],
    "TDS": ["tds", "t.d.s", "tid", "1-1-1", "three times", "thrice", "3x", "3 x"],
    "QID": ["qid", "q.i.d", "1-1-1-1", "four times", "4x", "4 x"],
    "HS": ["hs", "h.s", "0-0-1", "at night", "bedtime", "night"],
    "PRN": ["prn", "p.r.n", "as needed", "sos", "when required"],
    "WEEKLY": ["weekly", "once weekly", "once a week", "1-0-0-0-0-0-0"],
    "STAT": ["stat", "immediately"],
    "NOCTE": ["nocte", "nocturnal"],
    "MANE": ["mane", "morning"],
}

STRENGTH_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s*(mg|mcg|ml|g|iu|units?)\b", re.I)
DURATION_RE = re.compile(r"(?:for\s+)?(\d+)\s*(day|days|d|week|weeks|wk|month|months)\b", re.I)
HEADER_RES = {
    "patient_name": re.compile(r"patient(?:\s*name)?\s*[:\-]\s*(.+)", re.I),
    "clinic": re.compile(r"(?:clinic|hospital|facility|centre|center)\s*[:\-]\s*(.+)", re.I),
    "doctor_name": re.compile(r"(?:doctor|physician|prescriber|dr\.?)\s*[:\-]\s*(.+)", re.I),
    "doctor_reg_no": re.compile(r"(?:reg(?:istration)?\.?\s*(?:no|number)?)\s*[:\-]\s*([A-Za-z0-9\-/]+)", re.I),
    "age_sex": re.compile(r"(?:age\s*/\s*sex|age\s*&\s*sex|age)\s*[:\-]\s*([^|,;]+)", re.I),
}
VALID_UNITS = {"mg", "mcg", "ml", "g", "iu", "units", "puff", "drops", "tablet", "capsule", "mg/ml"}
UNCLEAR = {"", "unclear", "[unclear]", "unknown", "n/a", "na", "-", "?"}


@lru_cache(maxsize=1)
def formulary() -> list[str]:
    with FORMULARY_PATH.open(newline="", encoding="utf-8") as handle:
        return [row["name"].strip() for row in csv.DictReader(handle) if row.get("name")]


def normalize_drug(name: str) -> str:
    value = re.sub(r"[^a-z0-9 ]", " ", (name or "").lower())
    tokens = [t for t in value.split() if t not in FORM_WORDS and t not in {"and", "of", "the"}]
    return " ".join(tokens)


def normalize_frequency(text: str) -> str | None:
    low = (text or "").lower()
    for canonical, aliases in FREQ_MAP.items():
        for alias in aliases:
            if re.search(rf"(?<![a-z0-9]){re.escape(alias)}(?![a-z0-9])", low):
                return canonical
    return None


def _drug_from_line(line: str, strength_match: re.Match | None) -> tuple[str, str | None]:
    prefix = line[: strength_match.start()] if strength_match else line
    # List markers are common ("1. Drug", "1) Drug") and Tesseract sometimes drops
    # the dot ("1 Drug"). Strip the marker only when letters follow it.
    prefix = re.sub(r"^\s*(?:\d{1,2}[.,\)]?\s+(?=[A-Za-z])|[-•*]\s*)", "", prefix)
    tokens = [t for t in re.split(r"\s+", prefix) if t and t.lower() not in FORM_WORDS]
    candidate = " ".join(tokens[-3:]) if tokens else ""
    candidate = re.sub(r"[^A-Za-z0-9 /\-]", " ", candidate)
    candidate = re.sub(r"\s+", " ", candidate).strip()
    if not candidate or candidate.lower() in UNCLEAR:
        return "", None

    # Keep exactly what was written. The formulary comparison is only a note so a
    # reviewer can check it; Cura never replaces a drug name with a similar one.
    note = None
    match = process.extractOne(candidate, formulary(), scorer=fuzz.WRatio)
    if match and match[1] >= 75:
        note = (
            f"Formulary resemblance: '{match[0]}' ({match[1]:.0f}%). "
            "The source text is unchanged. Confirm before saving."
        )
    else:
        note = "No formulary resemblance. Confirm the drug name against the image."
    return candidate, note


def _bbox(line, result: OcrResult) -> list[float] | None:
    if not line.bbox or not result.width or not result.height:
        return None
    x, y, w, h = line.bbox[:4]
    return [
        round(x / result.width, 4),
        round(y / result.height, 4),
        round(w / result.width, 4),
        round(h / result.height, 4),
    ]


def _clamp(value, default: float = 0.5) -> float:
    try:
        return min(max(float(value), 0.0), 1.0)
    except (TypeError, ValueError):
        return default


def _structured_number(value) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(str(value).replace(",", "."))
    except (TypeError, ValueError):
        return None
    return number if 0 < number < 10000 else None


def parse_structured(result: OcrResult, doc_date: date | None = None, clinic: str = "") -> tuple[TemplateV1, list[str]]:
    """Turn the Gemini JSON table into the same template used by the regex parser."""
    data = result.meta.get("structured") or {}
    template = TemplateV1(doc_date=doc_date, clinic=clinic)
    warnings: list[str] = []

    for field in ("patient_name", "age_sex", "clinic", "doctor_name", "doctor_reg_no"):
        value = data.get(field)
        if isinstance(value, str) and value.strip() and value.strip().lower() not in UNCLEAR:
            setattr(template, field, value.strip()[:160])

    raw_date = data.get("doc_date")
    if raw_date and not template.doc_date:
        try:
            template.doc_date = parse_any_date(str(raw_date))
        except ValueError:
            warnings.append(f"Unreadable document date '{raw_date}' left for review.")

    medicines: list[MedicineTemplate] = []
    for index, raw in enumerate(data.get("medicines") or [], start=1):
        if not isinstance(raw, dict):
            continue
        source = str(raw.get("source_text") or "").strip()[:1000]
        confidence = _clamp(raw.get("confidence"), 0.5)

        drug_raw = str(raw.get("drug") or "").strip()
        if drug_raw.lower() in UNCLEAR:
            drug = "[unclear]"
            confidence = min(confidence, 0.3)
            warnings.append(f"Row {index}: drug name is unreadable. Review the source text: {source or 'not captured'}.")
        else:
            drug = drug_raw

        strength = _structured_number(raw.get("strength"))
        unit = str(raw.get("unit") or "").strip().lower()
        if unit == "unit":
            unit = "units"
        if strength is None:
            # Keep the row visible for a person, but never invent a dose. The
            # template shows [unclear] and the upload flow refuses to save it.
            strength = 0.0
            unit = "[unclear]"
            confidence = min(confidence, 0.2)
            warnings.append(
                f"Row {index}: strength is unreadable or absent. It is marked [unclear] and needs human "
                f"review. Source text: {source or 'not captured'}."
            )
        elif unit not in VALID_UNITS:
            warnings.append(
                f"Row {index}: unit '{unit or 'not captured'}' is unclear. It is marked [unclear] and needs "
                f"human review. Source text: {source or 'not captured'}."
            )
            unit = "[unclear]"
            confidence = min(confidence, 0.3)

        frequency = normalize_frequency(str(raw.get("frequency") or "")) or normalize_frequency(source)
        if not frequency:
            frequency = "UNKNOWN"
            confidence = min(confidence, 0.6)
            warnings.append(f"Row {index}: frequency is unclear. It is marked UNKNOWN for review.")

        duration = raw.get("duration_days")
        duration_days = None
        if isinstance(duration, (int, float)) and not isinstance(duration, bool) and 0 <= duration <= 3650:
            duration_days = int(duration)

        bbox = None
        raw_bbox = raw.get("bbox")
        if isinstance(raw_bbox, list) and len(raw_bbox) >= 4:
            try:
                bbox = [round(float(v), 4) for v in raw_bbox[:4]]
            except (TypeError, ValueError):
                bbox = None

        note = "Read by Gemini vision. Confirm this row against the source image."
        if drug == "[unclear]":
            note = "Drug name unreadable in the source. Correct it during review."
        elif strength == 0 or unit == "[unclear]":
            note = "Dose is [unclear] in the source. A person must read the image and enter it; Cura did not guess."
        elif frequency == "UNKNOWN":
            note = "Frequency unreadable in the source. Set it during review."

        medicines.append(
            MedicineTemplate(
                drug=drug[:160],
                strength=strength,
                unit=unit,
                frequency=frequency,
                duration_days=duration_days,
                instructions=(str(raw.get("instructions") or "").strip()[:200] or None),
                line_no=index,
                bbox=bbox,
                confidence=round(confidence, 4),
                engine=result.engine,
                match_note=note,
                source_text=source or drug,
            )
        )

    if not medicines:
        warnings.append("No medicine rows were detected. You can add or edit rows during review.")
    template.medicines = medicines
    return template, warnings


def parse_ocr(result: OcrResult, doc_date: date | None = None, clinic: str = "") -> tuple[TemplateV1, list[str]]:
    if isinstance(result.meta.get("structured"), dict):
        return parse_structured(result, doc_date=doc_date, clinic=clinic)

    template = TemplateV1(doc_date=doc_date, clinic=clinic)
    warnings: list[str] = []
    medicines: list[MedicineTemplate] = []
    seen: set[tuple[str, float, str]] = set()

    for index, line in enumerate(result.lines, start=1):
        text = re.sub(r"\s+", " ", line.text).strip()
        if not text:
            continue

        # --- header fields -------------------------------------------------
        for field, pattern in HEADER_RES.items():
            found = pattern.search(text)
            if found:
                value = found.group(1).strip(" :;-")
                if field == "doctor_name":
                    value = re.sub(r"^dr\.?\s+", "", value, flags=re.I)
                if not getattr(template, field):
                    setattr(template, field, value[:160])
        if not template.doc_date:
            date_hit = re.search(
                r"date\s*[:\-]\s*([0-9]{1,2}[ /-][A-Za-z0-9]{2,9}[ /-][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2})",
                text,
                re.I,
            )
            if date_hit:
                try:
                    template.doc_date = parse_any_date(date_hit.group(1))
                except ValueError:
                    warnings.append(f"Line {index}: unreadable date '{date_hit.group(1)}' left for review.")

        # Only exact digits are accepted. A character that looks like a digit but
        # is not one is left for a human; Cura does not guess a dose.
        strength_match = STRENGTH_RE.search(text)
        if not strength_match:
            # A letter sitting where a digit belongs ("Smg", "50Omg") is never
            # repaired into a dose. Report it so a human can check the image.
            if re.search(r"[A-Za-z]\s*(?:mg|mcg|ml)\b", text, re.I):
                warnings.append(
                    f"Line {index}: strength is not a clean number, so it is marked [unclear] and no dose was guessed. "
                    f"Source: {text[:160]}"
                )
            continue
        try:
            strength = float(strength_match.group(1).replace(",", "."))
        except ValueError:
            warnings.append(f"Line {index}: strength could not be read. Left for review.")
            continue

        unit = strength_match.group(2).lower()
        if unit == "unit":
            unit = "units"
        if not (0 < strength < 10000):
            warnings.append(f"Line {index}: strength {strength} is outside the sane range; not extracted.")
            continue
        drug, note = _drug_from_line(text, strength_match)
        if not drug:
            warnings.append(f"Line {index}: medicine row has no readable drug name. Source: {text[:160]}")
            continue

        frequency = normalize_frequency(text[strength_match.end():]) or normalize_frequency(text)
        if not frequency:
            frequency = "UNKNOWN"
            warnings.append(f"Line {index}: frequency is unclear. It is marked UNKNOWN for review.")

        duration = None
        duration_match = DURATION_RE.search(text)
        if duration_match:
            amount = int(duration_match.group(1))
            unit_name = duration_match.group(2).lower()
            duration = amount * 7 if unit_name.startswith("week") else amount * 30 if unit_name.startswith("month") else amount

        tail = text[strength_match.end():].strip(" :-")
        key = (normalize_drug(drug), strength, unit)
        if key in seen:
            continue
        seen.add(key)
        medicines.append(
            MedicineTemplate(
                drug=drug,
                strength=strength,
                unit=unit if unit in VALID_UNITS else "mg",
                frequency=frequency,
                duration_days=duration,
                instructions=tail[:200] or None,
                line_no=index,
                bbox=_bbox(line, result),
                confidence=round(_clamp(line.conf, 0.5), 4),
                engine=result.engine,
                match_note=note,
                source_text=text[:1000],
            )
        )

    if not medicines:
        warnings.append("No medicine rows were detected. You can add or edit rows during review.")
    template.medicines = medicines
    return template, warnings
