from __future__ import annotations

import secrets
from fastapi import APIRouter, Depends, HTTPException

from database import get_store, hash_password, verify_password
from models.schemas import (
    AmbulanceAvailabilityRequest,
    AmbulanceLocationUpdate,
    AmbulanceLoginRequest,
    AmbulanceRecord,
    AmbulanceRegisterRequest,
    AvailabilityStatus,
    DriverVerificationStatus,
    PendingAlertItem,
    UserRecord,
    UserRole,
    utc_now_iso,
)
from services.auth import ACCESS_TOKEN_MINUTES, create_token, require_roles
from services.dispatch import build_pending_alerts_for_ambulance, ws_manager
from services.location import estimate_eta_minutes, haversine_km

router = APIRouter(prefix="/api/ambulances", tags=["Ambulances & Drivers"])


@router.get("", response_model=list[AmbulanceRecord])
async def list_ambulances() -> list[AmbulanceRecord]:
    store = get_store()
    return await store.list_ambulances()


@router.get("/{ambulance_id}", response_model=AmbulanceRecord)
async def get_ambulance(ambulance_id: str) -> AmbulanceRecord:
    store = get_store()
    amb = await store.get_ambulance(ambulance_id)
    if not amb:
        raise HTTPException(status_code=404, detail=f"Ambulance {ambulance_id} not found.")
    return amb


@router.post("/register", response_model=AmbulanceRecord, status_code=201)
async def register_driver(req: AmbulanceRegisterRequest) -> AmbulanceRecord:
    store = get_store()
    email_norm = req.email.strip().lower()
    existing, _ = await store.get_ambulance_by_email(email_norm)
    existing_user, _ = await store.get_user_by_email(email_norm)
    if existing or existing_user:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    new_id = f"AMB-{secrets.randbelow(899) + 200}-{secrets.token_hex(1).upper()}"
    pw_hash = hash_password(req.password)
    ver_status = (
        DriverVerificationStatus.APPROVED
        if req.is_demo_account
        else DriverVerificationStatus.PENDING
    )
    amb = AmbulanceRecord(
        ambulance_id=new_id,
        driver_name=req.driver_name.strip(),
        email=email_norm,
        phone=req.phone.strip(),
        vehicle_number=req.vehicle_number.strip().upper(),
        availability=(
            AvailabilityStatus.AVAILABLE
            if ver_status == DriverVerificationStatus.APPROVED
            else AvailabilityStatus.BUSY
        ),
        latitude=req.latitude,
        longitude=req.longitude,
        location_source=req.location_source,
        location_label=(
            "Registered Driver Position"
            if ver_status == DriverVerificationStatus.APPROVED
            else "Registered Unit (Pending Admin Approval)"
        ),
        tracking_active=False,
        active_emergency_id=None,
        last_location_update=utc_now_iso(),
        is_demo_account=req.is_demo_account,
        verification_status=ver_status,
        completed_trips=0,
    )
    saved = await store.create_ambulance(amb, pw_hash)
    await store.create_user(
        UserRecord(
            user_id=f"USR-{new_id}",
            full_name=saved.driver_name,
            email=saved.email,
            role=UserRole.DRIVER,
            phone=saved.phone,
            ambulance_id=saved.ambulance_id,
            verification_status=ver_status,
            is_demo_account=req.is_demo_account,
        ),
        pw_hash,
    )
    await ws_manager.broadcast("ambulance_updated", {"ambulance": saved.model_dump()})
    return saved


