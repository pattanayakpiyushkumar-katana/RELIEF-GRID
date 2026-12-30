# RELIEFGRID — API Contract

> **Prototype only. In an emergency call 112.**
> Base URL (local dev): `http://localhost:8000`
> Auth header for authority endpoints: `X-Dispatch-Pin: <value from backend/.env DISPATCH_PIN>`
> Note: `GEMINI_API_KEY` and `DISPATCH_PIN` live strictly in `backend/.env` and are never exposed in frontend code or API responses.

---

## 1. Current Implemented Endpoints (`backend/main.py`)

### Common Error Responses
| HTTP Code | Meaning | Typical JSON Body |
| :--- | :--- | :--- |
| `400` | Invalid business input (e.g., invalid status) | `{"detail": "Invalid status. Allowed: [...]"}` |
| `401` | Missing or wrong `X-Dispatch-Pin` | `{"detail": "Invalid or missing X-Dispatch-Pin header."}` |
| `404` | Record not found (`sos_id` or `team_id`) | `{"detail": "SOS request not found."}` |
| `422` | FastAPI/Pydantic validation failure | `{"detail": [{...}]}` |
| `500` | Server missing `DISPATCH_PIN` env var | `{"detail": "DISPATCH_PIN is not configured on the server."}` |

---

### `GET /api/health` (Public)
Checks backend availability.
- **Response `200`:**
```json
{ "status": "ok", "service": "ReliefGrid API" }
```

---

### `POST /api/ai/preview` (Public)
Previews Gemini triage and Python scoring **without saving** to SQLite. Used by `/assistant`.
- **Request JSON:**
```json
{
  "message": "DEMO Pani bhar gaya hai, 4 log chhat par fase hain",
  "people": 4
}
```
- **Response `200` (AI available):**
```json
{
  "available": true,
  "translation": "Water has filled up, 4 people are trapped on the roof",
  "category": "rescue",
  "facts": {
    "english_translation": "...",
    "category": "rescue",
    "people_count": 4,
    "medical_danger": null,
    "trapped": true,
    "children_or_elderly": null,
    "no_water_or_food": null,
    "missing_information": ["exact location or landmark"]
  },
  "score": 35,
  "priority": "medium",
  "reasons": ["trapped (+30)", "more_than_3_people (+5)"]
}
```
- **Response `200` (AI unavailable / error):**
```json
{
  "available": false,
  "detail": "Gemini AI unavailable. Showing manual/DEMO preview instead."
}
```
- **Audit note (Stage 2/3 fix):** Add `people >= 1`, `message` length bounds, rate limiting, and align `facts` shape with `POST /api/sos`.

---

### `POST /api/sos` (Public)
Saves a citizen SOS request immediately (`status="pending"`, `team_id=null`), then calls Gemini for structured fact extraction and scores deterministically in Python.
- **Request JSON (current `SOSCreate`):**
```json
{
  "message": "Water reached first floor, 4 people trapped",
  "lat": 22.5726,
  "lng": 88.3639,
  "people": 4,
  "category": "rescue"
}
```
  *(Current quirk: `SOSCreate` also accepts optional `translation`, `facts`, `priority`, `score`, `reasons` — planned for removal in Stage 2 so callers cannot spoof triage fields when AI falls back.)*
- **Response `201` (`SOSRequest`):**
```json
{
  "id": "zHUIZgEtxuV-qIBMuH36dQ",
  "message": "...",
  "lat": 22.5726,
  "lng": 88.3639,
  "people": 4,
  "category": "rescue",
  "translation": "...",
  "facts": "{\"people_count\": 4, \"medical_danger\": true, ...}",
  "priority": "high",
  "score": 90,
  "reasons": "[\"medical_danger (+40)\", \"trapped (+30)\", ...]",
  "status": "pending",
  "team_id": null,
  "created_at": "2026-12-22T18:32:16.172646Z"
}
```
- **AI failure fallback (`201`):** Request is **always preserved** with `team_id: null`, `status: "needs manual review"`, and `reasons: "[\"needs manual review\"]"`.
- **Scoring rules (Python, deterministic):**
  - `medical_danger == true`: `+40`
  - `trapped == true`: `+30`
  - `children_or_elderly == true`: `+15`
  - `no_water_or_food == true`: `+10`
  - `max(sos.people, triage.people_count or 0) > 3`: `+5`
  - Tiers: `high` (`60+`), `medium` (`30–59`), `low` (`<30`).
