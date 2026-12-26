from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request

from database import get_store
from models.schemas import (
    AcceptEmergencyRequest,
    AccidentCreate,
    AccidentIngestResponse,
    AccidentRecord,
    AcknowledgeAlertRequest,
    AlertSource,
    DashboardStats,
    DriverVerificationStatus,
    EmergencyStatus,
    HospitalDiscoveryResponse,
    LocationSource,
    RejectEmergencyRequest,
    SeverityLevel,
    StatusHistoryEntry,
    StatusUpdateRequest,
    TERMINAL_STATUSES,
    UserRole,
    VerificationRequest,
    VerificationState,
    utc_now_iso,
)
from services.auth import (
    get_current_user,
    require_roles,
    verify_esp32_api_key_if_configured,
)
from services.dispatch import (
    ALERT_COOLDOWN_SECONDS,
    ALERT_DUPLICATE_RADIUS_METERS,
    build_accident_record,
    find_duplicate_accident,
    find_eligible_ambulances,
    release_ambulance_from_emergency,
    ws_manager,
)
from services.location import discover_nearby_hospitals, estimate_eta_minutes, haversine_km

router = APIRouter(prefix="/api", tags=["Accidents & Emergencies"])


async def _fetch_and_attach_hospitals(emergency_id: str) -> None:
    """Background task to populate nearby real OSM hospitals on an accident."""
    store = get_store()
    acc = await store.get_accident(emergency_id)
    if not acc:
        return
    resp = await discover_nearby_hospitals(acc.latitude, acc.longitude, limit=10)
    latest = await store.get_accident(emergency_id)
    if not latest:
        return
    latest.nearby_hospitals = resp.hospitals
    latest.hospital_data_status = resp.data_status
    latest.updated_at = utc_now_iso()
    saved = await store.update_accident(latest)
    await ws_manager.broadcast(
        "hospitals_updated",
        {
            "emergency_id": emergency_id,
            "data_status": resp.data_status,
            "hospitals": [h.model_dump() for h in resp.hospitals],
            "message": resp.message,
            "accident": saved.model_dump(),
        },
    )


@router.post("/accidents", response_model=AccidentIngestResponse, status_code=201)
async def create_accident(
    payload: AccidentCreate,
    background_tasks: BackgroundTasks,
    request: Request,
) -> AccidentIngestResponse:
    """
    Ingest an accident signal from an ESP32 device or Manual Test / Emergency User trigger.
    Applies configurable cooldown-based duplicate suppression, classifies severity,
    discovers nearby hospitals via OpenStreetMap Overpass API, and broadcasts
    the emergency over WebSocket to dashboards and available ambulances.
    """
    if payload.source == AlertSource.ESP32:
        verify_esp32_api_key_if_configured(request)
    store = get_store()
    duplicate = await find_duplicate_accident(store, payload)
    if duplicate:
        return AccidentIngestResponse(
            created=False,
            duplicate_suppressed=True,
            message=(
                f"Duplicate alert suppressed within {ALERT_COOLDOWN_SECONDS}s cooldown "
                f"({ALERT_DUPLICATE_RADIUS_METERS}m radius). Active incident: {duplicate.emergency_id}."
            ),
            accident=duplicate,
            eligible_ambulances_count=len(duplicate.notified_ambulance_ids),
            cooldown_seconds=ALERT_COOLDOWN_SECONDS,
        )

    record, eligible = await build_accident_record(store, payload)

    await ws_manager.broadcast(
        "accident_created",
        {
            "accident": record.model_dump(),
            "eligible_ambulances": [
                {
                    "ambulance_id": amb.ambulance_id,
                    "driver_name": amb.driver_name,
                    "distance_km": dist_km,
                    "eta_min": eta_min,
                }
                for amb, dist_km, eta_min in eligible
            ],
        },
    )

    # Fetch nearby OpenStreetMap hospitals asynchronously so ingest stays sub-50ms
    background_tasks.add_task(_fetch_and_attach_hospitals, record.emergency_id)

    return AccidentIngestResponse(
        created=True,
        duplicate_suppressed=False,
        message=(
            f"Emergency {record.emergency_id} registered and broadcast to "
            f"{len(eligible)} available ambulance(s)."
        ),
        accident=record,
        eligible_ambulances_count=len(eligible),
        cooldown_seconds=ALERT_COOLDOWN_SECONDS,
    )


