from contextlib import asynccontextmanager
import json
import math
import os
from pathlib import Path
import secrets
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlmodel import Session, select

from ai import (
    analyze_sos_message,
    check_gemini_status,
    find_similar_reports,
    generate_situation_recommendations,
    rule_based_triage,
    score_sos,
)
from database import create_db_and_tables, engine, get_session
from models import (
    AIPreviewRequest,
    Alert,
    AuditLog,
    CitizenFeedback,
    CitizenFeedbackCreate,
    CommunityReport,
    CommunityReportCreate,
    RequestUpdate,
    RescueMission,
    RescueTeam,
    ResourceAdjustRequest,
    ResourceAllocateRequest,
    ResourceInventory,
    ResourceRecommendRequest,
    SOSCreate,
    SOSRequest,
    SOSStatusUpdate,
    Shelter,
    TeamAvailabilityUpdate,
    utc_now,
)
from seed import seed_demo_data

load_dotenv(Path(__file__).resolve().parent / ".env")

ALLOWED_STATUSES = {
    # Stage 7 primary workflow statuses
    "received",
    "under_review",
    "approved",
    "team_assigned",
    "en_route",
    "arrived",
    "completed",
    "unable_to_complete",
    # Backward-compatible aliases from earlier stages
    "pending",
    "needs manual review",
    "dispatched",
    "rescued",
    "resolved",
    "cancelled",
}

TEAM_REQUIRED_STATUSES = {"team_assigned", "en_route", "arrived", "dispatched"}
ACTIVE_MISSION_STATUSES = {"approved", "team_assigned", "en_route", "arrived", "dispatched"}
BUSY_TEAM_STATUSES = {"team_assigned", "en_route", "arrived", "dispatched"}
CLOSED_STATUSES = {"completed", "unable_to_complete", "rescued", "resolved", "cancelled"}

CATEGORY_SKILL_MAP = {
    "rescue": {"boat", "water-rescue", "rope-rescue", "diving"},
    "medical": {"medical", "first-aid"},
    "food_water": {"food-water", "evacuation"},
    "shelter": {"evacuation", "food-water"},
    "other": {"evacuation", "boat"},
    "general": {"evacuation", "boat"},
}

# DEMO warehouse staging coordinates for transparent distance estimates (NOT live traffic)
WAREHOUSE_COORDS = {
    "DEMO Hub — Salt Lake Central Depot": (22.5735, 88.4140),
    "DEMO Hub — Howrah Riverfront Store": (22.5890, 88.2990),
    "DEMO Hub — Behala Relief Warehouse": (22.5010, 88.3160),
}

# Transparent unit allocation ratio: units needed per N affected people (before severity multiplier)
SEVERITY_MULTIPLIER = {"high": 1.5, "medium": 1.2, "low": 1.0}


def _per_person_ratio(item_name: str, category: str) -> tuple[float, str]:
    lower_name = item_name.lower()
    lower_cat = category.lower()
    if "water" in lower_name and "tablet" not in lower_name:
        return 0.25, "1 x 10L water can per 4 people"
    if "tablet" in lower_name:
        return 0.1, "1 purification box per 10 people"
    if "food" in lower_cat or "ration" in lower_name:
        return 1.0, "1 ration pack per person"
    if "medicine" in lower_cat or "ors" in lower_name:
        return 0.5, "1 medicine/ORS pack per 2 people"
    if "blanket" in lower_cat or "blanket" in lower_name:
        return 1.0, "1 blanket per person"
    if "first-aid" in lower_cat or "trauma" in lower_name:
        return 0.125, "1 first-aid kit per 8 people"
    if "boat" in lower_name:
        return 0.1, "1 boat per 10 people"
    if "jacket" in lower_name:
        return 1.0, "1 life jacket per person"
    if "lantern" in lower_name:
        return 0.2, "1 solar lantern per 5 people"
    return 0.25, "1 unit per 4 people"


