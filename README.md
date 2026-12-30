# RELIEFGRID

**Every Request Matters. Every Response Counts.**

> **Prototype only. In an emergency call 112.**

RELIEFGRID is a hackathon flood SOS prototype connecting flood-affected citizens with **human-approved** rescue teams, multilingual AI triage, offline draft queuing, interactive mapping, shelter discovery, and transparent relief-resource management.

## Safety & Transparency Rules
- **Human-in-the-loop dispatch:** A human dispatcher must explicitly approve every rescue assignment, operational status change, and resource allocation (never auto-assigns or auto-allocates).
- **No secrets committed:** Keep `GEMINI_API_KEY` and `DISPATCH_PIN` exclusively inside `backend/.env`. Never put secrets in `frontend/.env` or version control.
- **Sample & simulated labels:** All seeded teams, shelters, alerts, community reports, warehouses, stock, heatmap clusters, and simulator outputs are clearly labeled **`DEMO`** or **`SIMULATED`**.
- **Emergency disclaimer:** Every page header and footer displays `"Prototype only. In an emergency call 112."` with a clickable `tel:112` link.
- **Privacy:** Coarse ~1 km neighborhood grouping is used in AI Situation Summaries, and citizen SOS IDs are masked in shared transparency history views.

## Tech Stack
- **Frontend:** React 19, Vite 7, Tailwind CSS v4, React Router 7, Leaflet + OpenStreetMap (no API key required), Lucide icons
- **Backend:** FastAPI, SQLModel, SQLite (`backend/reliefgrid.db`), Pydantic, `google-genai` (Gemini), `python-dotenv`

## Project Structure
```text
ReliefGrid/
├── .env.example              # Combined environment reference (placeholders only)
├── .gitignore                # Excludes .env, *.db, *.db.bak, *.zip; tracks *.env.example
├── AGENTS.md                 # Project, workflow & safety rules
├── README.md                 # Setup and overview
├── docs/
│   ├── PROJECT_AUDIT.md      # Final security, safety & architecture audit
│   ├── IMPLEMENTATION_PLAN.md# Completed Stages 1–10 roadmap
│   ├── API_CONTRACT.md       # REST endpoint reference
│   ├── DATABASE_DESIGN.md    # SQLModel schema reference
│   ├── TEST_REPORT.md        # Executed test results & manual QA checklist
│   └── DEMO_GUIDE.md         # Step-by-step 12-stage hackathon demo script
├── backend/
│   ├── .env.example          # Backend env template (copy to backend/.env)
│   ├── ai.py                 # Gemini structured triage (EN/BN/HI/OR/TA) + fallback + summary
│   ├── database.py           # SQLite engine, PRAGMA foreign_keys=ON, additive migrations
│   ├── main.py               # FastAPI endpoints, PIN auth, recommendations, transparency
│   ├── models.py             # 10 SQLModel tables + strict Pydantic request schemas
│   ├── requirements.txt      # Python dependencies
│   ├── seed.py               # Seeded Kolkata DEMO teams, shelters, alerts, stock
│   └── tests/test_api.py     # 8 automated API & lifecycle tests
└── frontend/
    ├── .env.example          # Optional public VITE_API_URL template
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx           # All 10 routes
        ├── index.css         # Theme tokens, focus styles, dark map tile filter
        ├── components/       # AppShell, Navbar, CommandSidebar, MobileBottomNav, LeafletMap, Charts, AllocationModal, DispatchModal, ui/
        ├── data/demoData.js  # Clearly labeled DEMO / SIMULATED datasets
        ├── lib/              # api.js & utils.js
        └── pages/            # All 10 page views
```

## Exact Startup Commands (Windows PowerShell)

### 1. Backend (`http://localhost:8000`)
```powershell
cd c:\Users\piyus\ReliefGrid\backend
Copy-Item .env.example .env   # only if backend\.env does not exist yet
# Edit backend\.env with your real DISPATCH_PIN, GEMINI_API_KEY, and GEMINI_MODEL=gemini-3.5-flash-lite

python -m venv .venv          # only on first-time setup
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

### 2. Frontend (`http://localhost:5173`)
Open a second PowerShell terminal:
```powershell
cd c:\Users\piyus\ReliefGrid\frontend
npm install                   # only on first-time setup
npm run dev
```

### 3. Run Automated Verification
```powershell
cd c:\Users\piyus\ReliefGrid
& "backend\.venv\Scripts\python.exe" -m unittest backend/tests/test_api.py -v
cd frontend
npm run build
```