@router.get("/accidents", response_model=list[AccidentRecord])
async def list_accidents(
    active_only: bool = Query(default=False),
    source: Optional[AlertSource] = Query(default=None),
    status: Optional[EmergencyStatus] = Query(default=None),
) -> list[AccidentRecord]:
    store = get_store()
    items = await store.list_accidents()
    if active_only:
        items = [a for a in items if a.status not in TERMINAL_STATUSES]
    if source is not None:
        items = [a for a in items if a.source == source]
    if status is not None:
        items = [a for a in items if a.status == status]
    return items


@router.get("/accidents/{emergency_id}", response_model=AccidentRecord)
async def get_accident(emergency_id: str) -> AccidentRecord:
    store = get_store()
    acc = await store.get_accident(emergency_id)
    if not acc:
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")
    return acc


@router.post("/accidents/{emergency_id}/accept")
async def accept_emergency(
    emergency_id: str,
    req: AcceptEmergencyRequest,
    user: dict = Depends(require_roles(UserRole.DRIVER.value, UserRole.ADMIN.value)),
):
    """
    Atomically assign an emergency to the first eligible ambulance driver.
    Prevents multiple drivers from accepting the same emergency simultaneously.
    Requires authenticated DRIVER (matching ambulance_id) or ADMIN JWT.
    """
    if user.get("role") == UserRole.DRIVER.value and user.get("ambulance_id") != req.ambulance_id:
        raise HTTPException(
            status_code=403,
            detail="Drivers may only accept emergencies for their own assigned ambulance.",
        )
    store = get_store()
    acc_preview = await store.get_accident(emergency_id)
    amb_preview = await store.get_ambulance(req.ambulance_id)
    if amb_preview and amb_preview.verification_status != DriverVerificationStatus.APPROVED:
        raise HTTPException(
            status_code=403,
            detail="Your driver account is pending Admin verification and cannot accept emergencies yet.",
        )
    dist_km: Optional[float] = None
    eta_min: Optional[int] = None
    if acc_preview and amb_preview:
        dist_km = haversine_km(
            acc_preview.latitude,
            acc_preview.longitude,
            amb_preview.latitude,
            amb_preview.longitude,
        )
        eta_min = estimate_eta_minutes(dist_km)

    result_code, acc, amb = await store.atomic_accept_emergency(
        emergency_id=emergency_id,
        ambulance_id=req.ambulance_id,
        distance_km=dist_km,
        eta_min=eta_min,
    )

    if result_code == "not_found":
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")
    if result_code == "ambulance_not_found":
        raise HTTPException(status_code=404, detail=f"Ambulance {req.ambulance_id} not found.")
    if result_code == "terminal_status":
        raise HTTPException(
            status_code=409,
            detail=f"Emergency {emergency_id} is already closed ({acc.status.value if acc else ''}).",
        )
    if result_code == "already_assigned":
        raise HTTPException(
            status_code=409,
            detail=(
                f"Emergency {emergency_id} was already accepted by "
                f"{acc.assigned_driver_name or acc.assigned_ambulance_id}."
            ),
        )
    if result_code == "ambulance_busy":
        raise HTTPException(
            status_code=409,
            detail="Your ambulance is currently Busy or assigned to another emergency.",
        )

    await ws_manager.broadcast(
        "emergency_assigned",
        {
            "accident": acc.model_dump() if acc else None,
            "ambulance": amb.model_dump() if amb else None,
        },
    )
    return {
        "message": f"Emergency {emergency_id} accepted by {amb.driver_name if amb else req.ambulance_id}.",
        "accident": acc,
        "ambulance": amb,
    }


