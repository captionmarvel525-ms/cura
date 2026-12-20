CURA: medication reconciliation web app (hackathon PS4). SYNTHETIC DATA ONLY. Persistent banner "Synthetic data. Not medical advice."
RULES: never prescribe/substitute/advise dose change/say stop. Removed meds shown as "Not listed in newer prescription. Clinician to confirm." Real working full-stack (real auth, DB, storage, OCR), zero-config local run (SQLite, local storage, local EasyOCR); env switches to Gemini/Textract, Postgres, S3 or DB storage.

STACK
FE: React+Vite+TS+Tailwind+shadcn+lucide+framer-motion+recharts+React Router+TanStack Query+RHF+zod.
BE: FastAPI, Pydantic v2, SQLAlchemy2+Alembic, SQLite (DATABASE_URL→Postgres via psycopg), argon2, PyJWT, slowapi, boto3, PyMuPDF, OpenCV-headless, pytesseract, RapidFuzz, ReportLab, httpx, pytest.
JWT in httpOnly SameSite cookies + CSRF header. `make dev` runs all. .env.example: DATABASE_URL, STORAGE_BACKEND=local|db|s3, S3_BUCKET, AWS_REGION=ap-south-1, OCR_ENGINE=gemini|local|easyocr|tesseract|textract|custom|auto, GEMINI_API_KEY, GEMINI_MODEL, ABHA_VERIFIER=mock|abdm, JWT_SECRET, CORS_ORIGINS, VITE_API_URL.
Write API_CONTRACT.md first; follow exactly.

AUTH
Separate portals /login/patient, /login/professional; role must match stored role. Signup patient: name, ABHA no. (14 digits, normalise 12-3456-7890-1234), optional ABHA address, optional mobile contact, DOB, password. Professional: + HPR ID (mock-verified), specialty, facility. ABHA = unique login id, behind AbhaVerifier iface (mock now, ABDM sandbox later).
Password sign-in: ABHA+password only, no second factor and no phone verification. Signup is single-stage: `/auth/signup/{role}` creates the user and session immediately. argon2, min 10 chars, lockout 5 fails/15 min, auth events→AuditLog.
RBAC: patient sees own data only; professional sees only data shared via ShareGrant.

STORAGE/FILING
StorageProvider iface: LocalDisk(default), S3 (SSE, presigned 5-min URLs). Files only served after auth check.
Key: patients/{pid}/{yyyy}/{clinic}/{docid}/{original|thumb|ocr.json|preprocessed}. sha256, mime sniff, 10MB cap, pdf/png/jpg only, duplicate warning, versioning, soft-delete only. Auto-folders year+clinic, editable tags/visit date/clinic, folder tree, per-patient isolation. ShareGrant(patient,professional,document,status,ts,revoked_at); patient shares/revokes.

MODEL
User(role,abha_number uniq,abha_address,name,mobile optional,dob,password_hash,failed_attempts,locked_until)
PatientProfile(sex,address,emergency_contact,language,accessibility_needs) nullable
ProfessionalProfile(hpr_id,specialty,facility,verified)
Document(patient_id,uploaded_by,clinic,doc_date,filename,storage_key,sha256,mime,version,tags,deleted_at,ocr_engine,ocr_status,raw_text)
MedLine(document_id,line_no,drug,strength,unit,form,frequency,duration_days,start_date,instructions,source_text,bbox,confidence,edited_by,edited_at)
Flag(patient_id,doc_a,doc_b,drug,type,status[open|approved|rejected|needs_info],detail,assigned_professional_id)
ReviewDecision(flag,professional,decision,comment,ts)
AuditLog append-only (ts,actor,role,action,target,note; no update/delete endpoints)
Quarantine(source,row_ref,reason,original_value,ts)

FIXED TEMPLATE v1 (single Pydantic model + JSON schema, easy to edit)
{patient_name,age_sex,doc_date,clinic,doctor_name,doctor_reg_no,medicines:[{drug,strength,unit,form,frequency,duration_days,route,instructions}]}
Each value carries source_doc,line_no,bbox,confidence,engine.

OCR (backend/ocr/, built to be modified, small commented modules)
OcrEngine iface: run(bytes)→{text,lines[{text,bbox,conf}],words,engine,meta}. Engines: Gemini vision (primary, official google-genai SDK, strict JSON, temperature 0, GEMINI_API_KEY + GEMINI_MODEL; `--list-models` checks the key), local EasyOCR (pretrained, CPU, automatic fallback; first run downloads weights), Tesseract (last-resort local fallback, only when installed), Custom (stub: TrOCR line-level, weights in ocr/models), Textract (explicit opt-in). Auto order: gemini→easyocr→tesseract, record the engine used and every failure. These are pretrained models plus human review, not models trained by this project; Gemini sends images to Google, so only synthetic data is allowed.
preprocess.py: grayscale, deskew, denoise, optional adaptive threshold (off by default), upscale; each toggleable (OpenCV primary, Pillow fallback). The original image is kept next to the prepared one.
parser.py: OcrResult→template. Rules: header fields, medicine rows, frequency normaliser (OD/BD/TDS/QID/HS/PRN/…/UNKNOWN), strict digit strength/unit/duration regex. No fuzzy digit repair. Drug match vs ocr/formulary.csv via RapidFuzz is a note only; the transcribed name is never replaced. Unreadable drug → `[unclear]`, frequency → `UNKNOWN`; unreadable strength/unit rows are reported and left for review.
conf<0.8 → needs_review: UI shows image crop beside editable field; PATCH /medlines/{id}, audited. Never silently fix values.
ocr/eval/: 18 synthetic images (14 printed-style, 4 handwriting-style), ground-truth JSON, field/character/row accuracy per engine, failures listed. `python -m app.ocr.eval.build_samples` then `python -m app.ocr.eval.evaluate` (auto plus every usable engine; Gemini is skipped and no accuracy claimed when `GEMINI_API_KEY` is absent).
/ocr-lab: upload, pick engine (auto|gemini|local|easyocr|tesseract|textract|custom), toggle preprocessing, raw text, box overlay, parsed template, per-field conf. Bad key/quota/unsupported image returns 503/429/422 with a plain message.