def _compute_resource_recommendation(
    resource: ResourceInventory,
    people_affected: int,
    severity: str,
    shelter: Shelter | None = None,
) -> dict:
    ratio, ratio_label = _per_person_ratio(resource.item, resource.category)
    multiplier = SEVERITY_MULTIPLIER.get(severity, 1.0)
    shelter_open = max(0, shelter.capacity - shelter.occupancy) if shelter else None

    effective_people = people_affected
    capacity_note = None
    if shelter is not None and people_affected > shelter_open:
        capacity_note = (
            f"Warning: {people_affected} affected exceeds {shelter_open} open spot(s) at {shelter.name}. "
            "Consider splitting across another DEMO shelter."
        )

    raw_need = max(1, math.ceil(effective_people * ratio * multiplier))
    recommended_qty = min(raw_need, resource.stock)
    shortfall_qty = max(0, raw_need - resource.stock)

    distance_km = None
    delivery_note = "Select a DEMO shelter to estimate hub-to-shelter distance."
    wh_coords = WAREHOUSE_COORDS.get(resource.warehouse)
    if wh_coords and shelter is not None:
        distance_km = round(haversine_km(wh_coords[0], wh_coords[1], shelter.lat, shelter.lng), 2)
        if distance_km > 8:
            delivery_note = f"DEMO hub is {distance_km} km away — allow extra transit time for waterlogged roads."
        else:
            delivery_note = f"DEMO hub is {distance_km} km away (straight-line DEMO estimate, not live routing)."

    steps = [
        f"Base need: {effective_people} people × {ratio_label} = {math.ceil(effective_people * ratio)} {resource.unit}",
        f"Severity multiplier ({severity}): ×{multiplier} → {raw_need} {resource.unit} needed",
        f"Available warehouse stock cap: min({raw_need}, {resource.stock}) → {recommended_qty} {resource.unit}",
    ]
    if shortfall_qty > 0:
        steps.append(f"Shortfall: {shortfall_qty} {resource.unit} cannot be met from current stock.")
    if capacity_note:
        steps.append(capacity_note)

    return {
        "resource_id": resource.id,
        "item": resource.item,
        "category": resource.category,
        "warehouse": resource.warehouse,
        "unit": resource.unit,
        "available_stock": resource.stock,
        "min_threshold": resource.min_threshold,
        "raw_need_qty": raw_need,
        "recommended_qty": recommended_qty,
        "shortfall_qty": shortfall_qty,
        "severity": severity,
        "severity_multiplier": multiplier,
        "people_affected": people_affected,
        "shelter_id": shelter.id if shelter else None,
        "shelter_name": shelter.name if shelter else None,
        "shelter_available_capacity": shelter_open,
        "distance_km": distance_km,
        "delivery_note": delivery_note,
        "capacity_warning": capacity_note,
        "steps": steps,
        "is_demo": True,
        "requires_human_approval": True,
    }


def _get_allowed_origins() -> list[str]:
    raw = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174",
    )
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def _extract_facts_dict(triage) -> dict:
    return {
        "people_count": triage.people_count,
        "medical_danger": triage.medical_danger,
        "trapped": triage.trapped,
        "children_or_elderly": triage.children_or_elderly,
        "no_water_or_food": triage.no_water_or_food,
        "vulnerability_notes": triage.vulnerability_notes,
        "location_text": triage.location_text,
        "location_needs_confirmation": True,
        "urgency_recommendation": triage.urgency_recommendation,
        "confidence_level": triage.confidence_level,
        "explanation": triage.explanation,
        "missing_information": triage.missing_information,
    }


@asynccontextmanager
async def lifespan(_app: FastAPI):
    create_db_and_tables()
    with Session(engine) as session:
        seed_demo_data(session)
    yield


app = FastAPI(title="ReliefGrid API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Content-Type", "X-Dispatch-Pin"],
)


@app.exception_handler(SQLAlchemyError)
def handle_database_error(_request: Request, _exc: SQLAlchemyError):
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "A database error occurred. Please try again."},
    )


def require_dispatch_pin(
    x_dispatch_pin: str | None = Header(default=None, alias="X-Dispatch-Pin"),
) -> None:
    expected_pin = os.getenv("DISPATCH_PIN", "")
    if not expected_pin:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="DISPATCH_PIN is not configured on the server.",
        )
    if not x_dispatch_pin or not secrets.compare_digest(x_dispatch_pin, expected_pin):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Dispatch-Pin header.",
        )


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_radius_km = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2) ** 2
    )
    return 2 * earth_radius_km * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _sync_team_availability(session: Session, team_id: int) -> None:
    team = session.get(RescueTeam, team_id)
    if not team:
        return
    busy_missions = session.exec(
        select(RescueMission).where(RescueMission.team_id == team_id)
    ).all()
    is_busy = any(m.status in BUSY_TEAM_STATUSES for m in busy_missions)
    team.available = not is_busy
    session.add(team)


