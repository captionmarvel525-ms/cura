# Cura

Cura is a medication reconciliation web app. It reads prescription images or PDFs with a real OCR pipeline, keeps every extracted value tied to its source line and box, and produces deterministic review flags for a clinician. Patients control which documents a professional can open.

**Synthetic data only. Not medical advice.** Cura never prescribes, substitutes medicines, recommends dose changes, or advises stopping a medicine. A medicine missing from a newer prescription is shown as:

> **Not listed in newer prescription. Clinician to confirm.**

## Live site (GitHub Pages)

The frontend is deployed automatically to GitHub Pages on every push to `main`.

- Live UI: `https://<your-github-username>.github.io/<repo-name>/`
- The full app needs a backend API for sign-in, uploads, OCR, sharing, and audit. GitHub Pages hosts only the static frontend.
- To make the live site fully functional, deploy `cura-backend` (Render/Docker instructions below) and set a GitHub Actions repository variable named `VITE_API_URL` to your backend URL (for example `https://cura-api.onrender.com`). Then re-run the “Deploy Cura frontend to GitHub Pages” workflow.

Without `VITE_API_URL`, the Pages site still loads, but API actions will show a clear configuration message instead of trying localhost.

---

## What is real

- Single-step signup and password-only sign-in with Argon2 passwords, a five-failure lockout, and IP rate limits.
- JWT session in an httpOnly `SameSite` cookie and a CSRF header check on every write.
- SQLite locally; Postgres through `DATABASE_URL` using the `psycopg` driver.
- Local disk, S3, or database-backed file storage (`STORAGE_BACKEND=db`) for hosts without a persistent disk.
- OCR pipeline: OpenCV preprocessing, Gemini vision as the primary reader, local EasyOCR (pretrained, CPU) as the
  automatic fallback, and Tesseract only as a last resort. Structured rows keep source text, a cropped box, and
  confidence. Unreadable parts become `[unclear]` and go to human review; medicine names and doses are never guessed.
- A deterministic comparison engine and review flags. No LLM decides anything and nothing is auto-resolved.
- Role-based access control, append-only audit entries, delivery/crop endpoints, a handover PDF, an OCR Lab, and
  accessibility controls.

Names, ABHA numbers, prescriptions, and the seeded visits are synthetic.

### What is deliberately not faked

- No verification code, messaging provider, or phone verification exists anywhere in the app. Signup creates the
  account and session immediately. A mobile number is an optional contact field and is never verified.
- No drug name, dose, frequency, or duration is silently corrected. Values that cannot be read are marked
  `[unclear]` or `UNKNOWN` and require human review.
- The demo accounts below use synthetic ABHA numbers. Sign in with the ABHA number and the shared demo password.

---

## Quick start on Windows (PowerShell)

Requirements:

- Python 3.11 or newer (developed on 3.14)
- Node.js 20 or newer with npm
- EasyOCR (`pip install easyocr`) for local pretrained OCR. The first run downloads its model weights once, so it
  needs internet the first time; later runs are offline. Tesseract is optional and only used as a last resort.

```powershell
# 1. From the repository root, create and activate a virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install backend and frontend dependencies
python -m pip install --upgrade pip
python -m pip install -r cura-backend\requirements.txt
npm --prefix frontend install

# 3. Optional: warm the EasyOCR model once (downloads weights)
python -c "import easyocr; easyocr.Reader(['en'], gpu=False)"

# 4. Start the API and web app together
python scripts\dev.py
```

Open **http://localhost:5173**. The API listens on **http://localhost:8000** and its health check is
**http://localhost:8000/health**.

`scripts/dev.py` prints the LAN address, for example `http://192.168.29.85:5173`, so a phone on the same
network can open the app. The API binds to `0.0.0.0`.

### Port problems and `/health` failures

If port 8000 or 5173 is already taken, `scripts/dev.py` stops immediately and prints the exact PowerShell
commands to find and stop the stale process. This is the most common cause of a browser message such as
"Cannot reach the Cura API".

```powershell
# Find the process holding a port
Get-NetTCPConnection -LocalPort 5173 -State Listen |
  Select-Object LocalAddress,LocalPort,OwningProcess

# Stop it (replace 12345 with the OwningProcess value)
Stop-Process -Id 12345 -Force
```

To use different ports:

```powershell
$env:CURA_API_PORT = "8001"
$env:CURA_WEB_PORT = "5174"
$env:VITE_API_URL = "http://localhost:8001"
python scripts\dev.py
```

If you open the frontend through a LAN address, Vite derives the API host from the page host automatically.
You can still override it explicitly:

```powershell
$env:VITE_API_URL = "http://192.168.29.85:8000"
```

