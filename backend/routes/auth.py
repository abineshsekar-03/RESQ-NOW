from __future__ import annotations

import logging
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status

logger = logging.getLogger("resqnow.auth.routes")

from database import get_store, hash_password, verify_password
from models.schemas import (
    AmbulanceRecord,
    AuthLoginRequest,
    AuthRegisterRequest,
    AuthResponse,
    AvailabilityStatus,
    DriverVerificationStatus,
    ForgotPasswordRequest,
    LocationSource,
    RefreshTokenRequest,
    ResetPasswordRequest,
    UserRecord,
    UserRole,
    utc_now_iso,
)
from services.auth import (
    ACCESS_TOKEN_MINUTES,
    DEMO_MODE,
    consume_password_reset_token,
    create_token,
    decode_token,
    get_current_user,
    issue_password_reset_token,
    revoke_token,
)
from services.dispatch import ws_manager

router = APIRouter(prefix="/api/auth", tags=["Authentication & Security"])


async def _issue_session_response(user: UserRecord) -> AuthResponse:
    store = get_store()
    amb: Optional[AmbulanceRecord] = None
    if user.ambulance_id:
        amb = await store.get_ambulance(user.ambulance_id)
    access_token, _ = create_token(
        subject=user.user_id,
        role=user.role.value,
        email=user.email,
        token_type="access",
        ambulance_id=user.ambulance_id,
    )
    refresh_token, _ = create_token(
        subject=user.user_id,
        role=user.role.value,
        email=user.email,
        token_type="refresh",
        ambulance_id=user.ambulance_id,
    )
    return AuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=ACCESS_TOKEN_MINUTES * 60,
        user=user,
        ambulance=amb,
    )


@router.post("/register", response_model=AuthResponse, status_code=201)
async def register(req: AuthRegisterRequest) -> AuthResponse:
    """
    Public registration supports EMERGENCY USER and AMBULANCE DRIVER accounts.
    - ADMIN accounts cannot be created via public registration (HTTP 403).
    - DRIVER accounts are created with verification_status='pending' until approved by Admin.
    """
    if req.role == UserRole.ADMIN:
        logger.warning("Blocked unauthorized public ADMIN registration attempt.")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin accounts cannot be created via public registration.",
        )

    store = get_store()
    email_norm = req.email.strip().lower()
    existing_user, _ = await store.get_user_by_email(email_norm)
    existing_amb, _ = await store.get_ambulance_by_email(email_norm)
    if existing_user or existing_amb:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Try signing in instead.",
        )

    try:
        pw_hash = hash_password(req.password)
        amb_id: Optional[str] = None
        ver_status = DriverVerificationStatus.APPROVED

        if req.role == UserRole.DRIVER:
            if not req.vehicle_number or len(req.vehicle_number.strip()) < 3:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Vehicle number (at least 3 characters) is required for ambulance driver registration.",
                )
            ver_status = DriverVerificationStatus.PENDING
            amb_id = f"AMB-{secrets.randbelow(799) + 200}-{secrets.token_hex(1).upper()}"
            amb = AmbulanceRecord(
                ambulance_id=amb_id,
                driver_name=req.full_name.strip(),
                email=email_norm,
                phone=(req.phone or "Not provided").strip(),
                vehicle_number=req.vehicle_number.strip().upper(),
                availability=AvailabilityStatus.BUSY,  # Cannot receive dispatches until approved
                latitude=req.latitude,
                longitude=req.longitude,
                location_source=LocationSource.SIMULATED,
                location_label="Registered Unit (Pending Approval)",
                verification_status=DriverVerificationStatus.PENDING,
                is_demo_account=False,
            )
            saved_amb = await store.create_ambulance(amb, pw_hash)
            await ws_manager.broadcast("ambulance_updated", {"ambulance": saved_amb.model_dump()})

        user = UserRecord(
            user_id=f"USR-{secrets.token_hex(4).upper()}",
            full_name=req.full_name.strip(),
            email=email_norm,
            role=req.role,
            phone=req.phone.strip() if req.phone else None,
            ambulance_id=amb_id,
            verification_status=ver_status,
            is_demo_account=False,
            created_at=utc_now_iso(),
        )
        saved_user = await store.create_user(user, pw_hash)
        logger.info(
            "Registered new account (role=%s, verification=%s, storage=%s).",
            saved_user.role.value,
            saved_user.verification_status.value,
            store.mode_name,
        )
        return await _issue_session_response(saved_user)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Registration failed (role=%s, storage=%s): %s", req.role.value, store.mode_name, type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to create your account right now due to a server storage error. Please try again shortly.",
        )