- **Contract note:** Currently `facts` and `reasons` are JSON-encoded **strings** in the response; frontend uses `parseJsonSafe()`.

---

### `GET /api/sos` (`X-Dispatch-Pin` required)
Lists all SOS requests ordered by `created_at` descending.
- **Response `200`:** `SOSRequest[]`
- **Errors:** `401` (missing/wrong PIN), `500` (`DISPATCH_PIN` missing).

---

### `GET /api/sos/{sos_id}` (Public, unguessable random ID)
Returns a single `SOSRequest` for `/track/:id` polling.
- **Response `200`:** `SOSRequest`
- **Errors:** `404` if not found.

---

### `PATCH /api/sos/{sos_id}/status` (`X-Dispatch-Pin` required)
Human dispatcher updates an SOS request's status and optionally assigns/clears `team_id`.
- **Request JSON (`SOSStatusUpdate`):**
```json
{
  "status": "approved",
  "team_id": 1
}
```
  - `team_id` is optional; omitting it leaves the current `team_id` unchanged, passing `null` clears it, passing an integer verifies the `RescueTeam` exists (`404` otherwise).
  - Allowed `status` values: `"pending"`, `"needs manual review"`, `"approved"`, `"dispatched"`, `"rescued"`, `"resolved"`, `"cancelled"`.
- **Response `200`:** updated `SOSRequest`.
- **Errors:** `400` invalid status, `401` invalid PIN, `404` SOS or team not found.
- **Audit note (Stage 2/3 fix):** Require `team_id` when transitioning to `"dispatched"`, log a `DispatchEvent`, and sync `RescueTeam.available`.

---

### `GET /api/teams` (`X-Dispatch-Pin` required)
Lists all seeded/stored rescue teams.
- **Response `200`:**
```json
[
  {
    "id": 1,
    "name": "DEMO Team Alpha - Howrah Boat Unit",
    "lat": 22.5958,
    "lng": 88.2636,
    "skills": "boat,water-rescue",
    "capacity": 6,
    "available": true
  }
]
```

---

### `GET /api/shelters/nearby` (Public)
Returns relief shelters sorted by Haversine distance (km) ascending.
- **Query Params:** `lat` (default `22.5726`), `lng` (default `88.3639`), `limit` (`1..20`, default `5`).
- **Response `200`:**
```json
[
  {
    "id": 4,
    "name": "DEMO Shelter - Park Circus School Camp",
    "lat": 22.5435,
    "lng": 88.367,
    "capacity": 180,
    "occupancy": 110,
    "distance_km": 3.25
  }
]
```

---

## 2. Planned Additions (Not Yet Implemented)
| Method | Endpoint | Auth | Stage | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/verify` | `X-Dispatch-Pin` | 2 | Dedicated PIN check endpoint without downloading full SOS table |
| `GET` | `/api/sos/{sos_id}/events` | `X-Dispatch-Pin` | 3 | Persistent dispatcher approval & status audit log |
| `PATCH` | `/api/teams/{team_id}` | `X-Dispatch-Pin` | 3 | Manual dispatcher toggle of team availability / location |
| `PATCH` | `/api/shelters/{shelter_id}` | `X-Dispatch-Pin` | 3 | Update shelter occupancy with `0 <= occupancy <= capacity` |
| `GET / POST` | `/api/reports` | Public GET / validated POST | 5 | Share `DEMO` community reports across devices (flagged `verified=false`) |
| `GET` | `/api/alerts` | Public | 5 | Serve `DEMO` flood advisories from SQLite |
| `GET / POST` | `/api/resources` & `/api/deliveries` | `X-Dispatch-Pin` | 5 | Optional backend persistence for warehouse inventory |

---

## 3. CORS & Environment Contract
- **Current CORS:** `allow_origins=["http://localhost:5173"]`, `allow_methods=["*"]`, `allow_headers=["*"]`, `allow_credentials=True`.
- **Planned CORS (Stage 2):** Read comma-separated `ALLOWED_ORIGINS` from `backend/.env` defaulting to `http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174`.
- **Frontend API base URL (Stage 2):** `import.meta.env.VITE_API_URL || 'http://localhost:8000'`.
