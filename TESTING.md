# Cura testing

Synthetic data only. Not medical advice. This document covers the automated suite, the C06 keyboard-only workflow and
the measured WCAG AA contrast results.

## Automated suite

```bash
make test
# cd cura-backend && python -m pytest -q
```

Current result: **see the latest pytest output in the conversation** (Python 3.14, SQLite, Tesseract 5.4.0). The suite
uses a password-only auth flow with no messaging transport.

| File | Coverage |
| --- | --- |
| `test_auth.py` | Health/demo accounts, single-stage signup without a mobile, optional E.164 mobile, password login → CSRF → logout, portal/role mismatch, removed verification endpoints return 404, 5-failure password lockout, signup validation, duplicate ABHA |
| `test_rbac.py` | Cross-patient reads blocked, professionals need an active `ShareGrant`, shared review works, role-specific endpoints, upload requires a patient |
| `test_compare.py` | Seeded flags and `source_ref`, two-document selection, deterministic outdated-course rule, frequency changes and no auto-fix |
| `test_upload.py` | Real generated PNG → OCR pipeline → template → saved medlines, ambiguous handwriting (`Smg`, `50Omg`) stays unread instead of being guessed, wrong MIME rejected, CSRF required |
| `test_validation.py` | `sample_bad.csv` saves good rows and quarantines bad ones, malformed JSON, negative strength never coerced, Pydantic boundaries, text/filename hardening, per-patient quarantine scope |

Test isolation: each test gets a temporary SQLite database, storage directory and fresh seeded data. No network,
messaging provider, ABDM or AWS call is made.

Additional checks used for this build:

```bash
npm --prefix frontend run typecheck
npm --prefix frontend run build
cd cura-backend && python -m alembic upgrade head   # on an empty database
```

---

## C06 keyboard-only walkthrough

No mouse is used. The app exposes a skip link, visible focus rings, a focus-trapped dialog, labelled controls,
`aria-live` toasts and route shortcuts.

### 0. Start

1. Run `make dev`.
2. Open `http://localhost:5173` with the keyboard only.
3. Press **Tab**. The first stop is **“Skip to main content”**; press **Enter** to jump past navigation.
4. Press **Ctrl/Cmd + K** anywhere to open **Search Cura**. Type `compare`, use **↑ / ↓**, press **Enter** to navigate,
   or **Esc** to close. Focus returns to the search trigger.

### 1. Patient sign-in

1. Go to `/login/patient` (the default signed-out redirect).
2. **Tab** through: ABHA number → Password → **Sign in** → **Create an account** → **Professional portal** →
   the footer disclaimer.
3. Open **Create an account** and **Tab** through: name → ABHA number → country selector (defaults to `+91`) →
   optional mobile number → date of birth → password → **Create account**.
4. Submit with **Enter**. The account is created immediately. There is no code step and no phone verification.
5. Focus lands on the dashboard. The toast “Welcome, {name}” is announced through `role="status"`.

Seeded demo accounts sign in with their ABHA number and the shared demo password. No phone number is needed.

### 2. Navigation and shell

1. Press **Tab** from the top: disclaimer → **Open navigation menu** (mobile widths only) → **Search pages and
   actions…** → profile → theme toggle → sign out. On desktop the sidebar links follow.
2. Use **Alt + 1** Dashboard, **Alt + 3** Documents, **Alt + 4** Compare, **Alt + 6** Timeline, **Alt + 7** Sharing,
   **Alt + 8** Quarantine, **Alt + 9** Audit. **Alt + 2** Upload is patient-only; **Alt + 5** Review is
   professional-only and is ignored for a patient.
3. Turn on **Profile → Keyboard hints** to show the shortcut labels on navigation items.
4. On the mobile layout, open the menu, Tab through the nav, and press **Esc** — the focus-trapped dialog closes and
   focus returns to the menu button.

### 3. Upload → OCR review

1. **Alt + 2** (or sidebar **Upload**).
2. **Tab** to the file picker, choose `cura-backend/samples/handwriting_1.png` (the native picker is keyboard usable),
   then **Tab** through clinic, date, tags, engine and preprocessing switches.
3. **Tab** to **Upload and process** and press **Enter**.
4. The progress bar and pipeline strip update. When finished, the warning states that both extracted rows are below
   0.80 confidence.
5. **Tab** to a **Review line** action and press **Enter**. The editor opens with a crop beside each field.
6. Correct a value with the keyboard, **Tab** to **Save correction**, press **Enter**. A toast confirms the audit entry.
7. **Alt + 3** → Documents → **Open** the uploaded document. **Tab** to each medication row, edit or confirm with the
   keyboard. The low-confidence meter and source text remain visible.

### 4. Compare, share, review

1. **Alt + 4** Compare. **Tab** to the document checkboxes; check exactly two with **Space**. The explicit **Compare
   selected** button becomes enabled; press **Enter**.
2. **Tab** to a flag cell or badge and press **Enter**. The split-pane drawer opens with both source lines, the
   confidence and the exact removed-medicine text.
3. Press **Esc** to close. Use **Copy source ref** if offered; the copied value looks like `Doc2:L4`.
4. **Alt + 7** Sharing. **Tab** to the professional select and document checkboxes, select with **Space**, then
   **Share selected records** and **Enter**. The grant appears with a **Revoke** button.
5. Sign out (header button, Enter). Sign in on `/login/professional` as Dr. Meera Iyer with the same password flow.
6. **Alt + 5** Review queue. **Tab** to a flag, press **Enter**. **Tab** to **Approve**, **Reject** or **Needs info**,
   add a comment when required, then submit. The flag status and audit trail update; nothing is auto-resolved.

