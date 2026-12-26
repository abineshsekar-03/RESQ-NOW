from __future__ import annotations

import re
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator, model_validator

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
PHONE_ALLOWED_REGEX = re.compile(r"^\+?[0-9\s\-().]+$")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_now_iso() -> str:
    return utc_now().isoformat()


class AlertSource(str, Enum):
    ESP32 = "ESP32"
    MANUAL_TEST = "Manual Test"


class SeverityLevel(str, Enum):
    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class EmergencyStatus(str, Enum):
    ALERT_RECEIVED = "Alert Received"
    ACCEPTED = "Accepted"
    EN_ROUTE = "En Route"
    ARRIVED = "Arrived at Accident Location"
    PATIENT_PICKED_UP = "Patient Picked Up"
    REACHED_HOSPITAL = "Reached Hospital"
    FALSE_ALARM = "False Alarm"
    CANCELLED = "Cancelled"


ACTIVE_RESPONSE_FLOW: list[EmergencyStatus] = [
    EmergencyStatus.ALERT_RECEIVED,
    EmergencyStatus.ACCEPTED,
    EmergencyStatus.EN_ROUTE,
    EmergencyStatus.ARRIVED,
    EmergencyStatus.PATIENT_PICKED_UP,
    EmergencyStatus.REACHED_HOSPITAL,
]

TERMINAL_STATUSES: set[EmergencyStatus] = {
    EmergencyStatus.REACHED_HOSPITAL,
    EmergencyStatus.FALSE_ALARM,
    EmergencyStatus.CANCELLED,
}


class VerificationState(str, Enum):
    UNVERIFIED = "unverified"
    VERIFIED = "verified"
    FALSE_ALARM = "false_alarm"


class AvailabilityStatus(str, Enum):
    AVAILABLE = "Available"
    BUSY = "Busy"


class LocationSource(str, Enum):
    UNKNOWN = "unknown"
    SIMULATED = "simulated"
    BROWSER_GPS = "browser_gps"
    DEVICE_GPS = "device_gps"


class UserRole(str, Enum):
    ADMIN = "ADMIN"
    DRIVER = "DRIVER"
    USER = "USER"


class DriverVerificationStatus(str, Enum):
    APPROVED = "approved"
    PENDING = "pending"
    REJECTED = "rejected"


class UserRecord(BaseModel):
    user_id: str
    full_name: str
    email: str
    role: UserRole
    phone: Optional[str] = None
    ambulance_id: Optional[str] = None
    verification_status: DriverVerificationStatus = DriverVerificationStatus.APPROVED
    is_demo_account: bool = False
    created_at: str = Field(default_factory=utc_now_iso)


class AuthRegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)
    phone: Optional[str] = Field(default=None, max_length=24)
    role: UserRole = UserRole.USER
    vehicle_number: Optional[str] = Field(default=None, max_length=32)
    latitude: float = Field(default=11.0168, ge=-90.0, le=90.0)
    longitude: float = Field(default=76.9558, ge=-180.0, le=180.0)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if not EMAIL_REGEX.match(cleaned):
            raise ValueError("Please enter a valid email address.")
        return cleaned

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters long.")
        if not v.strip():
            raise ValueError("Password cannot be blank or whitespace only.")
        return v

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        if not PHONE_ALLOWED_REGEX.match(cleaned):
            raise ValueError("Phone number can only contain digits, spaces, +, -, and parentheses.")
        digits = re.sub(r"\D", "", cleaned)
        if len(digits) < 7 or len(digits) > 15:
            raise ValueError("Phone number must contain between 7 and 15 digits.")
        return cleaned

    @field_validator("vehicle_number")
    @classmethod
    def validate_vehicle_number(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip().upper()
        return cleaned or None

    @model_validator(mode="after")
    def validate_driver_fields(self) -> "AuthRegisterRequest":
        if self.role == UserRole.DRIVER:
            if not self.vehicle_number or len(self.vehicle_number) < 3:
                raise ValueError(
                    "Ambulance vehicle number (at least 3 characters) is required for driver registration."
                )
        return self


class AuthLoginRequest(BaseModel):
    email: str
    password: str


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = 3600
    user: UserRecord
    ambulance: Optional["AmbulanceRecord"] = None


class ForgotPasswordRequest(BaseModel):
    email: str


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(..., min_length=6, max_length=128)


class DriverVerifyRequest(BaseModel):
    status: DriverVerificationStatus
    note: Optional[str] = Field(default=None, max_length=300)


class AssignAmbulanceRequest(BaseModel):
    ambulance_id: str
    note: Optional[str] = Field(default=None, max_length=300)


class RouteResponse(BaseModel):
    data_status: Literal["live_osrm", "unavailable"]
    from_lat: float
    from_lng: float
    to_lat: float
    to_lng: float
    distance_km: Optional[float] = None
    duration_min: Optional[float] = None
    coordinates: list[list[float]] = Field(default_factory=list)  # [[lat, lng], ...]
    provider: str = "OSRM Public Routing"
    message: Optional[str] = None
    note: str = "Route ETA is an estimate based on road geometry and does not include live traffic."


class DeviceStatusItem(BaseModel):
    device_id: str
    source: AlertSource
    is_simulated: bool
    event_count: int
    last_impact_level: float
    last_severity: SeverityLevel
    last_seen: str
    last_latitude: float
    last_longitude: float
    status: Literal["online_recent", "standby", "simulated"]


class StatusHistoryEntry(BaseModel):
    status: str
    timestamp: str = Field(default_factory=utc_now_iso)
    actor: str = "system"
    note: Optional[str] = None


class HospitalInfo(BaseModel):
    osm_id: str
    name: str
    latitude: float
    longitude: float
    distance_km: float
    amenity_type: str = "hospital"
    emergency_tag: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    operator: Optional[str] = None
    directions_url: str
    osm_url: str
    source: str = "OpenStreetMap Overpass API"


class HospitalDiscoveryResponse(BaseModel):
    query_latitude: float
    query_longitude: float
    radius_m: int
    data_status: Literal["live_osm", "cached_osm", "unavailable"]
    hospitals: list[HospitalInfo] = Field(default_factory=list)
    message: Optional[str] = None
    fetched_at: str = Field(default_factory=utc_now_iso)
    note: str = (
        "Hospital names and locations come strictly from OpenStreetMap. "
        "Real-time bed availability is not provided by OpenStreetMap."
    )


class AccidentCreate(BaseModel):
    device_id: str = Field(..., min_length=2, max_length=64, examples=["RESQ_DEVICE_001"])
    latitude: float = Field(..., ge=-90.0, le=90.0, examples=[11.0168])
    longitude: float = Field(..., ge=-180.0, le=180.0, examples=[76.9558])
    impact_level: float = Field(..., ge=0.0, le=50.0, examples=[8.5])
    source: AlertSource = AlertSource.ESP32
    timestamp: Optional[str] = None
    notes: Optional[str] = Field(default=None, max_length=500)
    location_label: Optional[str] = Field(default=None, max_length=160)
    bypass_cooldown: bool = False
    is_simulated: Optional[bool] = None

    @field_validator("device_id")
    @classmethod
    def clean_device_id(cls, v: str) -> str:
        return v.strip()


class AccidentRecord(BaseModel):
    emergency_id: str
    device_id: str
    latitude: float
    longitude: float
    location_label: Optional[str] = None
    impact_level: float
    severity: SeverityLevel
    source: AlertSource
    is_simulated: bool
    timestamp: str
    created_at: str
    updated_at: str
    status: EmergencyStatus = EmergencyStatus.ALERT_RECEIVED
    verification_state: VerificationState = VerificationState.UNVERIFIED
    verification_note: Optional[str] = None
    verified_at: Optional[str] = None
    verified_by: Optional[str] = None
    assigned_ambulance_id: Optional[str] = None
    assigned_driver_name: Optional[str] = None
    assigned_vehicle_number: Optional[str] = None
    accepted_at: Optional[str] = None
    completed_at: Optional[str] = None
    notified_ambulance_ids: list[str] = Field(default_factory=list)
    rejected_by_ambulance_ids: list[str] = Field(default_factory=list)
    estimated_distance_km: Optional[float] = None
    estimated_eta_min: Optional[int] = None
    notes: Optional[str] = None
    nearby_hospitals: list[HospitalInfo] = Field(default_factory=list)
    hospital_data_status: Optional[str] = None
    status_history: list[StatusHistoryEntry] = Field(default_factory=list)
    response_time_seconds: Optional[float] = None
    total_duration_seconds: Optional[float] = None
    acknowledged: bool = False
    acknowledged_at: Optional[str] = None
    acknowledged_by: Optional[str] = None


class AccidentIngestResponse(BaseModel):
    created: bool
    duplicate_suppressed: bool = False
    message: str
    accident: AccidentRecord
    eligible_ambulances_count: int = 0
    cooldown_seconds: int = 30


class VerificationRequest(BaseModel):
    action: Literal["verify", "false_alarm"]
    actor: str = "Admin Control Center"
    note: Optional[str] = Field(default=None, max_length=400)


class StatusUpdateRequest(BaseModel):
    status: EmergencyStatus
    actor: str = "Ambulance Driver"
    note: Optional[str] = Field(default=None, max_length=400)
    ambulance_id: Optional[str] = None


class AcceptEmergencyRequest(BaseModel):
    ambulance_id: str


class RejectEmergencyRequest(BaseModel):
    ambulance_id: str
    reason: Optional[str] = Field(default=None, max_length=300)


class AmbulanceRegisterRequest(BaseModel):
    driver_name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=4, max_length=128)
    phone: str = Field(..., min_length=7, max_length=24)
    vehicle_number: str = Field(..., min_length=3, max_length=32)
    latitude: float = Field(default=11.0168, ge=-90.0, le=90.0)
    longitude: float = Field(default=76.9558, ge=-180.0, le=180.0)
    location_source: LocationSource = LocationSource.SIMULATED
    is_demo_account: bool = False