def _recommend_teams(sos: SOSRequest, teams: list[RescueTeam]) -> list[dict]:
    """Deterministic team recommendation — NEVER assigns a team automatically."""
    preferred_skills = CATEGORY_SKILL_MAP.get(str(sos.category or "general").lower(), set())
    recs: list[dict] = []

    for team in teams:
        score = 0
        reasons: list[str] = []

        if team.available:
            score += 40
            reasons.append("Available now (+40)")
        else:
            reasons.append("Currently busy (+0)")

        team_skills = {s.strip().lower() for s in str(team.skills or "").split(",") if s.strip()}
        matched_skills = sorted(team_skills & preferred_skills)
        if matched_skills:
            score += 35
            reasons.append(f"Matching skills: {', '.join(matched_skills)} (+35)")

        if team.capacity >= sos.people:
            score += 15
            reasons.append(f"Capacity covers {sos.people} people (+15)")
        else:
            score += 5
            reasons.append(f"Partial capacity {team.capacity}/{sos.people} (+5)")

        dist_km = round(haversine_km(sos.lat, sos.lng, team.lat, team.lng), 2)
        dist_bonus = max(0, round(15 - dist_km))
        score += dist_bonus
        reasons.append(f"DEMO base {dist_km} km away (+{dist_bonus})")

        recs.append(
            {
                "team_id": team.id,
                "name": team.name,
                "lat": team.lat,
                "lng": team.lng,
                "skills": team.skills,
                "equipment": team.equipment,
                "capacity": team.capacity,
                "available": team.available,
                "distance_km": dist_km,
                "demo_location": True,
                "recommendation_score": score,
                "reasons": reasons,
            }
        )

    recs.sort(key=lambda r: (r["recommendation_score"], -r["distance_km"]), reverse=True)
    return recs


# ---------------------------------------------------------------------------
# Public Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "ReliefGrid API"}


@app.get("/api/ai/status")
def get_ai_status(refresh: bool = Query(default=False)):
    return check_gemini_status(force=refresh)


@app.post("/api/ai/preview")
def preview_ai_triage(payload: AIPreviewRequest, session: Session = Depends(get_session)):
    clean_message = payload.message.strip()
    recent_records = session.exec(
        select(SOSRequest).order_by(SOSRequest.created_at.desc()).limit(30)
    ).all()

    try:
        triage = analyze_sos_message(clean_message)
        engine_used = "gemini"
        available = True
        needs_manual_review = False
        notice = "AI-generated estimate via Gemini — verify facts and location before submitting."
    except Exception:
        triage = rule_based_triage(clean_message, payload.people)
        engine_used = "rule-based-fallback"
        available = False
        needs_manual_review = True
        notice = "Gemini unavailable — transparent Python rule-based fallback estimate. Requires human confirmation."

    score, priority, reasons = score_sos(payload.people, triage)
    similar = find_similar_reports(
        f"{clean_message} {triage.english_translation or ''}",
        recent_records,
        include_ids=False,
    )

    return {
        "available": available,
        "engine": engine_used,
        "needs_manual_review": needs_manual_review,
        "translation": triage.english_translation,
        "summary": triage.summary or triage.english_translation or clean_message[:120],
        "category": triage.category or "other",
        "facts": _extract_facts_dict(triage),
        "score": score,
        "priority": priority,
        "reasons": reasons,
        "similar_reports": similar,
        "ai_estimate_notice": notice,
        "detail": None if available else "Gemini AI unavailable. Showing transparent Python rule-based preview.",
    }


# Coarse zone hubs used ONLY for privacy-safe aggregate summaries (~1 km+ grouping)
COARSE_ZONE_HUBS = [
    ("Howrah area", 22.590, 88.295),
    ("Salt Lake area", 22.575, 88.412),
    ("Park Circus area", 22.543, 88.367),
    ("Jadavpur area", 22.499, 88.369),
    ("Behala area", 22.500, 88.316),
    ("Central Kolkata area", 22.572, 88.364),
]


def _coarse_area_label(lat: float, lng: float) -> str:
    """Return a privacy-preserving neighborhood bucket instead of exact citizen coordinates."""
    best_name = f"Zone ({round(lat, 2)}, {round(lng, 2)})"
    best_dist = 999.0
    for name, h_lat, h_lng in COARSE_ZONE_HUBS:
        dist = haversine_km(lat, lng, h_lat, h_lng)
        if dist < best_dist:
            best_dist = dist
            best_name = name
    if best_dist > 7.0:
        return f"Outer Zone ({round(lat, 2)}, {round(lng, 2)})"
    return best_name