## Routes (10 total)
- `/` — Public Landing Page
- `/citizen` — Citizen Flood Hub (multilingual EN/BN/HI, Shelter Finder w/ distance, capacity, accessibility & facility filters, alerts, community reports)
- `/sos` — 4-Step Mobile SOS Form (GPS + map pin, voice EN/BN/HI, image preview limited to JPG/PNG/WebP ≤ 5 MB, offline auto-draft & duplicate-safe retry queue)
- `/track/:id` — Citizen Request Tracking Timeline (7 stages + halted alert, nearby shelters, privacy-safe Citizen Feedback)
- `/assistant` — Conversational AI Emergency Assistant (English, Bengali, Hindi, Odia, Tamil; editable estimate, duplicate warnings, GPS/pin confirmation)
- `/dashboard` — Authority Command Centre (KPIs, queue w/ age/coords/vulnerability, AI Situation Summary, Transparency & Audit History)
- `/map` — Interactive Disaster Map (OpenStreetMap, distinct marker shapes, simulated flood zones, toggleable SOS Heatmap clusters, time/category/severity filters)
- `/rescue` — Rescue Coordination (team ID/skills/equipment/DEMO base location/current mission, Ranked `DEMO` Team Recommendations, explicit approval modal, Audit Trail)
- `/simulator` — What-If Disaster Simulator (6 sliders, disrupted zones, 5 `SIMULATED` outputs, before/after comparison chart)
- `/resources` — Shelter & Resource Management (Food, Drinking Water, Medicine, Blankets, First-Aid, Other; shortage chart, allocation recommendation preview, confirmation modal, inventory history)

## Key Backend Endpoints
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | API health check |
| `GET` | `/api/ai/status` | Public | Check Gemini model availability (never leaks key) |
| `POST` | `/api/ai/preview` | Public | Structured triage estimate + duplicate similarity check |
| `POST` | `/api/sos` | Public | Create SOS (supports `client_request_id` idempotency) |
| `GET` | `/api/sos/{id}` | Public | Track single SOS by unguessable 128-bit random ID |
| `GET` | `/api/sos/{id}/updates` | Public | Public status timeline updates |
| `POST`/`GET` | `/api/sos/{id}/feedback` | Public | Privacy-safe citizen rating & optional comment |
| `GET` | `/api/shelters/nearby` | Public | `DEMO` shelters with distance/capacity/accessibility/facility filters |
| `GET` | `/api/alerts` | Public | Active `DEMO` alerts |
| `GET`/`POST` | `/api/reports` | Public | `DEMO` community hazard reports (cannot self-verify) |
| `GET` | `/api/sos` | `X-Dispatch-Pin` | List all SOS requests |
| `GET` | `/api/sos/{id}/recommendations` | `X-Dispatch-Pin` | Ranked `DEMO` rescue team suggestions (no auto-assign) |
| `PATCH` | `/api/sos/{id}/status` | `X-Dispatch-Pin` | Dispatcher-approved status/team update + audit log |
| `GET` | `/api/teams` | `X-Dispatch-Pin` | List `DEMO` rescue teams incl. equipment |
| `PATCH` | `/api/teams/{id}` | `X-Dispatch-Pin` | Manual team availability update |
| `GET` | `/api/missions` | `X-Dispatch-Pin` | Rescue missions |
| `GET` | `/api/audit-logs` | `X-Dispatch-Pin` | Dispatcher & inventory audit log |
| `GET` | `/api/resources` | `X-Dispatch-Pin` | `DEMO` warehouse inventory |
| `GET` | `/api/resources/history` | `X-Dispatch-Pin` | Inventory audit history |
| `POST` | `/api/resources/recommend-allocation` | `X-Dispatch-Pin` | Transparent stock-capped allocation preview |
| `POST` | `/api/resources/allocate` | `X-Dispatch-Pin` | Commit approved allocation (rejects over-allocation) |
| `PATCH` | `/api/resources/{id}` | `X-Dispatch-Pin` | Stock adjustment / restock |
| `GET` | `/api/ai/situation-summary` | `X-Dispatch-Pin` | Privacy-safe aggregate summary + AI advisory suggestions |
| `GET` | `/api/transparency/history` | `X-Dispatch-Pin` | Masked unified incident, dispatcher, allocation & feedback logs |

## What Still Requires External Integration for Production
- Real emergency dispatch integration (112 / SDRF / NDRF) and verified live rescue-team GPS feeds.
- Real official weather/flood-boundary feeds (IMD / municipal GIS).
- Real SMS / WhatsApp / push notifications and verified multi-user auth (JWT/RBAC + SSO instead of shared `DISPATCH_PIN`).
- Cloud object storage + virus scanning for citizen photo uploads (currently local browser preview only).
- Hosted Postgres/PostGIS + rate limiting + HTTPS deployment.
- Live Gemini API quota/billing (`GEMINI_API_KEY` already verified configured locally for `models/gemini-3.5-flash-lite`; falls back cleanly to Python rules if unavailable).
