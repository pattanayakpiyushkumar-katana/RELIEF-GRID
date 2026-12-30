# RELIEFGRID — Database Design

> **Prototype only. In an emergency call 112.**
> Database engine: **SQLite** via **SQLModel / SQLAlchemy**
> File path: `backend/reliefgrid.db` (ignored by `.gitignore` and excluded from `ReliefGrid.zip`)

---

## 1. Current Live Schema (Verified from `sqlite_master`)

Current row counts as of 2026-12-23:
- `rescueteam`: **5 rows** (all `DEMO`-labeled Kolkata teams)
- `shelter`: **5 rows** (all `DEMO`-labeled Kolkata shelters)
- `sosrequest`: **7 rows** (earlier test records: 2 `pending` w/ Gemini score `90`, 2 `needs manual review`, 2 `approved` assigned to Team 1, 1 `pending` pre-AI)

### Current Entity-Relationship Diagram
```mermaid
erDiagram
    RESCUETEAM {
        INTEGER id PK
        VARCHAR name
        FLOAT lat
        FLOAT lng
        VARCHAR skills
        INTEGER capacity
        BOOLEAN available
    }

    SHELTER {
        INTEGER id PK
        VARCHAR name
        FLOAT lat
        FLOAT lng
        INTEGER capacity
        INTEGER occupancy
    }

    SOSREQUEST {
        VARCHAR id PK "secrets.token_urlsafe(16)"
        VARCHAR message
        FLOAT lat
        FLOAT lng
        INTEGER people "ge=1 (model validation)"
        VARCHAR category
        VARCHAR translation "nullable"
        VARCHAR facts "nullable JSON string"
        VARCHAR priority "high | medium | low"
        INTEGER score "0..100 (Python-computed)"
        VARCHAR reasons "nullable JSON string"
        VARCHAR status "pending | needs manual review | approved | dispatched | rescued | resolved | cancelled"
        INTEGER team_id FK "nullable -> rescueteam.id"
        DATETIME created_at "UTC"
    }

    RESCUETEAM ||--o{ SOSREQUEST : "assigned to"
```

### Column Notes
- **`sosrequest.id`:** 22-character URL-safe cryptographically random string (`secrets.token_urlsafe(16)`, 128 bits of entropy) so citizens cannot guess or enumerate other `/track/:id` URLs.
- **`sosrequest.facts`:** Stored as a JSON-encoded string containing `people_count`, `medical_danger`, `trapped`, `children_or_elderly`, `no_water_or_food`, and `missing_information`.
- **`sosrequest.reasons`:** Stored as a JSON-encoded string array (e.g., `["medical_danger (+40)", "trapped (+30)"]`).
- **`rescueteam.skills`:** Comma-separated string (e.g., `"boat,water-rescue"`). Simple and readable for a beginner prototype.

---

## 2. Current Schema Limitations
1. **No SQLite FK enforcement pragma:** SQLite disables foreign-key constraints unless `PRAGMA foreign_keys=ON` runs on every connection.
2. **No `updated_at` timestamp** on `sosrequest` (cannot tell how long ago a dispatcher approved/dispatched).
3. **No persistent audit table** for human dispatcher approvals and status transitions (`MISSION_LOGS` is currently in browser `localStorage` only).
4. **No DB-level CHECK constraints** for `lat` (`-90..90`), `lng` (`-180..180`), `people >= 1`, `capacity > 0`, or `0 <= occupancy <= capacity`.
5. **No structured indexes** on `sosrequest(status)`, `sosrequest(priority)`, `sosrequest(created_at)`, or `sosrequest(team_id)`.
6. **JSON stored in `VARCHAR`:** Works in SQLite, but forces manual `json.loads()` / `parseJsonSafe()` on every read and creates minor drift between `POST /api/ai/preview` and `POST /api/sos`.
7. **Client-only `DEMO` modules:** Alerts, community reports, warehouses, inventory, and deliveries exist only in `frontend/src/data/demoData.js` and browser `localStorage`.

---

## 3. Planned Additive Schema (Stage 3 & Stage 5 — Not Yet Implemented)

```mermaid
erDiagram
    SOSREQUEST ||--o{ DISPATCHEVENT : "audit trail"
    RESCUETEAM ||--o{ DISPATCHEVENT : "referenced by"
    WAREHOUSE ||--o{ INVENTORYITEM : "stores"
    INVENTORYITEM ||--o{ DELIVERY : "allocated in"

    DISPATCHEVENT {
        INTEGER id PK
        VARCHAR sos_id FK "-> sosrequest.id"
        VARCHAR previous_status
        VARCHAR new_status
        INTEGER team_id FK "nullable -> rescueteam.id"
        VARCHAR approved_by "dispatcher label"
        VARCHAR note "nullable"
        DATETIME created_at "UTC"
    }

    COMMUNITYREPORT {
        INTEGER id PK
        VARCHAR area
        VARCHAR report_type
        VARCHAR note
        BOOLEAN verified "default false"
        BOOLEAN is_demo "default true"
        DATETIME created_at
    }

    WAREHOUSE {
        VARCHAR id PK
        VARCHAR name
        VARCHAR zone
        VARCHAR manager
        INTEGER utilization
        BOOLEAN is_demo
    }

    INVENTORYITEM {
        VARCHAR id PK
        VARCHAR warehouse_id FK
        VARCHAR item
        VARCHAR category
        INTEGER stock
        INTEGER min_threshold
        VARCHAR unit
    }

    DELIVERY {
        VARCHAR id PK
        VARCHAR inventory_item_id FK
        INTEGER qty
        VARCHAR destination
        VARCHAR status
        DATETIME updated_at
    }
```

### Migration Safety Rules (Beginner-Friendly)
1. **Back up first:** Copy `backend/reliefgrid.db` to `backend/reliefgrid.db.bak` before any schema change (note: `*.db` stays gitignored).
2. **Additive changes:** New tables (`dispatchevent`, etc.) are created safely by `SQLModel.metadata.create_all(engine)`. For adding `updated_at` to an existing `sosrequest` table in SQLite, run a one-time `ALTER TABLE sosrequest ADD COLUMN updated_at DATETIME;` check or re-create a clean dev DB if only test rows exist.
3. **Enable foreign keys:** Attach a SQLAlchemy `connect` event listener on `engine` to run `PRAGMA foreign_keys=ON`.
4. **Seed idempotency:** Keep `seed.py` checking existing rows before inserting and keep every seeded name clearly prefixed with **`DEMO`**.
5. **Test isolation:** Automated backend tests (Stage 6) must use an in-memory or temporary SQLite file (`sqlite:///:memory:` or `tmp_path`), never mutating `backend/reliefgrid.db`.
