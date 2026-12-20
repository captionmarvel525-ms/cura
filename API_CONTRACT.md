# Cura API Contract

Base URL: `http://localhost:8000` (override with `VITE_API_URL`). JSON unless noted.
**Synthetic data only. Not medical advice.** Cura never prescribes, substitutes medicines, recommends dose changes, or advises stopping a medicine.

Interactive docs: `/docs` (OpenAPI). Every endpoint below is implemented.

## Conventions

- **Session:** on successful sign-in or signup the API sets two cookies.
  - `cura_session` — httpOnly, `SameSite=Lax` (configurable), JWT, 8 h default.
  - `cura_csrf` — readable by JavaScript, used for the double-submit check.
- **CSRF:** every `POST`, `PATCH`, `PUT`, `DELETE` to a protected route must send `X-CSRF-Token` equal to the `cura_csrf` cookie. Mismatch → `403`.
- **Roles:** `patient` and `professional`. Patients see only their own records; professionals see only documents behind an active `ShareGrant`.
- **ABHA number:** exactly 14 digits; rendered as `12-3456-7890-1234`.
- **Dates:** ISO `YYYY-MM-DD`. Input also accepts `DD Mon YYYY`, `DD Month YYYY`, `DD/MM/YYYY`, `DD-MM-YYYY`.
- **Frequency enum:** `OD, BD, TDS, QID, HS, PRN, WEEKLY, STAT, NOCTE, MANE, UNKNOWN`. `UNKNOWN` means the frequency could not be read and needs human review.
- **Units:** `mg, ml, mcg, g, iu, units, mg/ml, puff, drops, tablet, capsule`.
- **Flag types:** `DOSE_INCREASED, DOSE_DECREASED, FREQUENCY_CHANGED, NEW_MEDICINE, NOT_LISTED_LATER, OUTDATED_COURSE, LOW_CONFIDENCE, VERIFIED`.
- **Flag status:** `open, approved, rejected, needs_info`. Decisions are append-only; a flag is never auto-resolved.
- **Source line:** 1-based `source_text` plus `source_ref` (`Doc2:L4`).
- **Errors:** `{ "detail": "Plain-language message." }`.
- **Quarantine and audit:** append-only. There are deliberately no edit or delete routes.
- Password: 10–128 characters, hashed with Argon2. Five failed sign-ins lock the account for 15 minutes.
- **Sign-in:** ABHA number + password only. No verification code or messaging provider is used.
- **Mobile:** optional contact field. If supplied it must be E.164, for example `+919000000000`; otherwise the backend rejects it with `422`. It is never verified.

## Models (response shapes)

```jsonc
User = {
  "id": 1, "role": "patient", "patient_id": "pat_001",
  "abha_number": "12-3456-7890-1234", "abha_address": "asha@abdm",
  "name": "Asha Verma", "mobile": "+91 90000 00000", "dob": "1988-04-12",
  "patient_profile": { "sex", "address", "emergency_contact", "language", "accessibility_needs" },
  "professional_profile": null
}

Document = {
  "id": 1, "patient_id": "pat_001", "clinic": "Clinic A", "doc_date": "2026-03-02",
  "filename": "clinic_a.png", "mime": "image/png", "version": 1, "tags": ["seed"],
  "deleted_at": null, "ocr_engine": "tesseract", "ocr_status": "parsed",
  "raw_text": "...", "line_count": 9, "sha256": "…", "created_at": "2026-03-02T…Z",
  "medline_count": 4
}

MedLine = {
  "id": 1, "document_id": 1, "line_no": 3,
  "drug": "Amlodipine", "strength": 5.0, "unit": "mg", "form": "tablet",
  "frequency": "OD", "duration_days": 30, "start_date": "2026-03-02",
  "instructions": null, "source_text": "Amlodipine 5mg OD 30 days",
  "bbox": [0.12, 0.34, 0.41, 0.04], "confidence": 0.98,
  "edited_by": null, "edited_at": null
}

Flag = {
  "id": 1, "patient_id": "pat_001", "doc_a": 1, "doc_b": 2,
  "drug": "Amlodipine", "type": "DOSE_INCREASED", "status": "open",
  "detail": "Strength is higher in the newer document: 5 mg (Doc1:L3) vs 10 mg (Doc2:L4). Clinician to review.",
  "assigned_professional_id": null, "created_at": "2026-05-20T…Z"
}

QuarantineRow = {
  "id": 1, "source": "sample_bad.csv", "row_ref": "row 3",
  "reason": "Strength must be greater than 0 and below 10000.",
  "original_value": "{\"drug\":\"Atorvastatin\",\"strength\":\"-50\"}", "ts": "…Z"
}
```

