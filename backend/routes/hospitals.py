from __future__ import annotations

from fastapi import APIRouter, Query

from models.schemas import HospitalDiscoveryResponse
from services.location import discover_nearby_hospitals

router = APIRouter(prefix="/api/hospitals", tags=["Nearby Hospitals"])


@router.get("/nearby", response_model=HospitalDiscoveryResponse)
async def get_nearby_hospitals(
    lat: float = Query(..., ge=-90.0, le=90.0, description="Accident latitude (WGS84)"),
    lng: float = Query(..., ge=-180.0, le=180.0, description="Accident longitude (WGS84)"),
    radius_m: int = Query(default=6000, ge=500, le=25000, description="Search radius in meters"),
    limit: int = Query(default=12, ge=1, le=25),
) -> HospitalDiscoveryResponse:
    """
    Discover real nearby hospitals from OpenStreetMap via the Overpass API.
    Returns data_status='unavailable' cleanly if Overpass cannot be reached,
    and never fabricates hospital names or real-time bed availability.
    """
    return await discover_nearby_hospitals(
        latitude=lat,
        longitude=lng,
        radius_m=radius_m,
        limit=limit,
    )