@router.post("/accidents/{emergency_id}/reject")
async def reject_emergency(
    emergency_id: str,
    req: RejectEmergencyRequest,
    user: dict = Depends(require_roles(UserRole.DRIVER.value, UserRole.ADMIN.value)),
):
    if user.get("role") == UserRole.DRIVER.value and user.get("ambulance_id") != req.ambulance_id:
        raise HTTPException(status_code=403, detail="Cannot reject alerts for another ambulance.")
    store = get_store()
    acc = await store.get_accident(emergency_id)
    if not acc:
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")
    if req.ambulance_id not in acc.rejected_by_ambulance_ids:
        acc.rejected_by_ambulance_ids.append(req.ambulance_id)
        acc.status_history.append(
            StatusHistoryEntry(
                status=acc.status.value,
                timestamp=utc_now_iso(),
                actor=req.ambulance_id,
                note=f"Declined incoming alert{f': {req.reason}' if req.reason else '.'}",
            )
        )
        acc.updated_at = utc_now_iso()
        acc = await store.update_accident(acc)
        await ws_manager.broadcast("accident_updated", {"accident": acc.model_dump()})
    return {"message": "Emergency alert declined.", "accident": acc}


@router.post("/accidents/{emergency_id}/verify", response_model=AccidentRecord)
async def verify_emergency(
    emergency_id: str,
    req: VerificationRequest,
    _admin: dict = Depends(require_roles(UserRole.ADMIN.value)),
) -> AccidentRecord:
    """Confirm a real emergency or mark as False Alarm and cancel dispatch. Admin only."""
    store = get_store()
    acc = await store.get_accident(emergency_id)
    if not acc:
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")

    now_iso = utc_now_iso()
    released_amb = None
    if req.action == "verify":
        acc.verification_state = VerificationState.VERIFIED
        acc.verified_at = now_iso
        acc.verified_by = req.actor
        acc.verification_note = req.note or "Verified as genuine emergency."
        acc.status_history.append(
            StatusHistoryEntry(
                status=acc.status.value,
                timestamp=now_iso,
                actor=req.actor,
                note=f"Emergency VERIFIED. {req.note or ''}".strip(),
            )
        )
    else:
        acc.verification_state = VerificationState.FALSE_ALARM
        acc.verified_at = now_iso
        acc.verified_by = req.actor
        acc.verification_note = req.note or "Cancelled as false alarm."
        acc.status = EmergencyStatus.FALSE_ALARM
        acc.completed_at = now_iso
        acc.status_history.append(
            StatusHistoryEntry(
                status=EmergencyStatus.FALSE_ALARM.value,
                timestamp=now_iso,
                actor=req.actor,
                note=f"Marked as FALSE ALARM & cancelled. {req.note or ''}".strip(),
            )
        )
        released_amb = await release_ambulance_from_emergency(store, acc.assigned_ambulance_id, False)

    acc.updated_at = now_iso
    saved = await store.update_accident(acc)
    await ws_manager.broadcast(
        "accident_updated",
        {
            "accident": saved.model_dump(),
            "ambulance": released_amb.model_dump() if released_amb else None,
        },
    )
    return saved


@router.post("/accidents/{emergency_id}/cancel", response_model=AccidentRecord)
async def cancel_false_alarm(
    emergency_id: str,
    note: Optional[str] = Query(default=None),
    actor: str = Query(default="Admin Control Center"),
    admin: dict = Depends(require_roles(UserRole.ADMIN.value)),
) -> AccidentRecord:
    return await verify_emergency(
        emergency_id,
        VerificationRequest(action="false_alarm", actor=actor, note=note),
        admin,
    )


