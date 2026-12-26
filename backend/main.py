from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from database import get_store
from models.schemas import utc_now_iso
from routes.accidents import router as accidents_router
from routes.admin_ext import router as admin_ext_router
from routes.ambulances import router as ambulances_router
from routes.auth import router as auth_router
from routes.hospitals import router as hospitals_router
from services.auth import DEMO_MODE
from services.dispatch import ALERT_COOLDOWN_SECONDS, ALERT_DUPLICATE_RADIUS_METERS, ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("resqnow.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    store = get_store()
    await store.initialize()
    logger.info("RESQ-NOW API ready (storage_mode=%s).", store.mode_name)
    yield


app = FastAPI(
    title="RESQ-NOW Emergency Dispatch API",
    description=(
        "Smart Accident Detection and Emergency Ambulance Response Network. "
        "Connects ESP32/MPU6050 accident sensors, ambulance drivers, and nearby "
        "OpenStreetMap hospitals in real time."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins_env = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://localhost:3000",
)
# Strip whitespace AND trailing slashes so origins match browser Origin headers reliably
allowed_origins = [o.strip().rstrip("/") for o in cors_origins_env.split(",") if o.strip()]
cors_origin_regex = os.getenv(
    "CORS_ORIGIN_REGEX",
    r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$|^https://resq-?now(-[a-z0-9-]+)?\.vercel\.app$",
)
logger.info("CORS configured: allowed_origins=%s regex=%s", allowed_origins, cors_origin_regex)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(accidents_router)
app.include_router(ambulances_router)
app.include_router(hospitals_router)
app.include_router(admin_ext_router)


@app.get("/api/health", tags=["System"])
async def health_check():
    store = get_store()
    return {
        "status": "ok",
        "service": "RESQ-NOW Emergency API",
        "version": "3.0.0",
        "demo_mode": DEMO_MODE,
        "storage_mode": store.mode_name,
        "ws_clients": ws_manager.client_count,
        "cooldown_seconds": ALERT_COOLDOWN_SECONDS,
        "duplicate_radius_meters": ALERT_DUPLICATE_RADIUS_METERS,
        "timestamp": utc_now_iso(),
    }


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        store = get_store()
        accidents = await store.list_accidents()
        ambulances = await store.list_ambulances()
        await websocket.send_json(
            {
                "event": "snapshot",
                "data": {
                    "accidents": [a.model_dump() for a in accidents],
                    "ambulances": [amb.model_dump() for amb in ambulances],
                    "storage_mode": store.mode_name,
                    "cooldown_seconds": ALERT_COOLDOWN_SECONDS,
                },
                "timestamp": utc_now_iso(),
            }
        )
        while True:
            # Keep connection alive; echo ping/pong if client sends text
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                await websocket.send_json({"event": "pong", "timestamp": utc_now_iso()})
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