@router.post("/login")
async def login_driver(req: AmbulanceLoginRequest):
    store = get_store()
    amb, pw_hash = await store.get_ambulance_by_email(req.email)
    if not amb or not pw_hash or not verify_password(req.password, pw_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    user, _ = await store.get_user_by_email(amb.email)
    uid = user.user_id if user else f"USR-{amb.ambulance_id}"
    access_token, _ = create_token(
        subject=uid,
        role=UserRole.DRIVER.value,
        email=amb.email,
        token_type="access",
        ambulance_id=amb.ambulance_id,
    )
    refresh_token, _ = create_token(
        subject=uid,
        role=UserRole.DRIVER.value,
        email=amb.email,
        token_type="refresh",
        ambulance_id=amb.ambulance_id,
    )
    return {
        "message": f"Signed in as {amb.driver_name}.",
        "ambulance": amb,
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": ACCESS_TOKEN_MINUTES * 60,
        "user": user,
        "auth_mode": "jwt",
    }


@router.post("/{ambulance_id}/availability", response_model=AmbulanceRecord)
async def update_availability(
    ambulance_id: str,
    req: AmbulanceAvailabilityRequest,
    user: dict = Depends(require_roles(UserRole.DRIVER.value, UserRole.ADMIN.value)),
) -> AmbulanceRecord:
    if user.get("role") == UserRole.DRIVER.value and user.get("ambulance_id") != ambulance_id:
        raise HTTPException(status_code=403, detail="Cannot modify another ambulance's availability.")
    store = get_store()
    amb = await store.get_ambulance(ambulance_id)
    if not amb:
        raise HTTPException(status_code=404, detail=f"Ambulance {ambulance_id} not found.")
    if (
        req.availability == AvailabilityStatus.AVAILABLE
        and amb.verification_status != DriverVerificationStatus.APPROVED
    ):
        raise HTTPException(
            status_code=403,
            detail="Driver account is pending Admin approval and cannot go Available yet.",
        )

    if req.availability == AvailabilityStatus.AVAILABLE and amb.active_emergency_id is not None:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Cannot switch to Available while assigned to active emergency "
                f"{amb.active_emergency_id}. Complete or cancel the emergency first."
            ),
        )

    amb.availability = req.availability
    if req.availability == AvailabilityStatus.AVAILABLE:
        amb.tracking_active = False
    saved = await store.update_ambulance(amb)
    await ws_manager.broadcast("ambulance_updated", {"ambulance": saved.model_dump()})
    return saved


@router.post("/{ambulance_id}/location")
async def update_ambulance_location(
    ambulance_id: str,
    req: AmbulanceLocationUpdate,
    user: dict = Depends(require_roles(UserRole.DRIVER.value, UserRole.ADMIN.value)),
):
    """
    Receive periodic GPS updates from the ambulance driver's browser
    (or explicitly tagged simulated movement for demos).
    """
    if user.get("role") == UserRole.DRIVER.value and user.get("ambulance_id") != ambulance_id:
        raise HTTPException(status_code=403, detail="Cannot update GPS for another ambulance.")
    store = get_store()
    amb = await store.get_ambulance(ambulance_id)
    if not amb:
        raise HTTPException(status_code=404, detail=f"Ambulance {ambulance_id} not found.")

    now_iso = req.timestamp or utc_now_iso()
    amb.latitude = req.latitude
    amb.longitude = req.longitude
    amb.accuracy_meters = req.accuracy_meters
    amb.heading = req.heading
    amb.speed_mps = req.speed_mps
    amb.location_source = req.location_source
    amb.tracking_active = True
    amb.last_location_update = now_iso

    updated_accident = None
    if amb.active_emergency_id:
        acc = await store.get_accident(amb.active_emergency_id)
        if acc:
            dist_km = haversine_km(acc.latitude, acc.longitude, req.latitude, req.longitude)
            eta_min = estimate_eta_minutes(dist_km)
            amb.distance_to_emergency_km = dist_km
            acc.estimated_distance_km = dist_km
            acc.estimated_eta_min = eta_min
            acc.updated_at = now_iso
            updated_accident = await store.update_accident(acc)

    saved_amb = await store.update_ambulance(amb)
    await ws_manager.broadcast(
        "ambulance_location",
        {
            "ambulance": saved_amb.model_dump(),
            "accident": updated_accident.model_dump() if updated_accident else None,
        },
    )
    return {"ambulance": saved_amb, "accident": updated_accident}


@router.post("/{ambulance_id}/stop-tracking", response_model=AmbulanceRecord)
async def stop_tracking(
    ambulance_id: str,
    user: dict = Depends(require_roles(UserRole.DRIVER.value, UserRole.ADMIN.value)),
) -> AmbulanceRecord:
    if user.get("role") == UserRole.DRIVER.value and user.get("ambulance_id") != ambulance_id:
        raise HTTPException(status_code=403, detail="Cannot stop tracking for another ambulance.")
    store = get_store()
    amb = await store.get_ambulance(ambulance_id)
    if not amb:
        raise HTTPException(status_code=404, detail=f"Ambulance {ambulance_id} not found.")

    amb.tracking_active = False
    amb.speed_mps = None
    amb.last_location_update = utc_now_iso()
    saved = await store.update_ambulance(amb)
    await ws_manager.broadcast("ambulance_updated", {"ambulance": saved.model_dump()})
    return saved


@router.get("/{ambulance_id}/pending-alerts", response_model=list[PendingAlertItem])
async def get_pending_alerts(ambulance_id: str) -> list[PendingAlertItem]:
    store = get_store()
    amb = await store.get_ambulance(ambulance_id)
    if not amb:
        raise HTTPException(status_code=404, detail=f"Ambulance {ambulance_id} not found.")
    return await build_pending_alerts_for_ambulance(store, amb)
