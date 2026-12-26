from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from database import get_store
from models.schemas import (
    AssignAmbulanceRequest,
    AvailabilityStatus,
    DeviceStatusItem,
    DriverVerificationStatus,
    DriverVerifyRequest,
    EmergencyStatus,
    RouteResponse,
    StatusHistoryEntry,
    TERMINAL_STATUSES,
    UserRole,
    utc_now_iso,
)
from services.auth import require_roles
from services.dispatch import ws_manager
from services.location import compute_osrm_route, estimate_eta_minutes, haversine_km

router = APIRouter(tags=["Admin, Analytics, Devices & Routing"])


@router.get("/api/routing", response_model=RouteResponse)
async def get_road_route(
    from_lat: float = Query(..., ge=-90.0, le=90.0),
    from_lng: float = Query(..., ge=-180.0, le=180.0),
    to_lat: float = Query(..., ge=-90.0, le=90.0),
    to_lng: float = Query(..., ge=-180.0, le=180.0),
) -> RouteResponse:
    """Compute real road-following driving route via OSRM with graceful fallback."""
    return await compute_osrm_route(from_lat, from_lng, to_lat, to_lng)


@router.get("/api/admin/users")
async def list_all_users(_admin: dict = Depends(require_roles(UserRole.ADMIN.value))):
    store = get_store()
    return await store.list_users()


@router.get("/api/admin/drivers/pending")
async def list_pending_drivers(_admin: dict = Depends(require_roles(UserRole.ADMIN.value))):
    store = get_store()
    ambs = await store.list_ambulances()
    return [a for a in ambs if a.verification_status == DriverVerificationStatus.PENDING]


@router.post("/api/admin/drivers/{ambulance_id}/verify")
async def verify_driver_account(
    ambulance_id: str,
    req: DriverVerifyRequest,
    admin: dict = Depends(require_roles(UserRole.ADMIN.value)),
):
    store = get_store()
    amb = await store.get_ambulance(ambulance_id)
    if not amb:
        raise HTTPException(status_code=404, detail=f"Ambulance {ambulance_id} not found.")

    amb.verification_status = req.status
    if req.status == DriverVerificationStatus.APPROVED:
        if not amb.active_emergency_id:
            amb.availability = AvailabilityStatus.AVAILABLE
        amb.location_label = "Verified Driver Unit"
    else:
        amb.availability = AvailabilityStatus.BUSY
        amb.location_label = f"Verification: {req.status.value}"

    saved_amb = await store.update_ambulance(amb)

    # Mirror status on paired user record
    user, _ = await store.get_user_by_email(amb.email)
    if user:
        user.verification_status = req.status
        await store.update_user(user)

    await ws_manager.broadcast(
        "ambulance_updated",
        {"ambulance": saved_amb.model_dump(), "verified_by": admin.get("email")},
    )
    return {
        "message": f"Driver {amb.driver_name} marked {req.status.value}.",
        "ambulance": saved_amb,
    }


@router.post("/api/accidents/{emergency_id}/assign")
async def admin_assign_ambulance(
    emergency_id: str,
    req: AssignAmbulanceRequest,
    admin: dict = Depends(require_roles(UserRole.ADMIN.value)),
):
    """Admin manual dispatch assignment using the same atomic race-protection lock."""
    store = get_store()
    acc_preview = await store.get_accident(emergency_id)
    amb_preview = await store.get_ambulance(req.ambulance_id)
    if not acc_preview:
        raise HTTPException(status_code=404, detail=f"Emergency {emergency_id} not found.")
    if not amb_preview:
        raise HTTPException(status_code=404, detail=f"Ambulance {req.ambulance_id} not found.")
    if amb_preview.verification_status != DriverVerificationStatus.APPROVED:
        raise HTTPException(
            status_code=409,
            detail="Cannot dispatch an unverified or rejected driver unit.",
        )

    dist_km = haversine_km(
        acc_preview.latitude, acc_preview.longitude, amb_preview.latitude, amb_preview.longitude
    )
    eta_min = estimate_eta_minutes(dist_km)
    code, acc, amb = await store.atomic_accept_emergency(
        emergency_id=emergency_id,
        ambulance_id=req.ambulance_id,
        distance_km=dist_km,
        eta_min=eta_min,
    )
    if code == "already_assigned":
        raise HTTPException(status_code=409, detail="Emergency already assigned to another unit.")
    if code == "ambulance_busy":
        raise HTTPException(status_code=409, detail="Selected ambulance is currently Busy.")
    if code == "terminal_status":
        raise HTTPException(status_code=409, detail="Emergency is already closed.")

    if acc and req.note:
        acc.status_history.append(
            StatusHistoryEntry(
                status=acc.status.value,
                timestamp=utc_now_iso(),
                actor=f"Admin ({admin.get('email')})",
                note=req.note,
            )
        )
        acc = await store.update_accident(acc)

    await ws_manager.broadcast(
        "emergency_assigned",
        {
            "accident": acc.model_dump() if acc else None,
            "ambulance": amb.model_dump() if amb else None,
        },
    )
    return {
        "message": f"Assigned {amb.ambulance_id} to {emergency_id}.",
        "accident": acc,
        "ambulance": amb,
    }