COMPARE (deterministic, no LLM)
Normalise names; exact=same drug; RapidFuzz≥90=candidate needing confirm. Order by date. Flags: DOSE_INCREASED, DOSE_DECREASED, FREQUENCY_CHANGED, NEW_MEDICINE, NOT_LISTED_LATER, OUTDATED_COURSE, LOW_CONFIDENCE, VERIFIED. Never auto-resolve; show both source lines.

PATIENT UI
Home/profile: signup info + role badge + editable details (empty placeholders; app works empty). "Professionals who edited my prescriptions" cards from audit (name,specialty,facility,HPR,what,when); empty "No professional has edited your prescriptions yet."
Prescriptions tabs Upload|View|Compare:
- Upload: drag-drop/camera, progress, pipeline strip (Upload→Preprocess→OCR→Parse→Review), confidence meter, review/edit with crop beside fields, save into template, auto-file.
- View: preview grid, click→detail (image, table, source links); empty "Your uploaded files will appear here."
- Compare: preview carousel, select files, Compare button below, disabled (aria-disabled + text "Select 2 files") until exactly 2 selected, then lit. Opens side window listing discrepancies with source lines + "Send to a medical professional" (pick professional → ShareGrant + flag assignment).
- Sharing manager with revoke.
PROFESSIONAL UI: dashboard (assigned flags, shared patients), review queue (Approve/Reject/Needs info+comment, confirm modal), source viewer, OCR correction (audited), comparison, handover PDF, profile w/ HPR ID.
SHARED: dashboard bento (conflicts, not-listed, outdated, verified%, recharts donut, animated 9-stage pipeline), comparison table (meds×visits, labelled badges, cell click→split-pane drawer w/ highlighted source line + "Copy source ref (Doc2:L1)"), timeline + handover PDF (ReportLab), Quarantine, Audit, FAQ (flag meanings), Constraint Lab.

C04 (required)
Pydantic validation at every boundary: drug non-empty; strength>0 & <sane max; frequency in known set; real dates; types; length limits; strip control chars. Handle malformed JSON/CSV, dupes, odd Unicode, corrupt/oversize/wrong-type files, path-traversal names. Invalid→Quarantine+reason+AuditLog; valid continue; never crash; never coerce (-50≠50). Parameterised queries. Toast "12 saved, 3 quarantined". sample_bad.csv (neg dose, "32 Oct", dup row, missing drug, odd Unicode, wrong type), POST /lab/inject-bad-data.

C06 (required)
Keyboard-only main workflow (login→upload→review→compare→send→professional opens flag→source→approve→confirm). Skip link, visible focus, semantic HTML (th/scope, landmarks), aria-live, aria-expanded/pressed, modal focus trap+Esc+focus return, labelled password field w/ paste. Status = colour+icon+text. No hover-only info. prefers-reduced-motion off animations. WCAG AA light+dark. Plain-language errors.
Constraint Lab: C04 panel (inject bad dataset, upload sample_bad.csv, live before/after counts); C06 panel (keyboard hint mode, high-contrast/no-colour, larger text, feature checklist).

UI
Cream/near-black/bright-orange editorial theme. Single source of tokens in `frontend/src/index.css`. Fraunces large display face, Inter body. Particle DNA helix hero (slow rotation, scroll reaction, reduced-motion static version, mobile particle cap), small vine/thread near registration. Horizontal feature cards with hover. Outlined and text buttons, not filled blocks. No purple/blue gradients, no emoji, no em dashes, no fake reviews/statistics/counters. Responsive to 360px. Favicon included. Collapsible sidebar/mobile drawer, sticky header, Ctrl/Cmd+K, dark toggle, role-based nav, friendly empty states. No analytics/cookie banner.
Light: bg #F4EEE2 surface #FFFCF5 text #121212 accent #FF5B14 accent-ink #A83A08 warn #8A4300 ok #1F6B45 err #A32020. Dark: bg #121212 surface #1A1A1A text #F4EEE2 accent #FF7A3D. High-contrast and large-text modes remain. Every text pair used meets WCAG AA (measured in TESTING.md).

SEED
Synthetic patients+professionals, demo ABHA numbers, "Demo accounts" helper on login. Patient 3 docs (Clinic A, Clinic B, Discharge): Amlodipine 5mg OD/10mg OD/5mg OD; Atorvastatin 10mg HS/10mg HS/absent; Amoxicillin absent/500mg TDS 5d/500mg TDS; Metformin 500mg BD all. Seed sample images in storage. New accounts show clean empty states.

PHASES
1 scaffold, contract, models+Alembic, seed, theme, layout, StorageProvider, role routing
2 auth (portals, ABHA, password, lockout, RBAC, profiles)
3 storage/filing/upload + OCR package + OCR Lab + review/edit
4 view, compare, flags, share, review queue, audit, handover PDF, dashboard, comparison table+drawer
5 C04+quarantine+Lab; C06+Lab+TESTING.md
6 polish, pytest (auth/RBAC/compare/validation), README (run, env table, swap OCR, enable S3, explicit Textract opt-in), docker-compose last; run everything, fix failures

DONE: zero-config run; both logins with password only; real image upload→OCR→template review→saved; 2-file compare flags; send-to-professional lands in their queue; bad CSV quarantines; keyboard-only workflow; handover PDF; no cross-patient data access.
