# RELIEFGRID — Final Project, Security & Safety Audit (Stage 10)

> **Prototype only. In an emergency call 112.**
> Updated: **2026-12-23**

## 1. Architecture Summary
RELIEFGRID runs as a decoupled local web application:
- **Frontend (`frontend/`):** React 19, Vite 7, Tailwind CSS v4, React Router 7, Leaflet + free OpenStreetMap tiles (zero map API key), Lucide icons, 10 routes (`/` through `/resources`).
- **Backend (`backend/`):** FastAPI, SQLModel, SQLite (`backend/reliefgrid.db`, 10 tables), `PRAGMA foreign_keys=ON`, additive schema migrations, `google-genai` (`models/gemini-3.5-flash-lite`) with transparent Python rule-based fallback.
- **Auth:** `X-Dispatch-Pin` header verified with `secrets.compare_digest()` against `DISPATCH_PIN` in `backend/.env` (stored in browser `sessionStorage` only for the active tab, never `localStorage`).

## 2. Security Audit Checklist
| Area | Status | Notes |
| :--- | :--- | :--- |
| No secrets in frontend code or `dist/` | **Pass** | Verified via static scan (`0` matches for `AIza`, `GEMINI_API_KEY`, `DISPATCH_PIN=` in `frontend/src` and `frontend/dist`). |
| `.env` ignored & templates tracked | **Fixed (Stage 10)** | Updated `.gitignore` to allow `!.env.example`, `!backend/.env.example`, `!frontend/.env.example` and ignore `*.db`, `*.db.bak`, `*.zip`. Added root `.env.example` and `frontend/.env.example`. |
| Dispatcher PIN protection | **Pass** | `require_dispatch_pin` uses `secrets.compare_digest()`. Missing/wrong PIN returns `401` across all 12 protected endpoints. |
| No unauthorized status/team updates | **Pass** | `PATCH /api/sos/{id}/status` requires `X-Dispatch-Pin`, validates team existence (`404`), and blocks `team_assigned`/`en_route`/`arrived`/`dispatched` without a team (`400`). |
| Input validation & mass assignment | **Pass** | Strict Pydantic bounds on `SOSCreate`, `SOSStatusUpdate`, `CommunityReportCreate`, `ResourceAllocateRequest`, `CitizenFeedbackCreate`. Citizens cannot spoof `score`, `priority`, `team_id`, or `verified`. |
| File upload restrictions | **Hardened (Stage 10)** | `SosPage.jsx` photo preview now enforces `['image/jpeg', 'image/png', 'image/webp']` (blocking SVG) and a `5 MB` max size limit; photos remain local preview only (not uploaded to server). |
| CORS configuration | **Hardened (Stage 10)** | Origins restricted to `ALLOWED_ORIGINS` env list (no wildcard `*`). Tightened `allow_methods` to `GET, POST, PATCH, OPTIONS` and `allow_headers` to `Content-Type, X-Dispatch-Pin`. |
| Error handling | **Pass** | Global `SQLAlchemyError` handler returns clean `500` JSON without stack traces; HTTP error responses omit keys and internals. |
| Audit logs & idempotency | **Pass** | `AuditLog` records every dispatcher status, team availability, and stock allocation action; `SOSRequest.client_request_id` unique index prevents duplicate offline retries. |
| No `dangerouslySetInnerHTML` / `eval` / `print()` | **Pass** | Verified via static scan (`backend/*.py` and `frontend/src`). |

## 3. Safety Audit Checklist
| Requirement | Status | Evidence |
| :--- | :--- | :--- |
| `"Prototype only. In an emergency call 112."` on every page | **Pass** | Persistent top banner in `Navbar.jsx` (with `tel:112`) and footer in `AppShell.jsx`, wrapping all 10 routes. |
| All seeded data labeled `DEMO` | **Pass** | Teams, shelters, alerts, community reports, warehouses, inventory items, and sandbox incidents carry `DEMO` labels. |
| All simulated analytics labeled `SIMULATED` | **Pass** | `SimulatorPage.jsx` (`ALL RESULTS SIMULATED`, `SIM` badges), flood zones, and heatmap clusters carry explicit `DEMO`/`SIMULATED` notices. |
| Human-in-the-loop (no auto-dispatch / auto-allocate) | **Pass** | Recommendations endpoints never write to DB; `DispatchModal` and `AllocationModal` require explicit confirmation checkbox + `X-Dispatch-Pin`. |
| No false live GPS or live flood-boundary claims | **Pass** | Map banner and team cards state coordinates are `DEMO` base locations (not live GPS) and zones/heatmaps are simulated. |
| AI outputs require human review | **Pass** | Assistant requires confirmation checkbox before submitting; Situation Summary displays `"Suggestions Only — Not Verified Facts"`. |
| Offline SOS drafts never falsely shown as delivered | **Pass** | `SosPage.jsx` restores drafts with `"Saved draft restored — NOT SENT YET"` and queues failures with `"NOT SENT YET, call 112"`. |
| Privacy protection | **Pass** | `GET /api/ai/situation-summary` groups into ~1 km coarse zones; `GET /api/transparency/history` masks SOS IDs and omits raw `lat`/`lng`. |

## 4. Known Residual Risks / Production Gaps
1. **No Git repository initialized yet** (`Test-Path .git` is `False`) — initialize Git before collaborative work so `.gitignore` actively protects secrets.
2. **Single shared `DISPATCH_PIN`:** Suitable for a hackathon demo only; production requires per-user auth (JWT/SSO + RBAC + MFA).
3. **No server-side rate limiting yet:** Add reverse-proxy or middleware rate limiting before exposing publicly.
4. **Local-only image preview:** Citizen photos are not stored on a server (safe for prototype; production needs signed object storage + scanning).
5. **Vite bundle warning (~710 kB):** Leaflet is eagerly bundled; non-blocking, optional code-splitting improvement for later.
6. **Legacy `ReliefGrid.zip`:** Existing archive predates Stages 1–10 and is now ignored by `.gitignore`; rebuild only if sharing a snapshot.