@router.post("/login", response_model=AuthResponse)
async def login(req: AuthLoginRequest) -> AuthResponse:
    store = get_store()
    user, pw_hash = await store.get_user_by_email(req.email)
    if not user or not pw_hash or not verify_password(req.password, pw_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    return await _issue_session_response(user)


@router.post("/refresh", response_model=AuthResponse)
async def refresh_session(req: RefreshTokenRequest) -> AuthResponse:
    payload = decode_token(req.refresh_token, expected_type="refresh")
    store = get_store()
    user = await store.get_user_by_id(payload["sub"])
    if not user:
        raise HTTPException(status_code=401, detail="User account no longer exists.")
    revoke_token(req.refresh_token)
    return await _issue_session_response(user)


@router.post("/logout")
async def logout(req: Optional[RefreshTokenRequest] = None):
    if req and req.refresh_token:
        revoke_token(req.refresh_token)
    return {"message": "Signed out successfully."}


@router.get("/me")
async def get_me(claims: dict = Depends(get_current_user)):
    store = get_store()
    user = await store.get_user_by_id(claims["sub"])
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    amb = await store.get_ambulance(user.ambulance_id) if user.ambulance_id else None
    return {"user": user, "ambulance": amb}


@router.post("/forgot-password")
async def forgot_password(req: ForgotPasswordRequest):
    store = get_store()
    user, _ = await store.get_user_by_email(req.email)
    # Always return a generic message to avoid user enumeration
    base_msg = "If an account exists for that email, a password reset link has been generated."
    if not user:
        return {"message": base_msg, "delivery_mode": "demo_preview" if DEMO_MODE else "email"}

    token, expires_at = issue_password_reset_token(user.email)
    if DEMO_MODE:
        return {
            "message": base_msg,
            "delivery_mode": "demo_preview",
            "demo_reset_token": token,
            "expires_at": expires_at,
            "note": "Demo mode only: SMTP is not configured, so the single-use reset token is returned directly for testing.",
        }
    return {"message": base_msg, "delivery_mode": "email"}


@router.post("/reset-password")
async def reset_password(req: ResetPasswordRequest):
    email = consume_password_reset_token(req.token)
    if not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reset token is invalid, expired, or already used.",
        )
    store = get_store()
    updated = await store.update_user_password(email, hash_password(req.new_password))
    if not updated:
        raise HTTPException(status_code=404, detail="Associated account not found.")
    return {"message": "Password reset successfully. You can now sign in with your new password."}


@router.get("/demo-accounts")
async def get_demo_accounts():
    """Returns clearly labelled demo account hints only when DEMO_MODE is active."""
    if not DEMO_MODE:
        return {"demo_mode": False, "accounts": []}
    return {
        "demo_mode": True,
        "accounts": [
            {
                "role": "ADMIN",
                "label": "Operations Commander (Demo Admin)",
                "email": "admin@resqnow.demo",
                "password_hint": "AdminDemo@2026",
            },
            {
                "role": "DRIVER",
                "label": "Arjun Nair · AMB-101 (Demo Driver)",
                "email": "arjun@resqnow.demo",
                "password_hint": "demo",
            },
            {
                "role": "DRIVER",
                "label": "Priya Menon · AMB-102 (Demo Driver)",
                "email": "priya@resqnow.demo",
                "password_hint": "demo",
            },
            {
                "role": "USER",
                "label": "Ananya Sharma (Demo Emergency User)",
                "email": "user@resqnow.demo",
                "password_hint": "UserDemo@2026",
            },
        ],
    }
