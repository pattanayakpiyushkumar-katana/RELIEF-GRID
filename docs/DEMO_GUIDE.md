# RELIEFGRID — Hackathon Demo Guide (5-Minute Walkthrough)

> **Prototype only. In an emergency call 112.**

## Before You Start (2 Terminals)

**Terminal 1 — Backend (`http://localhost:8000`):**
```powershell
cd c:\Users\piyus\ReliefGrid\backend
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

**Terminal 2 — Frontend (`http://localhost:5173`):**
```powershell
cd c:\Users\piyus\ReliefGrid\frontend
npm run dev
```

Keep your `DISPATCH_PIN` (from `backend/.env`) ready to type into the Command Centre unlock gate. Never show `backend/.env` on screen during the demo.

---

## 12-Step Live Demo Script

1. **Citizen opens RELIEFGRID (`/`):** Point out the persistent `"Prototype only. In an emergency call 112."` banner, the Kolkata `DEMO` overview map, and quick citizen vs. authority navigation.
2. **Citizen submits a flood SOS (`/assistant` or `/sos`):**
   - Show multilingual triage on `/assistant` (pick a sample in English, বাংলা, हिन्दी, ଓଡ଼ିଆ, or தமிழ்).
   - Click **Analyze** so AI extracts structured fields.
3. **AI extracts emergency information:** Highlight the **Editable AI Estimate**, urgency score reasons, missing info, possible duplicate check, and `"AI outputs are estimates"` notice.
4. **Citizen confirms details & location:** Click **GPS** or **Pick Pin**, check the confirmation box, and click **Confirm & Submit SOS**.
5. **Backend saves request:** Note the browser redirects to `/track/<id>` with an unguessable 128-bit random tracking ID and `SOS Received` timeline stage. Copy this URL!
6. **Dispatcher opens `/dashboard`:** Enter `DISPATCH_PIN` in the unlock box to load live SQLite data. Point out **AI Situation Summary** (`Suggestions Only — Not Verified Facts`, coarse ~1 km area grouping) and **Transparency & Audit History** (masked IDs, zero raw GPS).
7. **Dispatcher reviews the request:** Click the new SOS row to inspect voluntarily shared vulnerability details, request age, coordinates, and scoring reasons. Click **Open in Rescue**.
8. **System recommends a `DEMO` rescue team (`/rescue?sos=<id>`):** Point out the **Recommended DEMO Teams** panel showing `DEMO Team Alpha`, distance, matching skills, equipment, and the **`Never Auto-Assigns`** badge.
9. **Dispatcher explicitly approves assignment:** Click **Select Team**, click **Assign Team**, enter dispatcher name + optional note, tick the **human approval checkbox**, and click **Approve & Save**.
10. **Rescue mission updates:** Advance status through **En Route** and **Arrived** via the approval modal. Show team availability automatically flipping to `Busy` and audit rows appearing in **Audit Trail (DB)**.
11. **Citizen views tracking progress (`/track/<id>`):** Refresh the citizen tracking tab to show the updated 7-stage timeline, assigned `DEMO` team ID, nearby `DEMO` shelters, and submit a privacy-safe **Citizen Feedback** rating.
12. **Dispatcher approves completion:** On `/rescue`, mark **Completed** via the approval modal — show the team automatically freed back to `Available`.

---

## Bonus 60-Second Highlights (if judges ask)
- **Shelter Finder (`/citizen`):** Filter by `Within 5 km`, `80+ open spots`, `Community kitchen`, and `Wheelchair / ramp accessible only`.
- **Resource Management (`/resources`):** Show the **Stock vs. Minimum Threshold** shortage chart, run **Calculate Recommendation Preview** with `500` people on `Medicine` (`High`) to prove it caps at available stock and warns about shortfall, then approve an allocation with the confirmation modal.
- **SOS Heatmap (`/map`):** Toggle **SOS Heatmap**, switch **Time filter**, and point out the `DEMO / SIMULATED` disclaimer.
- **What-If Simulator (`/simulator`):** Drag **Flood severity** to `5`, drop **Road accessibility** to `35%`, click **Recalculate Simulation**, and review the 5 `SIM` outputs.
- **Offline Draft Safety (`/sos`):** Toggle Chrome DevTools `Network → Offline`, confirm the header switches to `Offline — Draft Mode`, submit, and show `"NOT SENT YET, call 112"`.

---

## External Integrations Needed Beyond This Prototype
- Real 112 / SDRF / NDRF dispatch APIs and authenticated live rescue-team GPS.
- Official IMD / municipal flood-boundary and live traffic routing APIs.
- SMS / WhatsApp notifications and per-user RBAC authentication (SSO / MFA).
- Encrypted cloud storage + malware scanning for photo uploads.