The backend accepts `localhost`, `127.0.0.1`, and private LAN origins by default. The exact browser origin must
be allowed by `CORS_ORIGINS` or by the built-in LAN regex. A blocked CORS request is visible in the browser
console, and the frontend prints the API URL it tried.

### Run the pieces separately

```powershell
# Terminal 1
cd cura-backend
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2
cd frontend
npm run dev -- --host 0.0.0.0 --port 5173
```

---

## Environment variables

Copy `.env.example` from the repository root (or `cura-backend\.env.example`) to `.env`. Never commit a real
`.env` file. `scripts/dev.py` loads `.env` from the repository root or `cura-backend\`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | local SQLite | `postgresql+psycopg://user:pass@host:5432/cura` for Postgres. `postgres://` URLs are converted automatically. |
| `STORAGE_BACKEND` | `local` | `local`, `db`, or `s3`. Use `db` on hosts with an ephemeral disk. |
| `STORAGE_DIR` | `cura-backend/storage` | Local disk root. Keys are path-traversal checked. |
| `S3_BUCKET`, `AWS_REGION` | empty, `ap-south-1` | Used when `STORAGE_BACKEND=s3`. |
| `OCR_ENGINE` | `auto` | `auto`, `gemini`, `local`/`easyocr`, `tesseract`, `textract`, or `custom`. |
| `GEMINI_API_KEY` | empty | Enables Gemini vision. Server-side only. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Model name for vision extraction. Check your key with `python -m app.ocr.gemini_engine --list-models`. |
| `GEMINI_API_BASE` | SDK default | Override only for a compatible gateway. |
| `TESSERACT_CMD` | auto-detected | Full path to `tesseract.exe` on Windows. |
| `JWT_SECRET` | local dev value | **Change in production.** Generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. |
| `SESSION_TTL_MINUTES` | `480` | Session lifetime. |
| `COOKIE_SECURE` | `false` | `true` behind HTTPS. Required with `COOKIE_SAMESITE=none`. |
| `COOKIE_SAMESITE` | `lax` | Use `none` when the frontend and API are on different sites. |
| `CORS_ORIGINS` | localhost and LAN | Comma-separated exact browser origins. |
| `VITE_API_URL` | derived in dev | Public API URL baked into the frontend build. |
| `ABHA_VERIFIER` | `mock` | Format validation only. No ABDM service is called. |

Fixed limits: 10 MB uploads, PDF/PNG/JPG only (MIME sniffed), 10 files per upload, 2000 import rows,
5 failed passwords then a 15-minute lockout.

---

## Sign-in and signup

Signup is a single form: `POST /auth/signup/patient` or `POST /auth/signup/professional` creates the user and
session immediately. There is no phone verification and no messaging step. A mobile number is an optional contact
field.

Sign-in is `POST /auth/login` with the ABHA number, password, and portal. It sets the session cookie and returns
the CSRF token. Five failed passwords lock the account for 15 minutes.

---

## OCR pipeline

```
upload -> MIME sniff -> OpenCV preprocessing -> engine -> structured template -> validation -> review
```

Preprocessing: grayscale, deskew, denoise, optional adaptive threshold, and upscale. Each toggle is visible in
the OCR Lab. Thresholding is off by default because the pretrained engines read a grayscale, denoised page better
than a hard black-and-white one. The original upload is always kept next to the prepared image.

These are **pretrained models plus human review**, not models trained by this project.

Engine order for `auto`:

1. **Gemini vision** (`GEMINI_API_KEY`, `GEMINI_MODEL`) via the official `google-genai` SDK. The prompt asks for
   strict JSON with full text, line boxes, and medicine rows. Temperature is 0. Unreadable values must be
   returned as `null`.
2. **EasyOCR** (pretrained local model, CPU). If Gemini has no key, a bad key, hits quota, or the network fails,
   `auto` falls through to EasyOCR automatically. The UI shows which engine actually produced the text and lists
   every failed attempt.
3. **Tesseract** only as a last resort, and only when it is already installed.

Each medicine row keeps `source_text`, a cropped `bbox`, and a confidence. If a drug name is unreadable, Cura
stores `[unclear]` and forces the row below the review threshold. If a frequency is unreadable, it stores
`UNKNOWN`. If the strength or unit is unreadable, Cura does not invent a value; it marks the row `[unclear]` and
leaves it for a person to read. Exact digits are required: Cura does not translate `O` to `0` or guess a dose.
A formulary resemblance is shown only as a note; the transcribed name is never replaced.