`bbox` on a `MedLine` is normalised `[x, y, width, height]` in 0–1 image fractions.
OCR Lab raw `lines` / `words` carry pixel `[x, y, width, height]` plus `image_size`.

## System

### `GET /`
`{ "app": "Cura", "docs": "/docs", "health": "/health", "synthetic": true, "message": "Synthetic data. Not medical advice." }`

### `GET /health` (public)
`{ "status": "ok", "db": "ok" }` or `{ "status": "degraded", "db": "error" }`.

### `GET /meta` (auth)
Scoped to the signed-in user.
```jsonc
{
  "app": "Cura", "version": "1.0.0", "synthetic": true, "patient_id": "pat_001",
  "counts": { "documents": 3, "medlines": 11, "flags": 4, "open_flags": 3, "quarantine": 0 },
  "config": { "storage_backend": "local", "ocr_engine": "auto", "abha_verifier": "mock" },
  "sample_files": { "bad_csv": "/samples/sample_bad.csv", "images": ["/samples/handwriting_1.png", "…"] },
  "demo_password": "Demo@12345"
}
```

### `GET /samples/{name}` (public)
Streams `sample_bad.csv` or a synthetic PNG from `cura-backend/samples/`. Path traversal returns `404`.

## Authentication

Signup is a single request. It creates the user and session immediately. There is no phone verification and no
messaging step.

### `POST /auth/signup/patient` → `201`
```jsonc
{ "name": "Asha Verma", "abha_number": "12-3456-7890-1234", "abha_address": "asha@abdm",
  "mobile": null, "dob": "1988-04-12", "password": "Demo@12345" }
```
`mobile` is optional. Response:
```jsonc
{ "user": User, "csrf_token": "…" }
```
Duplicate ABHA → `409`. Invalid E.164 mobile or short password → `422`. Rate-limited per IP (10/min).

### `POST /auth/signup/professional` → `201`
Same fields plus required `hpr_id`, `specialty`, `facility`. Same response shape.

### `POST /auth/login`
```jsonc
{ "abha_number": "12-3456-7890-1234", "password": "Demo@12345", "portal": "patient" }
```
Role mismatch → `403`. Locked account → `423`. Bad password → `401`.
```jsonc
{ "user": User, "csrf_token": "…" }
```
Sets both session cookies. Sign-in never asks for a mobile number or a code.

### `POST /auth/logout` (auth + CSRF)
Clears both cookies, writes `auth.logout` to the audit log. `{ "ok": true }`.

### `GET /auth/me` (auth)
`{ "user": User }`.

### `GET /auth/demo-accounts` (public)
`{ "password": "Demo@12345", "accounts": [{ "role", "name", "abha_number", "patient_id" }], "note": "…" }`.
Seeded accounts sign in with the ABHA number and the demo password only.

### `GET /auth/professionals` (auth)
`{ "items": [{ "id", "name", "specialty", "facility", "hpr_id", "verified" }] }`.

## Profile

### `GET /profile` (auth)
`{ "user": User, "demo": false }`.

### `PATCH /profile` (auth + CSRF)
Any subset of `name, mobile, abha_address, dob`; patients may also edit `sex, address, emergency_contact, language, accessibility_needs`; professionals may edit `specialty, facility`.
`ABHA number` and `hpr_id` are immutable in the demo. Unknown or empty payload → `422`.
Response `{ "user": User, "changed": ["name", "mobile"] }`. Writes `profile.updated`.

### `GET /professionals` (auth)
Alias of `GET /auth/professionals` used by the sharing picker.

## Documents

### `POST /upload` (patient, CSRF) → `201`
`multipart/form-data`:
- `files` — 1–10 files, each ≤ 10 MB, PDF / PNG / JPG (MIME sniffed, not trusted from the client).
- `clinic` (default `Unfiled`), `doc_date` (default today), `tags` (comma-separated, max 12).
- `engine` — `auto | gemini | local | easyocr | tesseract | textract | custom`.
- Preprocess toggles: `grayscale`, `deskew`, `denoise`, `threshold`, `upscale`. `threshold` defaults to `false`; the rest default to `true`.

Whole file is rejected with `413` over 10 MB, `415` for the wrong type, `400` for an empty file.
```jsonc
{
  "documents": [Document],
  "warnings": [{ "document_id": 4, "filename": "scan.png", "messages": ["Gemini unavailable; EasyOCR used."] }],
  "duplicates": [{ "filename": "scan.png", "existing_id": 2, "message": "This exact file is already in your records." }]
}
```
Stores original + preprocessed + thumbnail + OCR JSON. SHA-256 is recorded; an exact duplicate produces a warning but is not silently deleted. Files are versioned per filename. Unreadable OCR degrades to `ocr_status: "failed"` with a plain warning, never a 500.