@router.get("/api/analytics")
async def get_analytics():
    """
    Real aggregated analytics computed directly from stored incidents & fleet records.
    Never fabricates fake trends or external metrics.
    """
    store = get_store()
    accidents = await store.list_accidents()
    ambulances = await store.list_ambulances()

    by_day_map: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "esp32": 0, "simulated": 0})
    severity_counts = Counter({"LOW": 0, "MODERATE": 0, "HIGH": 0, "CRITICAL": 0})
    status_counts: Counter[str] = Counter()
    hospital_counts: Counter[str] = Counter()
    dispatch_times: list[dict] = []
    completion_times: list[dict] = []

    for acc in accidents:
        day_key = (acc.created_at or "")[:10] or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        by_day_map[day_key]["total"] += 1
        if acc.is_simulated:
            by_day_map[day_key]["simulated"] += 1
        else:
            by_day_map[day_key]["esp32"] += 1

        severity_counts[acc.severity.value] += 1
        status_counts[acc.status.value] += 1

        if acc.response_time_seconds is not None:
            dispatch_times.append(
                {
                    "emergency_id": acc.emergency_id,
                    "seconds": round(acc.response_time_seconds, 1),
                    "severity": acc.severity.value,
                }
            )
        if acc.total_duration_seconds is not None:
            completion_times.append(
                {
                    "emergency_id": acc.emergency_id,
                    "minutes": round(acc.total_duration_seconds / 60.0, 2),
                    "status": acc.status.value,
                }
            )
        for h in acc.nearby_hospitals[:3]:
            hospital_counts[h.name] += 1

    emergencies_by_day = [
        {"date": d, **vals} for d, vals in sorted(by_day_map.items())
    ]

    avail_count = sum(1 for a in ambulances if a.availability == AvailabilityStatus.AVAILABLE)
    busy_count = sum(1 for a in ambulances if a.availability == AvailabilityStatus.BUSY)
    pending_drivers = sum(
        1 for a in ambulances if a.verification_status == DriverVerificationStatus.PENDING
    )

    resp_vals = [x["seconds"] for x in dispatch_times]
    comp_vals = [x["minutes"] for x in completion_times]

    return {
        "total_emergencies": len(accidents),
        "active_emergencies": sum(1 for a in accidents if a.status not in TERMINAL_STATUSES),
        "completed_responses": sum(
            1 for a in accidents if a.status == EmergencyStatus.REACHED_HOSPITAL
        ),
        "false_alarms": sum(1 for a in accidents if a.status == EmergencyStatus.FALSE_ALARM),
        "avg_dispatch_seconds": round(sum(resp_vals) / len(resp_vals), 1) if resp_vals else None,
        "avg_completion_minutes": round(sum(comp_vals) / len(comp_vals), 2) if comp_vals else None,
        "emergencies_by_day": emergencies_by_day,
        "severity_distribution": [
            {"name": k, "value": v} for k, v in severity_counts.items()
        ],
        "status_distribution": [
            {"name": k, "value": v} for k, v in status_counts.most_common()
        ],
        "fleet_availability": [
            {"name": "Available", "value": avail_count},
            {"name": "Busy", "value": busy_count},
            {"name": "Pending Verify", "value": pending_drivers},
        ],
        "dispatch_times": dispatch_times[-12:],
        "completion_times": completion_times[-12:],
        "hospital_distribution": [
            {"name": name[:28] + ("…" if len(name) > 28 else ""), "full_name": name, "count": cnt}
            for name, cnt in hospital_counts.most_common(8)
        ],
        "storage_mode": store.mode_name,
        "is_demo_data": store.mode_name == "memory_demo",
        "data_note": (
            "All charts are computed live from current API records. No synthetic historical rows are fabricated."
        ),
    }


@router.get("/api/devices", response_model=list[DeviceStatusItem])
async def list_device_status() -> list[DeviceStatusItem]:
    """Derive IoT device connectivity status strictly from received accident telemetry."""
    store = get_store()
    accidents = await store.list_accidents()
    now = datetime.now(timezone.utc)
    grouped: dict[str, list] = defaultdict(list)
    for acc in accidents:
        grouped[acc.device_id].append(acc)

    items: list[DeviceStatusItem] = []
    for dev_id, events in grouped.items():
        events.sort(key=lambda a: a.created_at, reverse=True)
        latest = events[0]
        try:
            dt = datetime.fromisoformat(latest.created_at.replace("Z", "+00:00"))
            age_sec = (now - dt).total_seconds()
        except Exception:
            age_sec = 999999

        status_str = (
            "simulated"
            if latest.is_simulated
            else ("online_recent" if age_sec < 600 else "standby")
        )
        items.append(
            DeviceStatusItem(
                device_id=dev_id,
                source=latest.source,
                is_simulated=latest.is_simulated,
                event_count=len(events),
                last_impact_level=latest.impact_level,
                last_severity=latest.severity,
                last_seen=latest.created_at,
                last_latitude=latest.latitude,
                last_longitude=latest.longitude,
                status=status_str,
            )
        )
    items.sort(key=lambda d: d.last_seen, reverse=True)
    return items
