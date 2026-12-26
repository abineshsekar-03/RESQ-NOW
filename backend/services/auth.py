from __future__ import annotations

import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

logger = logging.getLogger("resqnow.auth")

DEMO_MODE = os.getenv("DEMO_MODE", "true").lower() in ("1", "true", "yes")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "60"))
REFRESH_TOKEN_DAYS = int(os.getenv("REFRESH_TOKEN_DAYS", "7"))
RESET_TOKEN_MINUTES = 15

# Never hardcode a production secret. In local dev/demo without env var, generate a random runtime key.
_env_secret = os.getenv("JWT_SECRET_KEY")
if _env_secret:
    JWT_SECRET_KEY = _env_secret
else:
    JWT_SECRET_KEY = secrets.token_urlsafe(48)
    logger.warning(
        "JWT_SECRET_KEY not set in environment; generated ephemeral runtime secret. "
        "Set JWT_SECRET_KEY in production for persistent sessions across restarts."
    )

bearer_scheme = HTTPBearer(auto_error=False)

# In-memory revocation list for logged-out refresh tokens and single-use password reset tokens
_revoked_jtis: set[str] = set()
_reset_tokens: dict[str, dict[str, Any]] = {}


def create_token(
    subject: str,
    role: str,
    email: str,
    token_type: str = "access",
    ambulance_id: Optional[str] = None,
    expires_delta: Optional[timedelta] = None,
) -> tuple[str, str]:
    now = datetime.now(timezone.utc)
    jti = secrets.token_hex(16)
    if expires_delta is None:
        expires_delta = (
            timedelta(minutes=ACCESS_TOKEN_MINUTES)
            if token_type == "access"
            else timedelta(days=REFRESH_TOKEN_DAYS)
        )
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "email": email,
        "type": token_type,
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
    }
    if ambulance_id:
        payload["ambulance_id"] = ambulance_id
    encoded = jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)
    return encoded, jti


def decode_token(token: str, expected_type: str = "access") -> dict[str, Any]:
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )
    if payload.get("type") != expected_type:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token type; expected {expected_type}.",
        )
    jti = payload.get("jti")
    if jti and jti in _revoked_jtis:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked. Please sign in again.",
        )
    return payload


def revoke_token(token: str) -> None:
    try:
        payload = jwt.decode(
            token,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
            options={"verify_exp": False},
        )
        jti = payload.get("jti")
        if jti:
            _revoked_jtis.add(jti)
    except jwt.InvalidTokenError:
        pass


def issue_password_reset_token(email: str) -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=RESET_TOKEN_MINUTES)
    _reset_tokens[token] = {
        "email": email.strip().lower(),
        "expires_at": expires_at,
        "used": False,
    }
    return token, expires_at.isoformat()


def consume_password_reset_token(token: str) -> Optional[str]:
    entry = _reset_tokens.get(token)
    if not entry or entry.get("used"):
        return None
    if datetime.now(timezone.utc) > entry["expires_at"]:
        return None
    entry["used"] = True
    return entry["email"]


async def get_current_user_optional(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> Optional[dict[str, Any]]:
    if not credentials or not credentials.credentials:
        return None
    return decode_token(credentials.credentials, expected_type="access")


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> dict[str, Any]:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )
    return decode_token(credentials.credentials, expected_type="access")


def require_roles(*allowed_roles: str):
    async def _checker(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if user.get("role") not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Required role: {', '.join(allowed_roles)}.",
            )
        return user

    return _checker


def verify_esp32_api_key_if_configured(request: Request) -> None:
    """Optional API key check for real ESP32 hardware nodes when ESP32_API_KEY env var is set."""
    expected = os.getenv("ESP32_API_KEY")
    if not expected:
        return
    provided = request.headers.get("X-Device-API-Key")
    if not provided or not secrets.compare_digest(provided, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Device-API-Key for hardware ingest.",
        )