@app.post("/api/sos", response_model=SOSRequest, status_code=status.HTTP_201_CREATED)
def create_sos(
    payload: SOSCreate,
    response: Response,
    session: Session = Depends(get_session),
):
    clean_message = payload.message.strip()
    if not clean_message:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="SOS message cannot be empty.",
        )

    # Idempotency check: prevent duplicate submissions during offline retries
    client_req_id = payload.client_request_id.strip() if payload.client_request_id else None
    if client_req_id:
        existing = session.exec(
            select(SOSRequest).where(SOSRequest.client_request_id == client_req_id)
        ).first()
        if existing:
            response.status_code = status.HTTP_200_OK
            response.headers["X-Idempotent-Replay"] = "true"
            return existing

    # 1. Save SOS request first (human-in-the-loop: team_id stays None, ignores any spoofed triage)
    now = utc_now()
    sos = SOSRequest(
        client_request_id=client_req_id,
        message=clean_message,
        lat=payload.lat,
        lng=payload.lng,
        people=payload.people,
        category=payload.category,
        translation=None,
        facts=None,
        priority="medium",
        score=0,
        reasons=None,
        status="pending",
        team_id=None,
        created_at=now,
        updated_at=now,
    )
    session.add(sos)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        if client_req_id:
            existing = session.exec(
                select(SOSRequest).where(SOSRequest.client_request_id == client_req_id)
            ).first()
            if existing:
                response.status_code = status.HTTP_200_OK
                response.headers["X-Idempotent-Replay"] = "true"
                return existing
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate SOS submission detected. Please check your tracking ID.",
        )
    session.refresh(sos)

    # 2. Ask Gemini for structured JSON facts, then score deterministically in Python
    triage_message = "SOS received and queued for dispatcher triage review."
    try:
        triage = analyze_sos_message(sos.message)
        sos.translation = triage.english_translation
        if triage.category:
            sos.category = triage.category

        sos.facts = json.dumps(_extract_facts_dict(triage))
        score, priority, reasons = score_sos(sos.people, triage)
        sos.score = score
        sos.priority = priority
        sos.reasons = json.dumps(reasons)
        triage_message = f"SOS triaged ({priority} priority, score {score}). Awaiting human dispatcher approval."
    except Exception:
        fallback = rule_based_triage(sos.message, sos.people)
        fb_score, fb_priority, fb_reasons = score_sos(sos.people, fallback)
        sos.status = "needs manual review"
        sos.facts = json.dumps(_extract_facts_dict(fallback))
        sos.score = fb_score
        sos.priority = fb_priority if fb_score > 0 else "medium"
        sos.reasons = json.dumps(["needs manual review", *fb_reasons])
        triage_message = "AI triage unavailable — rule-based fallback saved and flagged for manual dispatcher review."

    sos.updated_at = utc_now()
    session.add(sos)
    session.add(
        RequestUpdate(
            sos_id=sos.id,
            status=sos.status,
            message=triage_message,
            created_by="system",
            is_public=True,
        )
    )
    session.commit()
    session.refresh(sos)
    return sos


@app.get("/api/sos/{sos_id}", response_model=SOSRequest)
def get_sos(sos_id: str, session: Session = Depends(get_session)):
    sos = session.get(SOSRequest, sos_id)
    if not sos:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS request not found.")
    return sos


@app.get("/api/sos/{sos_id}/updates", response_model=list[RequestUpdate])
def get_sos_updates(sos_id: str, session: Session = Depends(get_session)):
    sos = session.get(SOSRequest, sos_id)
    if not sos:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS request not found.")
    statement = (
        select(RequestUpdate)
        .where(RequestUpdate.sos_id == sos_id, RequestUpdate.is_public == True)  # noqa: E712
        .order_by(RequestUpdate.created_at.asc())
    )
    return session.exec(statement).all()


@app.post(
    "/api/sos/{sos_id}/feedback",
    response_model=CitizenFeedback,
    status_code=status.HTTP_201_CREATED,
)
def create_citizen_feedback(
    sos_id: str,
    payload: CitizenFeedbackCreate,
    session: Session = Depends(get_session),
):
    sos = session.get(SOSRequest, sos_id)
    if not sos:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS request not found.")

    feedback = CitizenFeedback(
        sos_id=sos.id,
        rating=payload.rating,
        comment=payload.comment.strip() if payload.comment and payload.comment.strip() else None,
    )
    session.add(feedback)
    session.commit()
    session.refresh(feedback)
    return feedback


@app.get("/api/sos/{sos_id}/feedback", response_model=list[CitizenFeedback])
def get_sos_feedback(sos_id: str, session: Session = Depends(get_session)):
    sos = session.get(SOSRequest, sos_id)
    if not sos:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS request not found.")
    statement = (
        select(CitizenFeedback)
        .where(CitizenFeedback.sos_id == sos_id)
        .order_by(CitizenFeedback.created_at.desc())
    )
    return session.exec(statement).all()