### `GET /documents` (auth)
`{ "items": [Document], "count": 3, "tree": { "2026": { "Clinic A": [{ "id", "filename", "doc_date" }] } } }`
Soft-deleted files are excluded. Professionals only see actively shared documents.

### `GET /documents/{id}` (auth)
`Document` plus `medlines: [MedLine]`. `404` when missing or out of scope.

### `GET /documents/{id}/file` / `/preview` (auth)
Original bytes (inline, `Cache-Control: private, no-store`) or a PNG thumbnail. **PDFs preview as a rendered PNG.**

### `GET /documents/{id}/crop?bbox=x,y,w,h` (auth)
Fractional coordinates from `MedLine.bbox`; returns a padded PNG crop for click-to-source.

### `PATCH /documents/{id}` (auth + CSRF)
`{ "clinic"?, "tags"?, "doc_date"? }`. Professionals may only edit `clinic` / `tags` on shared documents; only the patient may change `doc_date`. Writes `document.metadata_updated`.

### `DELETE /documents/{id}` (patient + CSRF)
Soft delete only: sets `deleted_at`, keeps the stored file. `{ "ok": true, "soft_deleted": 4 }`.

## Medication lines

### `PATCH /medlines/{id}` (auth + CSRF)
Any subset of `drug, strength, unit, frequency, duration_days, start_date, form, instructions`, plus optional `note`.
Invalid values → `422`. No-op → `{ "medline": MedLine, "changed": [] }`.
Real edits set `edited_by` / `edited_at` and write `medline.edited` with the old → new values.
Response `{ "medline": MedLine, "changed": ["strength: 5.0 → 10.0"] }`.

### `POST /medlines/{id}/confirm` (auth + CSRF)
Human confirms a low-confidence OCR value without changing it. Keeps the original confidence and writes `medline.confirmed`.
`{ "medline": MedLine, "confirmed": true }`.

## Comparison & PDF

### `GET /patients/{patient_id}/comparison?doc_ids=1,2` (auth)
Patients may only pass their own document ids; professionals only actively shared ids. Max 10 distinct ids.
```jsonc
{
  "patient_id": "pat_001",
  "patient": { "patient_id": "pat_001", "name": "Asha Verma", "abha_address": "asha@abdm", "dob": "1988-04-12" },
  "viewer_role": "patient",
  "documents": [Document],
  "drugs": [{
    "drug": "Amlodipine", "status": "DOSE_INCREASED",
    "flags": ["DOSE_INCREASED", "LOW_CONFIDENCE"],
    "entries": [Entry], "cells": { "1": Entry, "2": Entry },
    "not_listed": false, "outdated": false
  }],
  "flags": [Flag],
  "stats": { "conflicts": 1, "omissions": 1, "outdated": 1, "low_confidence": 1,
             "new_medicine": 0, "verified": 1, "verified_pct": 25, "open": 3, "total_meds": 4 },
  "last_updated": "2026-05-20T…Z"
}
```
`Entry` is `MedLine` plus `doc_date, clinic, filename, source_ref`. Comparison is deterministic (RapidFuzz ≥ 90 groups spelling variants; values are never rewritten).

### `GET /patients/{patient_id}/handover.pdf` (auth)
ReportLab A4 PDF: visit timeline, current picture, open flags with both sources, the source-reference note, and the required removed-medicine wording **“Not listed in newer prescription. Clinician to confirm.”** Writes `handover.generated`.

## Flags & review

### `GET /flags?status=open&patient_id=pat_001` (auth)
`{ "items": [Flag], "count": 3 }`. Patients are scoped to themselves; professionals to assigned flags or actively shared patients.

### `GET /flags/{id}` (auth)
`Flag` plus `sources: [Entry & { filename, source_ref }]` and append-only `decisions`.

### `POST /flags/{id}/decision` (professional + CSRF)
Also available as `POST /review/{id}/decision`.
```jsonc
{ "decision": "approved | rejected | needs_info", "comment": "Checked both source lines." }
```
`rejected` and `needs_info` require a non-empty comment (`422`). Response `{ "flag": Flag, "decision": {...} }`. Writes `flag.<decision>`.

### `GET /review-queue` (professional)
```jsonc
{
  "flags": [Flag],
  "shared_patients": [{ "patient_id", "name", "documents", "open_flags" }],
  "counts": { "open": 2, "approved": 1, "rejected": 0, "needs_info": 0 }
}
```

## Sharing

### `POST /sharing` (patient + CSRF) → `201`
`{ "professional_id": 2, "document_ids": [1, 2], "flag_ids": [3], "note": "Please review." }`
Only own documents may be shared. Re-sharing reactivates a revoked grant.
```jsonc
{ "grants": [ShareGrant], "flags_assigned": 1, "message": "Shared with Dr. Meera Iyer. They can now review the selected records." }
```