### 5. Constraint lab and quarantine

1. Sign in as a patient and **Alt + 9** or navigate to **Constraint lab**.
2. **Tab** to **Load sample** → **Run validation** (or **Inject bad sample**) → **Enter**.
3. The result shows saved and quarantined counts. **Tab** to **Open quarantine** and confirm each row has a plain reason
   and its original value. There is no edit or delete action.
4. In the **Accessibility lab** panel, toggle **Keyboard hints**, **High contrast** and **Large text** with **Space**.
   Each setting applies immediately and persists in `localStorage`.

### 6. Timeline and PDF

1. **Alt + 6** Timeline. **Tab** to **Download handover PDF** and press **Enter**.
2. The PDF downloads. It contains the visit timeline, open flags with both sources, the synthetic-data footer and the
   exact text **“Not listed in newer prescription. Clinician to confirm.”**

### 7. Dialog and focus rules verified

- `Modal` traps Tab/Shift+Tab, closes on **Esc**, restores focus to the trigger and hides background scrolling.
- Command palette uses `role="combobox"` / `role="listbox"`, `aria-activedescendant`, arrow keys and Enter.
- Icon-only controls have `aria-label`; form errors use `role="alert"`; toasts use `role="status"` or `role="alert"`.
- Native `<details>` FAQ rows work with Enter/Space.
- The skip link targets `#main-content`, which has `tabIndex={-1}`.

---

## WCAG AA contrast results

Measured from the CSS custom properties in `frontend/src/index.css` using the WCAG relative-luminance formula.
AA requires **4.5:1** for normal text and **3:1** for large text / UI boundaries. Every token pair used for text passes.

### Light theme (cream / near-black / orange)

| Pair | Ratio | Result |
| --- | --- | --- |
| Body text `#121212` on cream `#F4EEE2` | **16.21:1** | AAA |
| Muted text `#5C5348` on cream `#F4EEE2` | **6.52:1** | AA |
| Muted text `#5C5348` on surface `#FFFCF5` | **7.36:1** | AAA |
| Orange text `#A83A08` on cream `#F4EEE2` | **5.55:1** | AA |
| Cream text `#FFFCF5` on orange-ink `#A83A08` | **6.26:1** | AA |
| Near-black `#121212` on bright orange `#FF5B14` | **6.03:1** | AA |
| Warning text `#8A4300` on `#FFE8D1` | **6.14:1** | AA |
| Verified text `#1F6B45` on `#DDEEE2` | **5.36:1** | AA |
| Error text `#A32020` on `#FBE0DC` | **6.03:1** | AA |

### Dark theme

| Pair | Ratio | Result |
| --- | --- | --- |
| Body text `#F4EEE2` on `#121212` | **16.21:1** | AAA |
| Muted text `#C5BBAE` on `#121212` | **9.90:1** | AAA |
| Orange text `#FF9A62` on `#121212` | **8.97:1** | AAA |
| Near-black `#121212` on orange `#FF9A62` | **8.97:1** | AAA |
| Warning `#FFB067` on `#33220F` | **8.47:1** | AAA |
| Verified `#7FD3A2` on `#12281D` | **8.72:1** | AAA |
| Error `#FF9B8F` on `#331615` | **8.16:1** | AAA |

### High-contrast mode (light and dark)

| Pair | Ratio | Result |
| --- | --- | --- |
| Black `#000000` on white `#FFFFFF` | **21.00:1** | AAA |
| Muted `#1F1F1F` on white | **16.48:1** | AAA |
| Primary `#7A2A05` on white | **9.72:1** | AAA |
| Warning `#5C2D00` on white | **11.47:1** | AAA |
| Verified `#004D26` on white | **10.05:1** | AAA |
| Error `#8F0000` on white | **9.69:1** | AAA |
| White on black (dark high contrast) | **21.00:1** | AAA |
| Muted `#F4EEE2` on black | **18.17:1** | AAA |
| Primary `#FFB38A` on black | **12.07:1** | AAA |
| Warning `#FFC78A` on black | **13.79:1** | AAA |
| Verified `#8EE6B4` on black | **14.13:1** | AAA |
| Error `#FFB1A8` on black | **12.11:1** | AAA |

All ratios are computed from the tokens in `frontend/src/index.css` with the WCAG relative-luminance formula.
High-contrast mode also replaces soft tinted backgrounds with the page background, so status pills remain readable at
the ratios above. Large text mode raises the root font size to 18px without changing contrast tokens.

---

## Manual end-to-end acceptance checklist

| DONE criterion | Check |
| --- | --- |
| Zero-config run | `make dev` with no `.env`; API seeds on first boot |
| Both logins | Patient and professional portals, password only, role mismatch rejected |
| Real image upload → OCR → template review → saved | `samples/handwriting_1.png`, two low-confidence rows, audited edit |
| 2-file compare flags | Exactly two checkboxes → Compare selected → flags with both sources |
| Send to professional lands in queue | Sharing as patient; Review queue as Dr. Meera Iyer |
| Bad CSV quarantines | Constraint Lab → inject `sample_bad.csv`; Quarantine shows reasons |
| Keyboard-only workflow | Walkthrough above, no mouse |
| Handover PDF | Timeline → download; includes removed-medicine wording |
| No cross-patient data access | RBAC tests plus manual attempt with Rohan Nair's account |