@app.get("/api/shelters/nearby")
def get_nearby_shelters(
    lat: float = Query(default=22.5726, ge=-90.0, le=90.0),
    lng: float = Query(default=88.3639, ge=-180.0, le=180.0),
    limit: int = Query(default=5, ge=1, le=20),
    max_distance_km: float | None = Query(default=None, ge=0.1, le=200.0),
    min_available: int = Query(default=0, ge=0, le=5000),
    accessible_only: bool = Query(default=False),
    facility: str | None = Query(default=None),
    session: Session = Depends(get_session),
):
    shelters = session.exec(select(Shelter)).all()
    facility_needle = facility.strip().lower() if facility and facility.strip() else None
    results = []
    for shelter in shelters:
        distance_km = round(haversine_km(lat, lng, shelter.lat, shelter.lng), 2)
        available_capacity = max(0, shelter.capacity - shelter.occupancy)
        facilities_list = [f.strip() for f in str(shelter.facilities or "").split(",") if f.strip()]
        accessibility_text = shelter.accessibility or "Not specified"
        is_accessible = (
            "ramp" in accessibility_text.lower()
            and "unavailable" not in accessibility_text.lower()
        ) or ("wheelchair" in accessibility_text.lower())

        if max_distance_km is not None and distance_km > max_distance_km:
            continue
        if available_capacity < min_available:
            continue
        if accessible_only and not is_accessible:
            continue
        if facility_needle and not any(facility_needle in f.lower() for f in facilities_list):
            continue

        results.append(
            {
                "id": shelter.id,
                "name": shelter.name,
                "lat": shelter.lat,
                "lng": shelter.lng,
                "location_label": shelter.location_label or "Kolkata (DEMO)",
                "capacity": shelter.capacity,
                "occupancy": shelter.occupancy,
                "available_capacity": available_capacity,
                "facilities": facilities_list,
                "accessibility": accessibility_text,
                "is_accessible": is_accessible,
                "verified": bool(shelter.verified),
                "is_demo": bool(shelter.is_demo),
                "updated_at": shelter.updated_at.isoformat() if shelter.updated_at else None,
                "distance_km": distance_km,
            }
        )
    results.sort(key=lambda item: item["distance_km"])
    return results[:limit]


@app.get("/api/alerts", response_model=list[Alert])
def list_alerts(session: Session = Depends(get_session)):
    statement = (
        select(Alert)
        .where(Alert.active == True)  # noqa: E712
        .order_by(Alert.created_at.desc())
    )
    return session.exec(statement).all()


@app.get("/api/reports", response_model=list[CommunityReport])
def list_reports(session: Session = Depends(get_session)):
    statement = select(CommunityReport).order_by(CommunityReport.created_at.desc())
    return session.exec(statement).all()


@app.post("/api/reports", response_model=CommunityReport, status_code=status.HTTP_201_CREATED)
def create_report(payload: CommunityReportCreate, session: Session = Depends(get_session)):
    note_text = payload.note.strip()
    if not note_text.upper().startswith("DEMO"):
        note_text = f"DEMO: {note_text}"

    report = CommunityReport(
        area=payload.area.strip(),
        report_type=payload.report_type.strip(),
        note=note_text,
        lat=payload.lat,
        lng=payload.lng,
        severity=payload.severity,
        verified=False,  # Citizens can never self-verify hazards
        is_demo=True,
    )
    session.add(report)
    session.commit()
    session.refresh(report)
    return report


# ---------------------------------------------------------------------------
# Protected Dispatcher Endpoints (require X-Dispatch-Pin)
# ---------------------------------------------------------------------------

@app.get(
    "/api/sos",
    response_model=list[SOSRequest],
    dependencies=[Depends(require_dispatch_pin)],
)
def list_sos(session: Session = Depends(get_session)):
    statement = select(SOSRequest).order_by(SOSRequest.created_at.desc())
    return session.exec(statement).all()


