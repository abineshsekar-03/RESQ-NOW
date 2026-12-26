from __future__ import annotations

import logging
import os
import secrets
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import WebSocket

from database import BaseDataStore
from models.schemas import (
    AccidentCreate,
    AccidentRecord,
    AlertSource,
    AmbulanceRecord,
    AvailabilityStatus,
    EmergencyStatus,
    PendingAlertItem,
    SeverityLevel,
    StatusHistoryEntry,
    TERMINAL_STATUSES,
    VerificationState,
    utc_now_iso,
)
from services.location import estimate_eta_minutes, haversine_km, haversine_meters

logger = logging.getLogger("resqnow.dispatch")

ALERT_COOLDOWN_SECONDS = int(os.getenv("ALERT_COOLDOWN_SECONDS", "30"))
ALERT_DUPLICATE_RADIUS_METERS = int(os.getenv("ALERT_DUPLICATE_RADIUS_METERS", "150"))


class ConnectionManager:
    """Manages active WebSocket clients and broadcasts JSON events."""

    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections.discard(websocket)

    @property
    def client_count(self) -> int:
        return len(self._connections)

    async def broadcast(self, event_type: str, payload: dict[str, Any]) -> None:
        message = {
            "event": event_type,
            "data": payload,
            "timestamp": utc_now_iso(),
        }
        stale: list[WebSocket] = []
        for conn in list(self._connections):
            try:
                await conn.send_json(message)
            except Exception:
                stale.append(conn)
        for conn in stale:
            self._connections.discard(conn)


ws_manager = ConnectionManager()


def classify_severity(impact_level: float) -> SeverityLevel:
    """Classify MPU6050 impact magnitude (in g) into severity levels."""
    if impact_level >= 9.0:
        return SeverityLevel.CRITICAL
    if impact_level >= 6.5:
        return SeverityLevel.HIGH
    if impact_level >= 4.0:
        return SeverityLevel.MODERATE
    return SeverityLevel.LOW


def generate_emergency_id() -> str:
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    rand_part = secrets.token_hex(3).upper()
    return f"RESQ-{date_part}-{rand_part}"


def _parse_iso(ts: Optional[str]) -> Optional[datetime]:
    if not ts:
        return None
    try:
        parsed = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed
    except Exception:
        return None


async def find_duplicate_accident(
    store: BaseDataStore,
    payload: AccidentCreate,
) -> Optional[AccidentRecord]:
    """
    Detect duplicate alerts from the same device within the cooldown window
    and proximity radius, ignoring terminal (completed/false-alarm/cancelled) cases.
    """
    if payload.bypass_cooldown:
        return None

    now = datetime.now(timezone.utc)
    accidents = await store.list_accidents()
    for acc in accidents:
        if acc.status in TERMINAL_STATUSES:
            continue
        if acc.device_id != payload.device_id:
            continue

        created_dt = _parse_iso(acc.created_at)
        if not created_dt:
            continue
        age_seconds = (now - created_dt).total_seconds()
        if age_seconds > ALERT_COOLDOWN_SECONDS:
            continue

        distance_m = haversine_meters(acc.latitude, acc.longitude, payload.latitude, payload.longitude)
        if distance_m <= ALERT_DUPLICATE_RADIUS_METERS:
            return acc
    return None


async def find_eligible_ambulances(
    store: BaseDataStore,
    latitude: float,
    longitude: float,
    excluded_ids: Optional[set[str]] = None,
) -> list[tuple[AmbulanceRecord, float, int]]:
    """Return available ambulances sorted nearest-first with (ambulance, distance_km, eta_min)."""
    excluded = excluded_ids or set()
    ambulances = await store.list_ambulances()
    eligible: list[tuple[AmbulanceRecord, float, int]] = []
    for amb in ambulances:
        if amb.ambulance_id in excluded:
            continue
        if amb.availability != AvailabilityStatus.AVAILABLE:
            continue
        if amb.active_emergency_id is not None:
            continue
        dist_km = haversine_km(latitude, longitude, amb.latitude, amb.longitude)
        eta_min = estimate_eta_minutes(dist_km)
        eligible.append((amb, dist_km, eta_min))

    eligible.sort(key=lambda item: item[1])
    return eligible


