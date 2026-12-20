"""OCR evaluation with real field and character accuracy for every engine.

Run from ``cura-backend`` (build the images first if needed):

    python -m app.ocr.eval.build_samples
    python -m app.ocr.eval.evaluate
    python -m app.ocr.eval.evaluate --engine tesseract --engine easyocr

By default it runs every engine that is usable on this machine plus ``auto``.
The report is honest: every mismatch is listed with the expected and observed
value, including missing rows and engines that could not run. Character accuracy
is ``1 - CER``; field accuracy is ``correct fields / expected fields`` for
patient, clinic, date and each medicine column. No number is invented.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

from rapidfuzz.distance import Levenshtein

from ...config import settings
from .. import run_ocr
from ..base import OcrUnavailable
from ..parser import parse_ocr
from ..preprocess import preprocess

HERE = Path(__file__).parent
MEDICINE_FIELDS = ("drug", "strength", "unit", "frequency", "duration_days")


def cer(reference: str, hypothesis: str) -> float:
    return Levenshtein.distance(reference, hypothesis) / max(1, len(reference))


def wer(reference: str, hypothesis: str) -> float:
    ref, hyp = reference.split(), hypothesis.split()
    return Levenshtein.distance(ref, hyp) / max(1, len(ref))


def _norm(value) -> str:
    return " ".join(str(value or "").lower().strip().split())


def _same(expected, actual) -> bool:
    if isinstance(expected, (int, float)) and not isinstance(expected, bool):
        try:
            return abs(float(expected) - float(actual)) < 0.01
        except (TypeError, ValueError):
            return False
    return _norm(expected) == _norm(actual)


def _match_rows(expected: list[dict], parsed) -> tuple[list[tuple[dict, object | None]], list]:
    """Greedy match: same drug and strength first, then same drug, then position."""
    remaining = list(parsed)
    pairs: list[tuple[dict, object | None]] = []
    for want in expected:
        exact = next(
            (
                got
                for got in remaining
                if _same(want["drug"], got.drug) and _same(want["strength"], got.strength)
            ),
            None,
        )
        pairs.append((want, exact))
        if exact is not None:
            remaining.remove(exact)
    for index, (want, got) in enumerate(pairs):
        if got is not None or not remaining:
            continue
        same_drug = next((item for item in remaining if _same(want["drug"], item.drug)), None)
        chosen = same_drug or remaining[0]
        pairs[index] = (want, chosen)
        remaining.remove(chosen)
    return pairs, remaining


def evaluate_engine(engine: str) -> dict:
    ground = json.loads((HERE / "ground_truth.json").read_text(encoding="utf-8"))
    rows = []
    field_totals = {"patient_name": 0, "clinic": 0, "doc_date": 0}
    field_correct = {"patient_name": 0, "clinic": 0, "doc_date": 0}
    med_totals = {field: 0 for field in MEDICINE_FIELDS}
    med_correct = {field: 0 for field in MEDICINE_FIELDS}
    exact_rows = 0
    expected_rows = 0
    failures: list[dict] = []
    total_chars = 0
    total_edits = 0

    for sample in ground["samples"]:
        path = HERE / "samples" / sample["file"]
        if not path.exists():
            failures.append({"file": sample["file"], "stage": "load", "detail": "image missing; run build_samples"})
            continue

        prepared, _applied = preprocess(path.read_bytes())
        try:
            result = run_ocr(prepared, engine)
        except OcrUnavailable as exc:
            failures.append(
                {
                    "file": sample["file"],
                    "stage": "engine",
                    "detail": f"{engine} could not run (HTTP {exc.status_code}): {exc}",
                }
            )
            rows.append(
                {
                    "sample": sample["file"],
                    "style": sample.get("style", "unknown"),
                    "engine": engine,
                    "cer": None,
                    "character_accuracy": None,
                    "failures": [f"engine unavailable: {exc}"],
                }
            )
            continue

        template, warnings = parse_ocr(result)
        observed_text = " ".join(result.text.split())
        sample_cer = cer(sample["text"], observed_text)
        sample_wer = wer(sample["text"], observed_text)
        total_chars += len(sample["text"])
        total_edits += Levenshtein.distance(sample["text"], observed_text)

        sample_failures: list[str] = []
        for field in ("patient_name", "clinic", "doc_date"):
            expected = sample.get("fields", {}).get(field, "")
            actual = getattr(template, field, "")
            if field == "doc_date":
                actual = actual.isoformat() if hasattr(actual, "isoformat") else actual
            field_totals[field] += 1
            if _same(expected, actual):
                field_correct[field] += 1
            else:
                sample_failures.append(f"field {field}: expected '{expected}' got '{actual}'")

        pairs, leftovers = _match_rows(sample["medicines"], template.medicines)
        for want, got in pairs:
            expected_rows += 1
            row_ok = True
            for field in MEDICINE_FIELDS:
                med_totals[field] += 1
                expected = want.get(field)
                actual = getattr(got, field, None) if got is not None else None
                if field == "unit" and actual == "[unclear]":
                    actual = None
                if got is not None and _same(expected, actual):
                    med_correct[field] += 1
                else:
                    row_ok = False
                    sample_failures.append(
                        f"medicine {want['drug']} {field}: expected '{expected}' got '{actual}'"
                    )
            if row_ok:
                exact_rows += 1
        for extra in leftovers:
            sample_failures.append(
                f"extra medicine row: {extra.drug} {extra.strength:g} {extra.unit} {extra.frequency}"
            )
        for warning in warnings:
            sample_failures.append(f"parser warning: {warning}")
        if sample_cer > 0.15:
            sample_failures.append(f"text CER {sample_cer:.3f}: expected '{sample['text'][:120]}' got '{observed_text[:120]}'")

        row = {
            "sample": sample["file"],
            "style": sample.get("style", "unknown"),
            "engine": result.engine,
            "cer": round(sample_cer, 4),
            "wer": round(sample_wer, 4),
            "character_accuracy": round(1 - sample_cer, 4),
            "medicine_pairs": len(pairs),
            "extra_rows": len(leftovers),
            "failures": sample_failures,
        }
        rows.append(row)
        if sample_failures:
            failures.append({"file": sample["file"], "stage": "ocr", "detail": sample_failures})

    total_fields = sum(field_totals.values()) + sum(med_totals.values())
    correct_fields = sum(field_correct.values()) + sum(med_correct.values())
    usable_rows = [row for row in rows if row["character_accuracy"] is not None]
    summary = {
        "engine": engine,
        "samples": len(rows),
        "usable_samples": len(usable_rows),
        "character_accuracy": round(1 - total_edits / max(1, total_chars), 4) if total_chars else None,
        "mean_cer": round(sum(row["cer"] for row in usable_rows) / max(1, len(usable_rows)), 4) if usable_rows else None,
        "mean_wer": round(sum(row["wer"] for row in usable_rows) / max(1, len(usable_rows)), 4) if usable_rows else None,
        "field_accuracy": round(correct_fields / max(1, total_fields), 4) if total_fields else None,
        "field_accuracy_detail": {
            **{field: round(field_correct[field] / max(1, field_totals[field]), 4) for field in field_totals},
            **{field: round(med_correct[field] / max(1, med_totals[field]), 4) for field in med_totals},
        },
        "exact_medicine_rows": exact_rows,
        "expected_medicine_rows": expected_rows,
        "row_accuracy": round(exact_rows / max(1, expected_rows), 4) if expected_rows else None,
    }
    return {"summary": summary, "results": rows, "failures": failures}


def available_engines() -> list[str]:
    """Every engine that can run on this machine, plus ``auto``."""
    engines = ["auto"]
    if settings.gemini_api_key:
        engines.append("gemini")
    else:
        print("Skipping gemini: GEMINI_API_KEY is not set (no accuracy will be claimed for it).")
    if importlib.util.find_spec("easyocr"):
        engines.append("easyocr")
    else:
        print("Skipping easyocr: package is not installed.")
    try:
        from ..tesseract_engine import tesseract_version

        tesseract_version()
        engines.append("tesseract")
    except Exception as exc:  # noqa: BLE001
        print(f"Skipping tesseract: {exc}")
    return engines


def _fmt(value) -> str:
    return "n/a" if value is None else f"{value * 100:.1f}%"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--engine",
        action="append",
        default=None,
        help="Repeat to choose engines. Default: auto plus every usable engine.",
    )
    parser.add_argument("--json-out", default=str(HERE / "eval_report.json"))
    args = parser.parse_args()

    engines = args.engine or available_engines()
    reports = {}
    for engine in engines:
        print(f"\n=== {engine} ===")
        report = evaluate_engine(engine)
        reports[engine] = report
        summary = report["summary"]
        print(json.dumps(summary, indent=2))
        for row in report["results"]:
            if row["character_accuracy"] is None:
                print(f"  {row['sample']:<16} engine={row['engine']:<10} FAILED: {row['failures'][0]}")
                continue
            print(
                f"  {row['sample']:<16} style={row.get('style', 'n/a'):<10} engine={row['engine']:<10} "
                f"char={row['character_accuracy']:.3f} cer={row['cer']:.3f} "
                f"wer={row['wer']:.3f} failures={len(row['failures'])}"
            )
        if report["failures"]:
            print("  Failures")
            for item in report["failures"]:
                details = item["detail"] if isinstance(item["detail"], list) else [item["detail"]]
                for detail in details:
                    print(f"    - {item['file']} [{item['stage']}] {detail}")

    print("\n=== Engine comparison ===")
    header = f"{'engine':<12} {'samples':>7} {'char acc':>9} {'field acc':>10} {'row acc':>8} {'failures':>8}"
    print(header)
    print("-" * len(header))
    for engine, report in reports.items():
        summary = report["summary"]
        print(
            f"{engine:<12} {summary['usable_samples']:>7} {_fmt(summary['character_accuracy']):>9} "
            f"{_fmt(summary['field_accuracy']):>10} {_fmt(summary['row_accuracy']):>8} "
            f"{len(report['failures']):>8}"
        )

    Path(args.json_out).write_text(json.dumps({"engines": reports}, indent=2) + "\n", encoding="utf-8")
    print(f"\nFull report: {args.json_out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