@app.patch(
    "/api/sos/{sos_id}/status",
    response_model=SOSRequest,
    dependencies=[Depends(require_dispatch_pin)],
)
def update_sos_status(
    sos_id: str,
    payload: SOSStatusUpdate,
    session: Session = Depends(get_session),
):
    sos = session.get(SOSRequest, sos_id)
    if not sos:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS request not found.")

    if payload.status not in ALLOWED_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid status. Allowed: {sorted(ALLOWED_STATUSES)}",
        )

    previous_status = sos.status
    previous_team_id = sos.team_id
    next_team_id = sos.team_id

    if "team_id" in payload.model_fields_set:
        if payload.team_id is not None:
            team = session.get(RescueTeam, payload.team_id)
            if not team:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Rescue team not found.",
                )
        next_team_id = payload.team_id

    # Human-in-the-loop rule: cannot assign/en-route/arrive/dispatch without an assigned team
    if payload.status in TEAM_REQUIRED_STATUSES and next_team_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot set status to '{payload.status}' without an assigned rescue team.",
        )

    now = utc_now()
    sos.status = payload.status
    sos.team_id = next_team_id
    sos.updated_at = now
    session.add(sos)

    # Record public timeline update
    update_msg = payload.note.strip() if payload.note else f"Dispatcher updated status to '{payload.status}'."
    if next_team_id is not None and not payload.note:
        update_msg = f"Dispatcher updated status to '{payload.status}' (Team #{next_team_id})."
    session.add(
        RequestUpdate(
            sos_id=sos.id,
            status=sos.status,
            message=update_msg,
            created_by=payload.approved_by.strip(),
            is_public=True,
            created_at=now,
        )
    )

    # Upsert RescueMission record when a team is assigned
    if next_team_id is not None and (
        payload.status in ACTIVE_MISSION_STATUSES or payload.status in CLOSED_STATUSES
    ):
        mission = session.exec(
            select(RescueMission).where(
                RescueMission.sos_id == sos.id,
                RescueMission.team_id == next_team_id,
            )
        ).first()
        if mission:
            mission.status = payload.status
            mission.approved_by = payload.approved_by.strip()
            mission.note = payload.note
            mission.updated_at = now
            session.add(mission)
        else:
            session.add(
                RescueMission(
                    sos_id=sos.id,
                    team_id=next_team_id,
                    status=payload.status,
                    approved_by=payload.approved_by.strip(),
                    note=payload.note,
                    created_at=now,
                    updated_at=now,
                )
            )
        session.flush()
        _sync_team_availability(session, next_team_id)

    if previous_team_id is not None and previous_team_id != next_team_id:
        session.flush()
        _sync_team_availability(session, previous_team_id)

    # Immutable AuditLog entry
    session.add(
        AuditLog(
            action="sos_status_update",
            entity_type="SOSRequest",
            entity_id=sos.id,
            actor=payload.approved_by.strip(),
            previous_value=json.dumps({"status": previous_status, "team_id": previous_team_id}),
            new_value=json.dumps({"status": sos.status, "team_id": sos.team_id}),
            details=payload.note,
            created_at=now,
        )
    )

    session.commit()
    session.refresh(sos)
    return sos


@app.get(
    "/api/sos/{sos_id}/recommendations",
    dependencies=[Depends(require_dispatch_pin)],
)
def get_team_recommendations(sos_id: str, session: Session = Depends(get_session)):
    sos = session.get(SOSRequest, sos_id)
    if not sos:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS request not found.")
    teams = session.exec(select(RescueTeam)).all()
    return {
        "sos_id": sos.id,
        "notice": "Recommendation only — a human dispatcher must select and explicitly approve any assignment.",
        "recommendations": _recommend_teams(sos, teams),
    }


@app.get(
    "/api/teams",
    response_model=list[RescueTeam],
    dependencies=[Depends(require_dispatch_pin)],
)
def list_teams(session: Session = Depends(get_session)):
    return session.exec(select(RescueTeam)).all()


@app.patch(
    "/api/teams/{team_id}",
    response_model=RescueTeam,
    dependencies=[Depends(require_dispatch_pin)],
)
def update_team_availability(
    team_id: int,
    payload: TeamAvailabilityUpdate,
    session: Session = Depends(get_session),
):
    team = session.get(RescueTeam, team_id)
    if not team:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rescue team not found.")

    previous_available = team.available
    team.available = payload.available
    session.add(team)
    session.add(
        AuditLog(
            action="team_availability_update",
            entity_type="RescueTeam",
            entity_id=str(team.id),
            actor=payload.approved_by.strip(),
            previous_value=json.dumps({"available": previous_available}),
            new_value=json.dumps({"available": team.available}),
            details=payload.note,
        )
    )
    session.commit()
    session.refresh(team)
    return team


@app.get(
    "/api/missions",
    response_model=list[RescueMission],
    dependencies=[Depends(require_dispatch_pin)],
)
def list_missions(session: Session = Depends(get_session)):
    statement = select(RescueMission).order_by(RescueMission.updated_at.desc())
    return session.exec(statement).all()


@app.get(
    "/api/audit-logs",
    response_model=list[AuditLog],
    dependencies=[Depends(require_dispatch_pin)],
)
def list_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    session: Session = Depends(get_session),
):
    statement = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
    return session.exec(statement).all()


@app.get(
    "/api/resources",
    response_model=list[ResourceInventory],
    dependencies=[Depends(require_dispatch_pin)],
)
def list_resources(session: Session = Depends(get_session)):
    return session.exec(select(ResourceInventory).order_by(ResourceInventory.id.asc())).all()


@app.get(
    "/api/resources/history",
    response_model=list[AuditLog],
    dependencies=[Depends(require_dispatch_pin)],
)
def list_resource_history(
    limit: int = Query(default=50, ge=1, le=200),
    session: Session = Depends(get_session),
):
    statement = (
        select(AuditLog)
        .where(AuditLog.entity_type == "ResourceInventory")
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
    )
    return session.exec(statement).all()