async def build_accident_record(
    store: BaseDataStore,
    payload: AccidentCreate,
) -> tuple[AccidentRecord, list[tuple[AmbulanceRecord, float, int]]]:
    now_iso = utc_now_iso()
    event_ts = payload.timestamp or now_iso
    is_sim = (
        payload.is_simulated
        if payload.is_simulated is not None
        else (payload.source == AlertSource.MANUAL_TEST)
    )
    severity = classify_severity(payload.impact_level)
    eligible = await find_eligible_ambulances(store, payload.latitude, payload.longitude)

    record = AccidentRecord(
        emergency_id=generate_emergency_id(),
        device_id=payload.device_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location_label=payload.location_label,
        impact_level=round(payload.impact_level, 2),
        severity=severity,
        source=payload.source,
        is_simulated=is_sim,
        timestamp=event_ts,
        created_at=now_iso,
        updated_at=now_iso,
        status=EmergencyStatus.ALERT_RECEIVED,
        verification_state=VerificationState.UNVERIFIED,
        notified_ambulance_ids=[amb.ambulance_id for amb, _, _ in eligible],
        notes=payload.notes,
        status_history=[
            StatusHistoryEntry(
                status=EmergencyStatus.ALERT_RECEIVED.value,
                timestamp=now_iso,
                actor=f"{payload.source.value} ({payload.device_id})",
                note=(
                    f"Impact {payload.impact_level:.1f}g classified as {severity.value}. "
                    + (
                        "SIMULATED manual test event. "
                        if is_sim
                        else "Hardware sensor alert received. "
                    )
                    + f"Broadcasted to {len(eligible)} available ambulance(s)."
                ),
            )
        ],
    )
    saved = await store.create_accident(record)
    return saved, eligible


async def build_pending_alerts_for_ambulance(
    store: BaseDataStore,
    ambulance: AmbulanceRecord,
) -> list[PendingAlertItem]:
    if ambulance.availability != AvailabilityStatus.AVAILABLE or ambulance.active_emergency_id:
        return []
    accidents = await store.list_accidents()
    pending: list[PendingAlertItem] = []
    for acc in accidents:
        if acc.status in TERMINAL_STATUSES:
            continue
        if acc.assigned_ambulance_id is not None:
            continue
        if ambulance.ambulance_id in acc.rejected_by_ambulance_ids:
            continue
        dist_km = haversine_km(acc.latitude, acc.longitude, ambulance.latitude, ambulance.longitude)
        pending.append(
            PendingAlertItem(
                emergency_id=acc.emergency_id,
                device_id=acc.device_id,
                latitude=acc.latitude,
                longitude=acc.longitude,
                location_label=acc.location_label,
                impact_level=acc.impact_level,
                severity=acc.severity,
                source=acc.source,
                is_simulated=acc.is_simulated,
                timestamp=acc.timestamp,
                distance_km=dist_km,
                estimated_eta_min=estimate_eta_minutes(dist_km),
                verification_state=acc.verification_state,
            )
        )
    pending.sort(key=lambda item: item.distance_km)
    return pending


async def release_ambulance_from_emergency(
    store: BaseDataStore,
    ambulance_id: Optional[str],
    increment_trips: bool = False,
) -> Optional[AmbulanceRecord]:
    if not ambulance_id:
        return None
    amb = await store.get_ambulance(ambulance_id)
    if not amb:
        return None
    amb.active_emergency_id = None
    amb.availability = AvailabilityStatus.AVAILABLE
    amb.tracking_active = False
    amb.distance_to_emergency_km = None
    if increment_trips:
        amb.completed_trips += 1
    amb.last_location_update = utc_now_iso()
    updated = await store.update_ambulance(amb)
    return updated