### `GET /sharing` (auth)
- Patient: `{ "grants": [ShareGrant], "count": 4 }`
- Professional: `{ "shared_patients": [{ "patient_id", "name", "documents": [...], "grant_ids": [...] }] }`

### `DELETE /sharing/{grant_id}` (patient + CSRF)
Revokes the grant, records `revoked_at`, and unassigns related flags. `{ "ok": true, "revoked": 3 }`.

## Audit & quarantine

### `GET /audit?limit=200` (auth)
`{ "items": [AuditEntry], "count": 12, "append_only": true }` — scoped to the viewer's records and own actions.

### `GET /audit/professionals` (auth)
Patient view of professional edits/confirmations: `{ "items": [ProfessionalEdit], "empty": null | "No professional has edited your prescriptions yet." }`.

### `GET /quarantine?limit=200` (auth)
`{ "items": [QuarantineRow], "count": 4, "append_only": true }`. Scoped by role.

## Import & constraint lab

### `POST /import` (patient + CSRF)
```jsonc
{ "content": "drug,strength,unit,frequency,duration_days,start_date\nAmlodipine,5,mg,OD,30,2026-03-02",
  "filename": "sample_bad.csv", "format": "csv", "clinic": "Constraint lab", "doc_date": "2026-03-02" }
```
CSV header (case-insensitive): `drug,strength,unit,frequency,duration_days,start_date,source_text,form,instructions`.
JSON: an array of row objects. Max 2000 rows / 2 MB.
```jsonc
{
  "saved": 9, "quarantined": 4, "total": 13, "document_id": 7,
  "before": { "documents": 3, "medlines": 11, "quarantine": 0 },
  "after": { "documents": 4, "medlines": 20, "quarantine": 4 },
  "items": [{ "row_ref": "row 3", "reason": "…", "original_value": "…" }],
  "message": "9 saved, 4 quarantined."
}
```
Invalid rows are quarantined with a reason; valid rows in the same file still save. Strength is never coerced (a `-50` stays invalid). Each decision writes an audit row.

### `POST /lab/inject-bad-data` (patient + CSRF)
Imports `cura-backend/samples/sample_bad.csv` through the same pipeline and returns the same shape.

### `GET /lab/stats` (patient)
`{ "counts": { "documents", "medlines", "flags", "quarantine" }, "sample_bad": "/samples/sample_bad.csv", "validation_rules": [...] }`.

## OCR Lab

### `POST /ocr-lab` (auth + CSRF)
`multipart/form-data`: `file` (≤ 10 MB, PDF / PNG / JPG), `engine` (`auto | gemini | local | easyocr | tesseract | textract | custom`), toggles `grayscale, deskew, denoise, threshold, upscale`.
```jsonc
{
  "engine_requested": "auto", "engine_used": "easyocr",
  "text": "…", "warnings": ["Row 1: strength is unreadable or absent. It is marked [unclear] and needs human review."],
  "lines": [{ "text": "…", "bbox": [x, y, w, h], "conf": 0.94 }],
  "words": [{ "text": "…", "bbox": [x, y, w, h], "conf": 0.96 }],
  "template": { "patient_name": "…", "medicines": [ /* Template v1 */ ] },
  "preprocess": { "grayscale": true, "deskew": true, "denoise": true, "threshold": false, "upscale": true },
  "image_size": [1200, 1600],
  "original_size": [1200, 1600],
  "preview": "data:image/png;base64,…",
  "original_preview": "data:image/png;base64,…",
  "auto_attempts": ["gemini: GEMINI_API_KEY is not set, so Gemini vision is unavailable."]
}
```
`auto` runs Gemini → local EasyOCR → Tesseract and returns the engine that actually produced the text plus every
failed attempt. Error mapping: missing key / model not found / bad key → `503`, quota → `429`, corrupt or
unsupported image → `422`, upstream failure/timeout → `502`/`504`. The response is never `200` with an error string.

### `GET /ocr-lab/engines` (auth)
`{ "engines": [{ "id", "label", "note" }] }` for `auto`, `gemini`, `local`, `easyocr`, `tesseract`, `textract`, `custom`.

## Status codes

| Code | Meaning |
| --- | --- |
| `401` | No / expired session, or bad credentials |
| `403` | Role mismatch, missing CSRF token, or record out of scope |
| `404` | Not found, soft-deleted, or deliberately hidden from this role |
| `409` | Signup for an existing ABHA number |
| `413` | Upload over 10 MB |
| `415` | Unsupported file type |
| `422` | Validation failure, with a plain-language `detail` |
| `423` | Account locked after repeated failures |
| `429` | Rate limit |
| `503` | OCR engine unavailable (for example Gemini without a key, or a missing local model) |