@app.post(
    "/api/resources/recommend-allocation",
    dependencies=[Depends(require_dispatch_pin)],
)
def recommend_resource_allocation(
    payload: ResourceRecommendRequest,
    session: Session = Depends(get_session),
):
    shelter = None
    if payload.shelter_id is not None:
        shelter = session.get(Shelter, payload.shelter_id)
        if not shelter:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="DEMO shelter not found.",
            )

    if payload.resource_id is not None:
        resource = session.get(ResourceInventory, payload.resource_id)
        if not resource:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Resource item not found.",
            )
        targets = [resource]
    else:
        targets = session.exec(select(ResourceInventory).order_by(ResourceInventory.id.asc())).all()

    recs = [
        _compute_resource_recommendation(r, payload.people_affected, payload.severity, shelter)
        for r in targets
    ]
    return {
        "notice": "Recommendation only — never auto-allocates. A human dispatcher must review and approve before stock changes.",
        "is_demo": True,
        "recommendations": recs,
    }


@app.post(
    "/api/resources/allocate",
    dependencies=[Depends(require_dispatch_pin)],
)
def allocate_resource_stock(
    payload: ResourceAllocateRequest,
    session: Session = Depends(get_session),
):
    resource = session.get(ResourceInventory, payload.resource_id)
    if not resource:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource item not found.",
        )

    if payload.quantity > resource.stock:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot allocate {payload.quantity} {resource.unit}. Only {resource.stock} {resource.unit} available.",
        )

    shelter_name = None
    if payload.shelter_id is not None:
        shelter = session.get(Shelter, payload.shelter_id)
        if not shelter:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="DEMO shelter not found.",
            )
        shelter_name = shelter.name

    previous_stock = resource.stock
    new_stock = previous_stock - payload.quantity
    now = utc_now()
    resource.stock = new_stock
    resource.updated_at = now
    session.add(resource)

    detail_parts = [f"To: {payload.destination.strip()}"]
    if shelter_name and shelter_name != payload.destination.strip():
        detail_parts.append(f"Shelter: {shelter_name}")
    if payload.people_affected:
        detail_parts.append(f"People: {payload.people_affected}")
    if payload.severity:
        detail_parts.append(f"Severity: {payload.severity}")
    if payload.note and payload.note.strip():
        detail_parts.append(f"Note: {payload.note.strip()}")

    audit = AuditLog(
        action="resource_allocation",
        entity_type="ResourceInventory",
        entity_id=str(resource.id),
        actor=payload.approved_by.strip(),
        previous_value=json.dumps({"stock": previous_stock, "item": resource.item}),
        new_value=json.dumps({"stock": new_stock, "delta": -payload.quantity, "item": resource.item}),
        details=" | ".join(detail_parts),
        created_at=now,
    )
    session.add(audit)
    session.commit()
    session.refresh(resource)
    session.refresh(audit)

    return {
        "resource": resource,
        "allocation": {
            "id": f"ALLOC-{audit.id}",
            "item": resource.item,
            "quantity": payload.quantity,
            "unit": resource.unit,
            "destination": payload.destination.strip(),
            "approved_by": payload.approved_by.strip(),
            "status": "Queued for Dispatch",
            "is_demo": True,
            "created_at": now.isoformat(),
        },
    }


@app.patch(
    "/api/resources/{resource_id}",
    response_model=ResourceInventory,
    dependencies=[Depends(require_dispatch_pin)],
)
def adjust_resource_stock(
    resource_id: int,
    payload: ResourceAdjustRequest,
    session: Session = Depends(get_session),
):
    resource = session.get(ResourceInventory, resource_id)
    if not resource:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resource item not found.",
        )

    new_stock = resource.stock + payload.delta
    if new_stock < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Insufficient stock. Available: {resource.stock} {resource.unit}.",
        )

    previous_stock = resource.stock
    resource.stock = new_stock
    resource.updated_at = utc_now()
    session.add(resource)
    session.add(
        AuditLog(
            action="resource_stock_adjust",
            entity_type="ResourceInventory",
            entity_id=str(resource.id),
            actor=payload.approved_by.strip(),
            previous_value=json.dumps({"stock": previous_stock}),
            new_value=json.dumps({"stock": new_stock, "delta": payload.delta}),
            details=payload.destination,
        )
    )
    session.commit()
    session.refresh(resource)
    return resource