class AmbulanceLoginRequest(BaseModel):
    email: str
    password: str


class AmbulanceAvailabilityRequest(BaseModel):
    availability: AvailabilityStatus


class AmbulanceLocationUpdate(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    accuracy_meters: Optional[float] = Field(default=None, ge=0.0)
    heading: Optional[float] = None
    speed_mps: Optional[float] = None
    location_source: LocationSource = LocationSource.BROWSER_GPS
    timestamp: Optional[str] = None


class AmbulanceRecord(BaseModel):
    ambulance_id: str
    driver_name: str
    email: str
    phone: str
    vehicle_number: str
    availability: AvailabilityStatus = AvailabilityStatus.AVAILABLE
    latitude: float
    longitude: float
    location_source: LocationSource = LocationSource.SIMULATED
    location_label: Optional[str] = None
    accuracy_meters: Optional[float] = None
    heading: Optional[float] = None
    speed_mps: Optional[float] = None
    tracking_active: bool = False
    active_emergency_id: Optional[str] = None
    last_location_update: str = Field(default_factory=utc_now_iso)
    is_demo_account: bool = False
    verification_status: DriverVerificationStatus = DriverVerificationStatus.APPROVED
    completed_trips: int = 0
    # Internal password hash never exposed via API response models
    distance_to_emergency_km: Optional[float] = None


class PendingAlertItem(BaseModel):
    emergency_id: str
    device_id: str
    latitude: float
    longitude: float
    location_label: Optional[str] = None
    impact_level: float
    severity: SeverityLevel
    source: AlertSource
    is_simulated: bool
    timestamp: str
    distance_km: float
    estimated_eta_min: int
    verification_state: VerificationState


class DashboardStats(BaseModel):
    total_accidents: int
    active_emergencies: int
    critical_emergencies: int = 0
    pending_unassigned: int
    unacknowledged_alerts: int = 0
    available_ambulances: int
    busy_ambulances: int
    total_ambulances: int
    completed_responses: int
    false_alarms: int
    live_gps_tracking_count: int
    simulated_events_count: int
    real_hardware_events_count: int
    avg_acceptance_seconds: Optional[float] = None
    avg_total_response_seconds: Optional[float] = None
    storage_mode: str
    cooldown_seconds: int
    duplicate_radius_meters: int
    server_time: str = Field(default_factory=utc_now_iso)
    extra: dict[str, Any] = Field(default_factory=dict)


class AcknowledgeAlertRequest(BaseModel):
    note: Optional[str] = Field(default=None, max_length=300)
