# RELIEFGRID — Test Report (Stage 10)

> **Prototype only. In an emergency call 112.**
> Date: **2026-12-23**
> Policy: Only tests **actually executed** are marked Pass. Unexecuted checks are explicitly marked **Not Run (Manual)**.

## 1. Automated Verification Executed

### A. Backend API Test Suite (`backend/tests/test_api.py`)
Command:
```powershell
& "backend\.venv\Scripts\python.exe" -m unittest backend/tests/test_api.py -v
```
Result: **PASS — 8 / 8 tests in 3.436s** (isolated temp SQLite DB, `GEMINI_API_KEY=""` fallback mode):
- `test_01_health_and_seeded_public_endpoints` — **PASS**
- `test_02_authentication_failures` (`401` on all protected endpoints missing/wrong PIN) — **PASS**
- `test_03_sos_creation_validation_and_retrieval` (validation, mass-assignment prevention, tracking, updates) — **PASS**
- `test_04_dispatcher_actions_audit_and_persistence` (invalid team `404`, no-team guard `400`, mission + audit persistence, availability sync) — **PASS**
- `test_05_reports_and_resources` (no self-verify, 9 seeded resources across core categories, negative stock `400`, restock persistence) — **PASS**
- `test_06_stage7_full_coordination_lifecycle` (recommendations without auto-assign, `equipment`, `under_review → approved → team_assigned → en_route → arrived → completed` & `unable_to_complete`) — **PASS**
- `test_07_stage8_shelters_and_resource_allocation` (shelter metadata, 4 server filters, stock-capped recommendation without mutating DB, over-allocation `400`, approved allocation + history) — **PASS**
- `test_08_stage9_innovations` (idempotent offline retry returns 1 DB row, citizen feedback CRUD, privacy-safe AI summary, masked transparency history w/ zero `lat`/`lng`) — **PASS**

### B. 12-Step End-to-End Demo Scenario (Isolated Temp SQLite DB)
Result: **PASS (`E2E_DEMO_RESULT=PASS`)**:
1. `[1-3]` `GET /api/health` = `200`, `POST /api/ai/preview` = `200` (`engine=rule-based-fallback`, `cat=rescue`, `prio=high`, `score=60`).
2. `[4-5]` `POST /api/sos` = `201` (`id=O5Yg7wT0...`, `team_id=None`, `status=needs manual review`, idempotency key saved).
3. `[6-7]` `GET /api/sos` = `200` (`count=1`), `PATCH /status` (`under_review`) = `200`.
4. `[8]` `GET /api/sos/{id}/recommendations` = `200` (top match `#1 DEMO Team Alpha - Howrah Boat Unit`, `score=104`, `dist=1.19km`; no auto-assign).
5. `[9-10]` `PATCH /status` (`team_assigned` → `en_route` → `arrived`) = `200`, `200`, `200`.
6. `[11]` `GET /api/sos/{id}` = `200` (`status=arrived`, `team_id=1`), `GET /api/sos/{id}/updates` = `200` (`Updates=5`).
7. `[12]` `PATCH /status` (`completed`) = `200`, Team `#1` freed (`available=True`), `AuditLogs=5`.

### C. Frontend Production Build
Command:
```powershell
cd c:\Users\piyus\ReliefGrid\frontend
npm run build
```
Result: **PASS — built in 2.60s** (`2292` modules transformed):
- `dist/index.html` — `0.83 kB`
- `dist/assets/index-DMjJXvoi.css` — `69.83 kB`
- `dist/assets/index-C1xAy4jt.js` — `709.86 kB` (existing Vite >500 kB chunk warning due to Leaflet)

### D. Static Security & Dist Scan
- `frontend/src` & `frontend/dist` secret check (`AIza`, `GEMINI_API_KEY`, `DISPATCH_PIN=`): **0 hits**
- `backend/*.py` hardcoded key / `print()` check: **0 hits**
- `frontend/src` `dangerouslySetInnerHTML` / `eval(` / `localStorage` PIN check: **0 hits**
- `frontend/src/App.jsx` route check: **10 routes + wildcard fallback confirmed**
- `Navbar.jsx` + `AppShell.jsx` disclaimer `"Prototype only. In an emergency call 112."`: **Confirmed wrapping all 10 routes**

### E. Live Gemini Model Availability Check
Result (boolean/status only — no API key printed):
- `configured=True available=True model=models/gemini-3.5-flash-lite mode=gemini`

### F. Live SQLite Migration (`backend/reliefgrid.db`)
- **10 tables confirmed:** `alert`, `auditlog`, `citizenfeedback`, `communityreport`, `requestupdate`, `rescuemission`, `rescueteam`, `resourceinventory`, `shelter`, `sosrequest`.
- Existing data preserved: `SOS: 7`, `Shelters: 5` (all backfilled), `Teams: 5` (all backfilled with `equipment`), `Resources: 9` (all core categories present), `Feedback: 0`.
- `client_request_id` column and unique index confirmed on `sosrequest`.

---

## 2. Not Run Automatically (Requires Manual Browser Verification)
Automated Chrome browser clicking/screenshots were **not executed** in this session because no Chrome remote-debugging port (`DevToolsActivePort`) was attached. Before presenting to judges, manually verify in Chrome:
- **Desktop (1440px), Tablet (768px), Mobile (390px), Small Mobile (320px)** layout and scroll behavior across all 10 routes.
- **Keyboard navigation:** Tab order, `Skip to main content`, visible focus rings, `Escape` closing modals/sidebars.
- **Map rendering:** OpenStreetMap tiles load online (and error banner + `Retry tiles` works offline).
- **Voice input (Web Speech API):** Microphone permission and transcript editing on `/sos` and `/assistant`.
- **Offline retry in browser:** Toggle DevTools `Network → Offline`, submit draft on `/sos`, confirm `"NOT SENT YET, call 112"` appears, go back online and confirm single submission.
- **Photo preview validation:** Confirm JPG/PNG/WebP ≤ 5 MB previews cleanly and SVG or >5 MB shows an error.