@app.get(
    "/api/ai/situation-summary",
    dependencies=[Depends(require_dispatch_pin)],
)
def get_ai_situation_summary(session: Session = Depends(get_session)):
    """Privacy-safe aggregate situation summary + AI advisory suggestions (never auto-dispatches)."""
    all_sos = session.exec(select(SOSRequest)).all()
    shelters = session.exec(select(Shelter)).all()
    resources = session.exec(select(ResourceInventory)).all()

    active_sos = [s for s in all_sos if s.status not in CLOSED_STATUSES]
    high_count = sum(1 for s in active_sos if str(s.priority).lower() == "high")

    cat_counts: dict[str, int] = {}
    area_counts: dict[str, int] = {}
    for s in active_sos:
        cat = str(s.category or "other").lower()
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
        area = _coarse_area_label(s.lat, s.lng)
        area_counts[area] = area_counts.get(area, 0) + 1

    categories = [
        {"category": k, "count": v}
        for k, v in sorted(cat_counts.items(), key=lambda kv: kv[1], reverse=True)
    ]
    top_areas = [
        {"area": k, "count": v}
        for k, v in sorted(area_counts.items(), key=lambda kv: kv[1], reverse=True)[:5]
    ]

    total_cap = sum(sh.capacity for sh in shelters)
    total_occ = sum(sh.occupancy for sh in shelters)
    util_pct = round((total_occ / total_cap) * 100) if total_cap > 0 else 0
    near_full = sum(1 for sh in shelters if sh.capacity > 0 and (sh.occupancy / sh.capacity) >= 0.8)

    shortages = [
        {
            "item": r.item,
            "category": r.category,
            "stock": r.stock,
            "min_threshold": r.min_threshold,
            "unit": r.unit,
        }
        for r in resources
        if r.stock < r.min_threshold
    ]

    snapshot = {
        "total_requests": len(all_sos),
        "active_requests": len(active_sos),
        "high_priority_count": high_count,
        "categories": categories,
        "top_areas": top_areas,
        "shelter_utilization_pct": util_pct,
        "shortages": shortages,
    }
    headline, recommendations, engine_used = generate_situation_recommendations(snapshot)

    return {
        "generated_at": utc_now().isoformat(),
        "engine": engine_used,
        "is_ai_suggestion": True,
        "notice": "AI-generated suggestions only — NOT verified facts. Human dispatcher approval is required for every action.",
        "privacy_note": "Locations are grouped into coarse ~1 km neighborhood zones to avoid exposing personal coordinates.",
        "total_requests": len(all_sos),
        "active_requests": len(active_sos),
        "high_priority_count": high_count,
        "categories": categories,
        "top_areas": top_areas,
        "shelter_pressure": {
            "total_capacity": total_cap,
            "total_occupancy": total_occ,
            "available_spots": max(0, total_cap - total_occ),
            "utilization_pct": util_pct,
            "near_full_count": near_full,
        },
        "shortages": shortages,
        "headline": headline,
        "recommendations": recommendations,
    }


@app.get(
    "/api/transparency/history",
    dependencies=[Depends(require_dispatch_pin)],
)
def get_transparency_history(
    limit: int = Query(default=25, ge=1, le=100),
    session: Session = Depends(get_session),
):
    """Privacy-safe unified history for incidents, dispatcher approvals, allocations, and feedback."""
    updates = session.exec(
        select(RequestUpdate).order_by(RequestUpdate.created_at.desc()).limit(limit)
    ).all()
    dispatcher_logs = session.exec(
        select(AuditLog)
        .where(AuditLog.entity_type.in_(["SOSRequest", "RescueTeam"]))
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
    ).all()
    allocation_logs = session.exec(
        select(AuditLog)
        .where(AuditLog.entity_type == "ResourceInventory")
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
    ).all()
    feedback = session.exec(
        select(CitizenFeedback).order_by(CitizenFeedback.created_at.desc()).limit(limit)
    ).all()

    return {
        "privacy_note": "Exact citizen GPS coordinates are excluded from transparency logs.",
        "incident_history": [
            {
                "id": u.id,
                "sos_id_masked": f"{u.sos_id[:6]}…" if len(u.sos_id) > 6 else u.sos_id,
                "status": u.status,
                "message": u.message,
                "created_by": u.created_by,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in updates
        ],
        "dispatcher_history": [
            {
                "id": l.id,
                "action": l.action,
                "entity_type": l.entity_type,
                "entity_id_masked": f"{l.entity_id[:6]}…" if l.entity_type == "SOSRequest" and len(l.entity_id) > 6 else l.entity_id,
                "actor": l.actor,
                "previous_value": l.previous_value,
                "new_value": l.new_value,
                "details": l.details,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in dispatcher_logs
        ],
        "allocation_history": [
            {
                "id": l.id,
                "action": l.action,
                "entity_id": l.entity_id,
                "actor": l.actor,
                "previous_value": l.previous_value,
                "new_value": l.new_value,
                "details": l.details,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in allocation_logs
        ],
        "citizen_feedback": [
            {
                "id": f.id,
                "sos_id_masked": f"{f.sos_id[:6]}…" if len(f.sos_id) > 6 else f.sos_id,
                "rating": f.rating,
                "comment": f.comment,
                "created_at": f.created_at.isoformat() if f.created_at else None,
            }
            for f in feedback
        ],
    }