**Data privacy:** Gemini sends the image to Google. Only upload synthetic or fully de-identified images to the
cloud engine unless you have the appropriate consent, contract, and data-processing agreement. For a fully local
run, use `OCR_ENGINE=local` (EasyOCR) or `OCR_ENGINE=tesseract`.

Error handling: the UI and logs show the real reason (missing key, quota, model not found, unsupported image) and
the API returns an honest status code (`503`, `429`, `422`, `502`, `504`) instead of `200` with an error string.

### OCR evaluation

The repository contains 18 synthetic pages (14 printed-style and 4 handwriting-style with a small rotation).
The script detects every engine that can run on the machine and evaluates `auto` plus each usable engine:

```powershell
cd cura-backend
python -m app.ocr.eval.build_samples
python -m app.ocr.eval.evaluate
```

It reports character accuracy (`1 - CER`), mean CER/WER, per-field accuracy for patient, clinic, date, drug,
strength, unit, frequency and duration, exact medicine-row accuracy, and every mismatch. It writes the full JSON to
`cura-backend/app/ocr/eval/eval_report.json` and prints a comparison table.

Real run on this machine (Python 3.14.10, EasyOCR 1.7.2 on CPU, Tesseract 5.4.0, 18 samples):

| Engine | Character accuracy | Mean CER | Mean WER | Field accuracy | Exact medicine rows |
| --- | --- | --- | --- | --- | --- |
| `auto` | 97.73% | 0.0226 | 0.0517 | 91.88% | 29 / 36 (80.56%) |
| `easyocr` | 97.73% | 0.0226 | 0.0517 | 91.88% | 29 / 36 (80.56%) |
| `tesseract` | **99.69%** | 0.0031 | 0.0167 | 90.60% | **31 / 36 (86.11%)** |

`auto` is identical to `easyocr` in this run because there is no Gemini key, so `auto` fell through to the local
engine exactly as designed. Gemini is marked skipped by the script and **no Gemini accuracy is claimed**. With a key,
run `python -m app.ocr.eval.evaluate --engine gemini` to add it to the same comparison.

Per-field accuracy:

| Field | EasyOCR | Tesseract |
| --- | --- | --- |
| Patient name | 1.000 | 1.000 |
| Clinic | 1.000 | 1.000 |
| Document date | 0.611 | 0.944 |
| Drug | 0.861 | 0.889 |
| Strength | 0.972 | 0.889 |
| Unit | 0.972 | 0.889 |
| Frequency | 0.944 | 0.861 |
| Duration | 0.917 | 0.889 |

Genuine failures, left visible on purpose:

- EasyOCR often splits the date line into separate boxes and lists them out of reading order, for example
  `Date: 15`, then `2026`, and `Apr` at the end. The characters are correct, so character accuracy stays high, but
  the parser cannot assemble a date and seven dates stayed empty. It also read the list number as part of the drug
  name in three rows (`1 Glimepiride`, `1 Warfarin`, `1 Sertraline`), missed the Warfarin row in `sample_14.png`,
  and marked one frequency as `UNKNOWN` in `sample_18.png`.
- Tesseract scored 1.000 character accuracy on all 14 printed pages, but on the rotated handwriting-style pages it
  dropped both rows in `sample_3.png`, one row in `sample_9.png`, and one row in `sample_18.png`, and marked one
  frequency as `UNKNOWN` in `sample_14.png`.
- Those clean synthetic renders are **not** evidence that real handwriting works. Real handwriting is the case for
  Gemini vision, and it remains unmeasured until a key is available.

The engines are pretrained models plus human review, not models trained by this project. Every failure above is
listed in the JSON report; no number is estimated.

---

## Tests, typecheck, and production build

```powershell
cd cura-backend
python -m pytest -q

cd ..\frontend
npm run typecheck
npm run build
```

The backend suite covers single-step signup, password sign-in, E.164 validation for the optional mobile,
password lockout, CSRF, RBAC, deterministic comparison, import quarantine,
and a real PNG upload through the OCR pipeline into saved medication lines.

---

## Deployment

The frontend and API are separate services. The API must be reachable over HTTPS, and the browser origin of the
frontend must be in `CORS_ORIGINS`.

### Backend on Render (Docker, Tesseract included)

1. Push this repository to GitHub.
2. In Render, choose **New + > Blueprint**, connect the repository, and apply `render.yaml`.
   It creates the `cura-api` web service and a free Postgres database.
3. Fill the variables marked `sync:false` in the Render dashboard:
   `CORS_ORIGINS`, `GEMINI_API_KEY`.
   Use a placeholder for `CORS_ORIGINS` until the frontend URL exists, for example
   `https://cura-example.vercel.app`.
