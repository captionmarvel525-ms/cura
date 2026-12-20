"""Build the synthetic OCR evaluation set and its ground truth.

Run from ``cura-backend``:

    python -m app.ocr.eval.build_samples

The images are synthetic renders, not real prescriptions. They exist to measure
the pipeline honestly: 14 printed-style pages and 4 handwriting-style pages with a
small rotation, so deskew and line grouping are exercised.
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
SAMPLES = HERE / "samples"

SPECS = [
    ("sample_1.png", "Asha Verma", "Clinic A", "02 Mar 2026", "2026-03-02", "Dr. Kavita Shah", False,
     [("Amlodipine", 5, "mg", "OD", 30), ("Metformin", 500, "mg", "BD", 30)]),
    ("sample_2.png", "Asha Verma", "Clinic B", "15 Apr 2026", "2026-04-15", "Dr. Sameer Kulkarni", False,
     [("Atorvastatin", 10, "mg", "HS", 30), ("Amoxicillin", 500, "mg", "TDS", 5)]),
    ("sample_3.png", "Asha Verma", "Discharge", "20 May 2026", "2026-05-20", "Dr. Meera Iyer", True,
     [("Amlodipine", 10, "mg", "OD", 30), ("Metformin", 500, "mg", "BD", 30)]),
    ("sample_4.png", "Rohan Nair", "City Care", "11 Jan 2026", "2026-01-11", "Dr. Anil Kapoor", False,
     [("Losartan", 50, "mg", "OD", 30), ("Hydrochlorothiazide", 12.5, "mg", "OD", 30)]),
    ("sample_5.png", "Rohan Nair", "City Care", "08 Feb 2026", "2026-02-08", "Dr. Anil Kapoor", False,
     [("Metoprolol", 25, "mg", "BD", 30), ("Aspirin", 75, "mg", "OD", 30)]),
    ("sample_6.png", "Meena Das", "Sunrise", "14 Mar 2026", "2026-03-14", "Dr. Leela Nambiar", False,
     [("Levothyroxine", 50, "mcg", "OD", 30), ("Calcium", 500, "mg", "BD", 30)]),
    ("sample_7.png", "Meena Das", "Sunrise", "18 Apr 2026", "2026-04-18", "Dr. Leela Nambiar", False,
     [("Levothyroxine", 75, "mcg", "OD", 30), ("Vitamin D", 1000, "units", "OD", 30)]),
    ("sample_8.png", "Imran Khan", "Green Cross", "02 May 2026", "2026-05-02", "Dr. Rakesh Bose", False,
     [("Pantoprazole", 40, "mg", "OD", 14), ("Domperidone", 10, "mg", "TDS", 5)]),
    ("sample_9.png", "Imran Khan", "Green Cross", "06 Jun 2026", "2026-06-06", "Dr. Rakesh Bose", True,
     [("Pantoprazole", 40, "mg", "OD", 14), ("Sucralfate", 1000, "mg", "BD", 14)]),
    ("sample_10.png", "Priya Menon", "Lakeview", "25 Jan 2026", "2026-01-25", "Dr. Nisha Varma", False,
     [("Cetirizine", 10, "mg", "HS", 10), ("Montelukast", 10, "mg", "HS", 30)]),
    ("sample_11.png", "Priya Menon", "Lakeview", "27 Feb 2026", "2026-02-27", "Dr. Nisha Varma", False,
     [("Cetirizine", 10, "mg", "HS", 10), ("Budesonide", 200, "mcg", "BD", 30)]),
    ("sample_12.png", "Sanjay Patel", "Metro", "09 Mar 2026", "2026-03-09", "Dr. Harish Patel", False,
     [("Glimepiride", 2, "mg", "OD", 30), ("Metformin", 1000, "mg", "BD", 30)]),
    ("sample_13.png", "Sanjay Patel", "Metro", "13 Apr 2026", "2026-04-13", "Dr. Harish Patel", False,
     [("Glimepiride", 2, "mg", "OD", 30), ("Sitagliptin", 100, "mg", "OD", 30)]),
    ("sample_14.png", "Fatima Sheikh", "Hope", "21 May 2026", "2026-05-21", "Dr. Yusuf Ali", True,
     [("Warfarin", 5, "mg", "HS", 30), ("Digoxin", 0.25, "mg", "OD", 30)]),
    ("sample_15.png", "Fatima Sheikh", "Hope", "25 Jun 2026", "2026-06-25", "Dr. Yusuf Ali", False,
     [("Warfarin", 5, "mg", "HS", 30), ("Furosemide", 40, "mg", "OD", 30)]),
    ("sample_16.png", "Arun Joshi", "Wellness", "03 Jul 2026", "2026-07-03", "Dr. Sneha Kulkarni", False,
     [("Sertraline", 50, "mg", "OD", 30), ("Clonazepam", 0.5, "mg", "HS", 30)]),
    ("sample_17.png", "Arun Joshi", "Wellness", "07 Aug 2026", "2026-08-07", "Dr. Sneha Kulkarni", False,
     [("Sertraline", 100, "mg", "OD", 30), ("Clonazepam", 0.5, "mg", "HS", 30)]),
    ("sample_18.png", "Neha Gupta", "Apollo", "12 Sep 2026", "2026-09-12", "Dr. Vikram Singh", True,
     [("Azithromycin", 500, "mg", "OD", 3), ("Paracetamol", 650, "mg", "TDS", 5)]),
]


def _font(size: int, handwriting: bool) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    names = ["segoepr.ttf", "comic.ttf"] if handwriting else ["arial.ttf", "segoeui.ttf"]
    for name in names:
        path = Path(r"C:\Windows\Fonts") / name
        if path.exists():
            try:
                return ImageFont.truetype(str(path), size)
            except Exception:  # noqa: BLE001
                pass
    return ImageFont.load_default()


def _line_text(patient: str, clinic: str, date_text: str, doctor: str, index: int, med) -> list[str]:
    drug, strength, unit, frequency, duration = med
    return [
        "CURA SYNTHETIC PRESCRIPTION",
        f"Patient: {patient}",
        f"Clinic: {clinic}",
        f"Date: {date_text}",
        f"Doctor: {doctor}",
        "Rx",
        f"{index}. {drug} {strength:g} {unit} {frequency} for {duration} days",
    ]


def build() -> None:
    SAMPLES.mkdir(parents=True, exist_ok=True)
    samples = []
    for filename, patient, clinic, date_text, iso_date, doctor, handwriting, meds in SPECS:
        lines: list[str] = [
            "CURA SYNTHETIC PRESCRIPTION",
            f"Patient: {patient}",
            f"Clinic: {clinic}",
            f"Date: {date_text}",
            f"Doctor: {doctor}",
            "Rx",
        ]
        for index, med in enumerate(meds, start=1):
            lines.append(_line_text(patient, clinic, date_text, doctor, index, med)[-1])

        img = Image.new("RGB", (1240, 820), "white")
        draw = ImageDraw.Draw(img)
        draw.rectangle([26, 26, 1214, 794], outline="#9a9a9a", width=2)
        header = _font(30, False)
        body = _font(28, handwriting)
        y = 48
        for line_no, line in enumerate(lines):
            font = header if line_no == 0 else body
            # Deterministic one-pixel jitter for the handwriting-style pages.
            offset = (line_no % 3) - 1 if handwriting else 0
            draw.text((52 + offset, y), line, font=font, fill="#111111" if line_no else "#333333")
            y += 60
        if handwriting:
            img = img.rotate(0.8, expand=False, fillcolor="white")
        img.save(SAMPLES / filename)

        samples.append(
            {
                "file": filename,
                "style": "handwriting" if handwriting else "printed",
                "text": " ".join(lines),
                "fields": {"patient_name": patient, "clinic": clinic, "doc_date": iso_date},
                "medicines": [
                    {
                        "drug": drug,
                        "strength": strength,
                        "unit": unit,
                        "frequency": frequency,
                        "duration_days": duration,
                    }
                    for drug, strength, unit, frequency, duration in meds
                ],
            }
        )

    ground = {
        "version": 2,
        "note": (
            "Synthetic printed and handwriting-style pages rendered by build_samples.py. "
            "Ground truth is the text that was drawn, so failures reflect the OCR pipeline, not curation."
        ),
        "samples": samples,
    }
    (HERE / "ground_truth.json").write_text(json.dumps(ground, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(samples)} samples to {SAMPLES} and ground_truth.json")


if __name__ == "__main__":
    build()
