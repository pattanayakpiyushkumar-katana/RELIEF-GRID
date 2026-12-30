from datetime import datetime, timezone
import secrets
from typing import Literal, Optional
from pydantic import BaseModel, Field as PydanticField
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def generate_sos_id() -> str:
    # 128-bit URL-safe random ID so citizens cannot guess other tracking links
    return secrets.token_urlsafe(16)


ALLOWED_CATEGORIES = Literal["rescue", "medical", "food_water", "shelter", "other", "general"]
ALLOWED_SEVERITIES = Literal["high", "medium", "low"]


# ---------------------------------------------------------------------------
# Database Tables (9 SQLModel tables)
# ---------------------------------------------------------------------------

class RescueTeam(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    lat: float
    lng: float
    skills: str
    equipment: Optional[str] = Field(default=None)
    capacity: int = Field(ge=1)
    available: bool = Field(default=True, index=True)


class Shelter(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    lat: float
    lng: float
    location_label: Optional[str] = Field(default=None)
    capacity: int = Field(ge=1)
    occupancy: int = Field(default=0, ge=0)
    facilities: Optional[str] = Field(default=None)
    accessibility: Optional[str] = Field(default=None)
    verified: bool = Field(default=False)
    is_demo: bool = Field(default=True)
    updated_at: Optional[datetime] = Field(default_factory=utc_now)


class SOSRequest(SQLModel, table=True):
    id: str = Field(default_factory=generate_sos_id, primary_key=True)
    client_request_id: Optional[str] = Field(default=None, index=True, unique=True)
    message: str
    lat: float
    lng: float
    people: int = Field(default=1, ge=1)
    category: str = Field(default="general", index=True)
    translation: Optional[str] = Field(default=None)
    facts: Optional[str] = Field(default=None)
    priority: str = Field(default="medium", index=True)
    score: int = Field(default=0, index=True)
    reasons: Optional[str] = Field(default=None)
    status: str = Field(default="pending", index=True)
    team_id: Optional[int] = Field(default=None, foreign_key="rescueteam.id", index=True)
    created_at: datetime = Field(default_factory=utc_now, index=True)
    updated_at: Optional[datetime] = Field(default_factory=utc_now)


class RequestUpdate(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    sos_id: str = Field(foreign_key="sosrequest.id", index=True)
    status: str = Field(index=True)
    message: str
    created_by: str = Field(default="system")
    is_public: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utc_now, index=True)


class RescueMission(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    sos_id: str = Field(foreign_key="sosrequest.id", index=True)
    team_id: int = Field(foreign_key="rescueteam.id", index=True)
    status: str = Field(default="approved", index=True)
    approved_by: str = Field(default="dispatcher")
    note: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=utc_now, index=True)
    updated_at: datetime = Field(default_factory=utc_now)


class CommunityReport(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    area: str = Field(index=True)
    report_type: str = Field(index=True)
    note: str
    lat: Optional[float] = Field(default=None)
    lng: Optional[float] = Field(default=None)
    severity: str = Field(default="medium", index=True)
    verified: bool = Field(default=False, index=True)
    is_demo: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utc_now, index=True)


class Alert(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    severity: str = Field(default="medium", index=True)
    zone: str = Field(index=True)
    title: str
    source: str = Field(default="DEMO Advisory Feed")
    issued_label: str = Field(default="Just now")
    active: bool = Field(default=True, index=True)
    is_demo: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utc_now, index=True)


class ResourceInventory(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    item: str = Field(index=True)
    category: str = Field(index=True)
    warehouse: str = Field(index=True)
    stock: int = Field(default=0, ge=0)
    min_threshold: int = Field(default=0, ge=0)
    unit: str
    is_demo: bool = Field(default=True)
    updated_at: datetime = Field(default_factory=utc_now)


class AuditLog(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    action: str = Field(index=True)
    entity_type: str = Field(index=True)
    entity_id: str = Field(index=True)
    actor: str = Field(default="dispatcher")
    previous_value: Optional[str] = Field(default=None)
    new_value: Optional[str] = Field(default=None)
    details: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=utc_now, index=True)


class CitizenFeedback(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    sos_id: str = Field(foreign_key="sosrequest.id", index=True)
    rating: int = Field(ge=1, le=5)
    comment: Optional[str] = Field(default=None)
    created_at: datetime = Field(default_factory=utc_now, index=True)


# ---------------------------------------------------------------------------
# Request Schemas (Strict validation — prevents mass assignment!)
# ---------------------------------------------------------------------------

class SOSCreate(BaseModel):
    message: str = PydanticField(min_length=1, max_length=2000)
    lat: float = PydanticField(ge=-90.0, le=90.0)
    lng: float = PydanticField(ge=-180.0, le=180.0)
    people: int = PydanticField(default=1, ge=1, le=500)
    category: ALLOWED_CATEGORIES = "general"
    client_request_id: Optional[str] = PydanticField(default=None, min_length=6, max_length=80)


class CitizenFeedbackCreate(BaseModel):
    rating: int = PydanticField(ge=1, le=5)
    comment: Optional[str] = PydanticField(default=None, max_length=500)


class SOSStatusUpdate(BaseModel):
    status: str = PydanticField(min_length=1, max_length=40)
    team_id: Optional[int] = PydanticField(default=None, ge=1)
    approved_by: str = PydanticField(default="dispatcher", min_length=1, max_length=80)
    note: Optional[str] = PydanticField(default=None, max_length=500)


class TeamAvailabilityUpdate(BaseModel):
    available: bool
    approved_by: str = PydanticField(default="dispatcher", min_length=1, max_length=80)
    note: Optional[str] = PydanticField(default=None, max_length=300)


class CommunityReportCreate(BaseModel):
    area: str = PydanticField(min_length=2, max_length=120)
    report_type: str = PydanticField(min_length=2, max_length=60)
    note: str = PydanticField(min_length=4, max_length=600)
    lat: Optional[float] = PydanticField(default=None, ge=-90.0, le=90.0)
    lng: Optional[float] = PydanticField(default=None, ge=-180.0, le=180.0)
    severity: ALLOWED_SEVERITIES = "medium"


class ResourceAdjustRequest(BaseModel):
    delta: int = PydanticField(ge=-10000, le=10000)
    destination: Optional[str] = PydanticField(default=None, max_length=160)
    approved_by: str = PydanticField(default="dispatcher", min_length=1, max_length=80)


class ResourceRecommendRequest(BaseModel):
    resource_id: Optional[int] = PydanticField(default=None, ge=1)
    people_affected: int = PydanticField(ge=1, le=5000)
    severity: ALLOWED_SEVERITIES = "medium"
    shelter_id: Optional[int] = PydanticField(default=None, ge=1)
    destination: Optional[str] = PydanticField(default=None, max_length=160)


class ResourceAllocateRequest(BaseModel):
    resource_id: int = PydanticField(ge=1)
    quantity: int = PydanticField(ge=1, le=10000)
    destination: str = PydanticField(min_length=2, max_length=160)
    shelter_id: Optional[int] = PydanticField(default=None, ge=1)
    people_affected: Optional[int] = PydanticField(default=None, ge=1, le=5000)
    severity: Optional[ALLOWED_SEVERITIES] = None
    approved_by: str = PydanticField(default="dispatcher", min_length=1, max_length=80)
    note: Optional[str] = PydanticField(default=None, max_length=500)


class AIPreviewRequest(BaseModel):
    message: str = PydanticField(min_length=1, max_length=2000)
    people: int = PydanticField(default=1, ge=1, le=500)