4. Confirm `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none`, and `STORAGE_BACKEND=db`.
   `JWT_SECRET` is generated by the blueprint.
5. Deploy. Open `https://<your-service>.onrender.com/health` and confirm
   `{"status":"ok","db":"ok"}`. Startup logs should show Gemini configured (if a key was set) or EasyOCR available.
6. Free Render services sleep after inactivity. The first request after a sleep can take 30 seconds or more.

Railway uses the same Dockerfile: create a project from the repository, set the root directory to
`cura-backend`, add a Postgres plugin, and copy the same environment variables. Fly.io can deploy the Dockerfile
with `fly launch` from `cura-backend`, then `fly secrets set` the same keys.

### Frontend on Vercel

1. In Vercel, choose **Add New > Project** and import the repository.
2. Set **Root Directory** to `frontend`. Framework preset: Vite. Build command: `npm run build`. Output: `dist`.
3. Add the environment variable `VITE_API_URL=https://<your-api>.onrender.com` for Production.
4. Deploy. `frontend/vercel.json` supplies the SPA rewrite so direct links such as `/comparison` work.
5. Copy the Vercel URL, then update Render's `CORS_ORIGINS` to that exact origin, for example
   `https://cura-example.vercel.app`, and redeploy or save the variable to restart the API.
6. Open the deployed site, sign up with the form, upload a prescription, and
   confirm the document, callback boxes, and comparison render.

Netlify alternative: import the repository, keep the root directory at the repository root, and Netlify reads
`netlify.toml` (base `frontend`, publish `dist`, SPA redirect). Set `VITE_API_URL` in **Site configuration >
Environment variables** and rebuild.

### If the deployed app cannot reach the API

- Open the API `/health` directly. A 502 or timeout means the backend is asleep, crashed, or failed its health check.
- Open the browser console on the frontend. Cura prints the API URL it called and whether the request failed
  before a response (network/DNS) or was rejected by CORS.
- Confirm `VITE_API_URL` was present at build time. Vite embeds it; changing it later requires a rebuild.
- Confirm `CORS_ORIGINS` contains the exact scheme, host, and port of the frontend, with no trailing slash.
- Confirm `COOKIE_SECURE=true` and `COOKIE_SAMESITE=none` when the sites are on different domains, otherwise the
  session cookie is dropped by the browser.

---

## Project layout

```
cura-backend/
  app/
    routers/          auth, documents, medlines, patients, flags, sharing, audit,
                      quarantine, lab, ocrlab, profiles, meta
    ocr/              base, preprocess, gemini_engine, easyocr_engine, tesseract_engine,
                      textract_engine, rapidocr_engine, parser, eval/
    compare.py        deterministic flags and comparison payloads
    pipeline.py       preprocess -> OCR -> template -> validation
    storage.py        LocalDisk / DBStorage / S3 providers
    security.py       Argon2, JWT, CSRF, ABHA verifier
    seed.py           synthetic visits, medication lines, flags, demo accounts
  alembic/            schema migrations
  tests/              pytest: auth, RBAC, comparison, validation, upload
frontend/
  src/pages/          dashboard, upload, documents, comparison, review, timeline,
                      sharing, quarantine, audit, OCR lab, constraint lab, FAQ, profile
  src/components/     layout, UI primitives, flag badges, marketing hero, editors
  src/context/        auth, theme, accessibility, toasts
scripts/dev.py        cross-platform dev runner with port preflight
```

## API

The implemented contract is in [API_CONTRACT.md](API_CONTRACT.md). FastAPI serves OpenAPI at `/docs`.

## What still needs your action

- Add `GEMINI_API_KEY` to use the primary handwriting reader. Without it, `auto` falls back to local EasyOCR and
  says which engine ran. Check the key's models with `python -m app.ocr.gemini_engine --list-models`, then run
  `python -m app.ocr.eval.evaluate --engine gemini` to compare it on the same images.
- Create the Render and Vercel/Netlify accounts, set the two public URLs, and update `CORS_ORIGINS`.
- Build the Docker image on the host. Docker is not installed on this machine, so
  `cura-backend/Dockerfile` and `render.yaml` were reviewed but not executed here.
- Run the live phone test after deployment. Local tests cannot prove carrier delivery or a production cookie.

## Safety boundaries

- Cura never says to stop, start, substitute, or change a medicine or dose.
- Flags are prompts for a qualified clinician, never decisions. Nothing is auto-resolved.
- OCR values below 0.80 confidence are marked for human review, and corrections are audited.
- Gemini sends images to Google; only synthetic or de-identified images are allowed on the cloud engine. EasyOCR
  and Tesseract run locally.
- This is a prototype, not a medical device.