@router.post("/accidents/{emergency_id}/status", response_model=AccidentRecord)
async def update_emergency_status(
    emergency_id: str,
    req: StatusUpdateRequest,
    user: dict = Depends(require_roles(UserRole.DRIVER.value, UserRole.ADMIN.value)),
) -> AccidentRecord:
    store = get_store()
    acc = await store.get_accident(emergency_id)
    if not acc:
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")
    if (
        user.get("role") == UserRole.DRIVER.value
        and acc.assigned_ambulance_id
        and acc.assigned_ambulance_id != user.get("ambulance_id")
    ):
        raise HTTPException(status_code=403, detail="Only the assigned driver or an admin can update status.")

    if acc.status in TERMINAL_STATUSES and req.status != acc.status:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot transition closed emergency from {acc.status.value} to {req.status.value}.",
        )

    now_iso = utc_now_iso()
    acc.status = req.status
    acc.updated_at = now_iso
    acc.status_history.append(
        StatusHistoryEntry(
            status=req.status.value,
            timestamp=now_iso,
            actor=req.actor,
            note=req.note,
        )
    )

    released_amb = None
    if req.status in TERMINAL_STATUSES:
        acc.completed_at = now_iso
        if req.status == EmergencyStatus.FALSE_ALARM:
            acc.verification_state = VerificationState.FALSE_ALARM
        try:
            created_dt = datetime.fromisoformat(acc.created_at.replace("Z", "+00:00"))
            acc.total_duration_seconds = round(
                (datetime.now(timezone.utc) - created_dt).total_seconds(), 2
            )
        except Exception:
            acc.total_duration_seconds = None
        released_amb = await release_ambulance_from_emergency(
            store,
            acc.assigned_ambulance_id,
            increment_trips=(req.status == EmergencyStatus.REACHED_HOSPITAL),
        )

    saved = await store.update_accident(acc)
    await ws_manager.broadcast(
        "status_updated",
        {
            "accident": saved.model_dump(),
            "ambulance": released_amb.model_dump() if released_amb else None,
        },
    )
    return saved


@router.get("/accidents/{emergency_id}/hospitals", response_model=HospitalDiscoveryResponse)
async def get_accident_hospitals(
    emergency_id: str,
    radius_m: int = Query(default=6000, ge=500, le=25000),
    refresh: bool = Query(default=False),
) -> HospitalDiscoveryResponse:
    store = get_store()
    acc = await store.get_accident(emergency_id)
    if not acc:
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")

    resp = await discover_nearby_hospitals(acc.latitude, acc.longitude, radius_m=radius_m, limit=12)
    acc.nearby_hospitals = resp.hospitals
    acc.hospital_data_status = resp.data_status
    acc.updated_at = utc_now_iso()
    saved = await store.update_accident(acc)
    if refresh or resp.hospitals:
        await ws_manager.broadcast(
            "hospitals_updated",
            {
                "emergency_id": emergency_id,
                "data_status": resp.data_status,
                "hospitals": [h.model_dump() for h in resp.hospitals],
                "message": resp.message,
                "accident": saved.model_dump(),
            },
        )
    return resp


@router.delete("/accidents/{emergency_id}")
async def delete_accident(
    emergency_id: str,
    _admin: dict = Depends(require_roles(UserRole.ADMIN.value)),
):
    store = get_store()
    removed = await store.delete_accident(emergency_id)
    if not removed:
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")
    await ws_manager.broadcast("accident_deleted", {"emergency_id": emergency_id})
    return {"deleted": True, "emergency_id": emergency_id}


@router.post("/accidents/{emergency_id}/acknowledge", response_model=AccidentRecord)
async def acknowledge_alert(
    emergency_id: str,
    req: Optional[AcknowledgeAlertRequest] = None,
    admin: dict = Depends(require_roles(UserRole.ADMIN.value)),
) -> AccidentRecord:
    """Persist alert acknowledgement by Admin and broadcast over WebSocket."""
    store = get_store()
    acc = await store.get_accident(emergency_id)
    if not acc:
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")

    now_iso = utc_now_iso()
    actor_label = admin.get("email") or "Admin"
    acc.acknowledged = True
    acc.acknowledged_at = now_iso
    acc.acknowledged_by = actor_label
    acc.updated_at = now_iso
    acc.status_history.append(
        StatusHistoryEntry(
            status="Alert Acknowledged",
            timestamp=now_iso,
            actor=f"Command Center ({actor_label})",
            note=(req.note if req and req.note else "Alert acknowledged by operations commander."),
        )
    )
    saved = await store.update_accident(acc)
    await ws_manager.broadcast(
        "alert_acknowledged",
        {"emergency_id": emergency_id, "accident": saved.model_dump()},
    )
    return saved


@router.get("/alerts")
async def list_alert_history():
    """Return persistent alert notification history sorted by priority then recency."""
    store = get_store()
    accidents = await store.list_accidents()
    sev_rank = {
        SeverityLevel.CRITICAL: 0,
        SeverityLevel.HIGH: 1,
        SeverityLevel.MODERATE: 2,
        SeverityLevel.LOW: 3,
    }
    alerts = []
    for a in accidents:
        alerts.append(
            {
                "emergency_id": a.emergency_id,
                "severity": a.severity.value,
                "source": a.source.value,
                "is_simulated": a.is_simulated,
                "status": a.status.value,
                "latitude": a.latitude,
                "longitude": a.longitude,
                "location_label": a.location_label,
                "impact_level": a.impact_level,
                "timestamp": a.timestamp,
                "created_at": a.created_at,
                "assigned_ambulance_id": a.assigned_ambulance_id,
                "assigned_driver_name": a.assigned_driver_name,
                "acknowledged": a.acknowledged,
                "acknowledged_at": a.acknowledged_at,
                "acknowledged_by": a.acknowledged_by,
                "priority_rank": sev_rank.get(a.severity, 9),
                "is_active": a.status not in TERMINAL_STATUSES,
            }
        )
    alerts.sort(key=lambda x: (x["acknowledged"], not x["is_active"], x["priority_rank"], x["created_at"]))
    # Reverse created_at tie-break cleanly
    alerts.sort(key=lambda x: x["created_at"], reverse=True)
    alerts.sort(key=lambda x: (x["acknowledged"], not x["is_active"], x["priority_rank"]))
    return alerts


@router.get("/stats", response_model=DashboardStats)
async def get_dashboard_stats() -> DashboardStats:
    store = get_store()
    accidents = await store.list_accidents()
    ambulances = await store.list_ambulances()

    active = [a for a in accidents if a.status not in TERMINAL_STATUSES]
    critical = [a for a in active if a.severity == SeverityLevel.CRITICAL]
    unack = [a for a in active if not a.acknowledged]
    pending_unassigned = [a for a in active if a.assigned_ambulance_id is None]
    completed = [a for a in accidents if a.status == EmergencyStatus.REACHED_HOSPITAL]
    false_alarms = [a for a in accidents if a.status == EmergencyStatus.FALSE_ALARM]
    available_ambs = [a for a in ambulances if a.availability.value == "Available"]
    busy_ambs = [a for a in ambulances if a.availability.value == "Busy"]
    tracking_live = [
        a for a in ambulances if a.tracking_active and a.location_source == LocationSource.BROWSER_GPS
    ]
    simulated = [a for a in accidents if a.is_simulated]
    real_hw = [a for a in accidents if not a.is_simulated]
    response_times = [a.response_time_seconds for a in accidents if a.response_time_seconds is not None]
    total_durations = [a.total_duration_seconds for a in accidents if a.total_duration_seconds is not None]
    avg_resp = round(sum(response_times) / len(response_times), 1) if response_times else None
    avg_total = round(sum(total_durations) / len(total_durations), 1) if total_durations else None

    return DashboardStats(
        total_accidents=len(accidents),
        active_emergencies=len(active),
        critical_emergencies=len(critical),
        pending_unassigned=len(pending_unassigned),
        unacknowledged_alerts=len(unack),
        available_ambulances=len(available_ambs),
        busy_ambulances=len(busy_ambs),
        total_ambulances=len(ambulances),
        completed_responses=len(completed),
        false_alarms=len(false_alarms),
        live_gps_tracking_count=len(tracking_live),
        simulated_events_count=len(simulated),
        real_hardware_events_count=len(real_hw),
        avg_acceptance_seconds=avg_resp,
        avg_total_response_seconds=avg_total,
        storage_mode=store.mode_name,
        cooldown_seconds=ALERT_COOLDOWN_SECONDS,
        duplicate_radius_meters=ALERT_DUPLICATE_RADIUS_METERS,
        extra={"ws_clients": ws_manager.client_count},
    )
