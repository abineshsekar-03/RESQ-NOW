from __future__ import annotations

import logging
import math
import os
import time
from typing import Optional
from urllib.parse import quote

import httpx

from models.schemas import HospitalDiscoveryResponse, HospitalInfo, RouteResponse, utc_now_iso

logger = logging.getLogger("resqnow.location")

OVERPASS_API_URL = os.getenv("OVERPASS_API_URL", "https://overpass-api.de/api/interpreter")
OVERPASS_FALLBACK_URLS = [
    OVERPASS_API_URL,
    "https://overpass.kumi.systems/api/interpreter",
]
DEFAULT_RADIUS_METERS = int(os.getenv("HOSPITAL_SEARCH_RADIUS_METERS", "6000"))
CACHE_TTL_SECONDS = int(os.getenv("HOSPITAL_CACHE_TTL_SECONDS", "180"))

# Lightweight in-memory cache keyed by rounded (lat, lng, radius_m)
_hospital_cache: dict[tuple[float, float, int], tuple[float, HospitalDiscoveryResponse]] = {}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance between two WGS84 points in kilometers."""
    r = 6371.0088
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)

    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(r * c, 3)


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    return haversine_km(lat1, lon1, lat2, lon2) * 1000.0


def estimate_eta_minutes(distance_km: float, avg_city_speed_kmh: float = 34.0) -> int:
    """Approximate ambulance urban ETA in minutes (minimum 1 min if distance > 0)."""
    if distance_km <= 0.05:
        return 0
    minutes = (distance_km / max(avg_city_speed_kmh, 10.0)) * 60.0
    return max(1, math.ceil(minutes))


def build_directions_url(
    dest_lat: float,
    dest_lng: float,
    origin_lat: Optional[float] = None,
    origin_lng: Optional[float] = None,
) -> str:
    """Build an external OpenStreetMap / Google Maps directions link."""
    if origin_lat is not None and origin_lng is not None:
        return (
            f"https://www.google.com/maps/dir/?api=1"
            f"&origin={origin_lat:.6f},{origin_lng:.6f}"
            f"&destination={dest_lat:.6f},{dest_lng:.6f}"
            f"&travelmode=driving"
        )
    return (
        f"https://www.openstreetmap.org/directions"
        f"?route=%3B{dest_lat:.6f}%2C{dest_lng:.6f}"
    )


def _format_address(tags: dict) -> Optional[str]:
    parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:suburb"),
        tags.get("addr:city"),
    ]
    cleaned = [p.strip() for p in parts if isinstance(p, str) and p.strip()]
    if cleaned:
        return ", ".join(cleaned)
    full = tags.get("addr:full")
    return full.strip() if isinstance(full, str) and full.strip() else None


def _parse_overpass_elements(
    elements: list[dict],
    origin_lat: float,
    origin_lng: float,
    limit: int = 15,
) -> list[HospitalInfo]:
    seen_keys: set[str] = set()
    hospitals: list[HospitalInfo] = []

    for el in elements:
        tags = el.get("tags") or {}
        name = tags.get("name") or tags.get("name:en")
        if not name or not isinstance(name, str) or not name.strip():
            # Skip unnamed OSM polygons/nodes rather than fabricating a fake name.
            continue

        lat = el.get("lat")
        lon = el.get("lon")
        if lat is None or lon is None:
            center = el.get("center") or {}
            lat = center.get("lat")
            lon = center.get("lon")
        if lat is None or lon is None:
            continue

        lat_f = float(lat)
        lon_f = float(lon)
        name_clean = name.strip()

        # Deduplicate entries sharing same normalized name and near-identical location
        dedup_key = f"{name_clean.lower()}:{round(lat_f, 3)}:{round(lon_f, 3)}"
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)

        el_type = el.get("type", "node")
        el_id = el.get("id", 0)
        osm_id = f"{el_type}/{el_id}"
        dist_km = haversine_km(origin_lat, origin_lng, lat_f, lon_f)

        amenity = tags.get("amenity") or tags.get("healthcare") or "hospital"
        hospitals.append(
            HospitalInfo(
                osm_id=osm_id,
                name=name_clean,
                latitude=lat_f,
                longitude=lon_f,
                distance_km=dist_km,
                amenity_type=amenity,
                emergency_tag=tags.get("emergency"),
                address=_format_address(tags),
                phone=tags.get("phone") or tags.get("contact:phone"),
                operator=tags.get("operator"),
                directions_url=build_directions_url(lat_f, lon_f, origin_lat, origin_lng),
                osm_url=f"https://www.openstreetmap.org/{quote(osm_id, safe='/')}",
                source="OpenStreetMap Overpass API",
            )
        )

    hospitals.sort(key=lambda h: (h.distance_km, h.name.lower()))
    return hospitals[:limit]


async def discover_nearby_hospitals(
    latitude: float,
    longitude: float,
    radius_m: int = DEFAULT_RADIUS_METERS,
    limit: int = 12,
    timeout_seconds: float = 10.0,
) -> HospitalDiscoveryResponse:
    """
    Query OpenStreetMap Overpass API for real hospitals near coordinates.
    Never fabricates hospital names or bed availability. If Overpass is
    unreachable or times out, returns data_status='unavailable' cleanly.
    """
    radius_m = max(500, min(radius_m, 25000))
    cache_key = (round(latitude, 3), round(longitude, 3), radius_m)
    now = time.monotonic()

    cached = _hospital_cache.get(cache_key)
    if cached and (now - cached[0]) < CACHE_TTL_SECONDS:
        ts_val, resp = cached
        return resp.model_copy(
            update={
                "data_status": "cached_osm",
                "hospitals": resp.hospitals[:limit],
                "message": (
                    f"Showing cached OpenStreetMap results ({int(now - ts_val)}s old) "
                    f"within {radius_m} m."
                ),
            }
        )

    query = (
        f"[out:json][timeout:10];"
        f"("
        f'node["amenity"="hospital"](around:{radius_m},{latitude:.6f},{longitude:.6f});'
        f'way["amenity"="hospital"](around:{radius_m},{latitude:.6f},{longitude:.6f});'
        f'relation["amenity"="hospital"](around:{radius_m},{latitude:.6f},{longitude:.6f});'
        f");"
        f"out center tags 40;"
    )

    headers = {
        "User-Agent": "RESQ-NOW-Emergency-POC/1.0 (OpenStreetMap Overpass Client)",
        "Accept": "application/json",
    }

    last_error: Optional[str] = None
    unique_urls = list(dict.fromkeys(OVERPASS_FALLBACK_URLS))

    async with httpx.AsyncClient(timeout=timeout_seconds, headers=headers) as client:
        for url in unique_urls:
            try:
                response = await client.post(url, data={"data": query})
                if response.status_code == 200:
                    payload = response.json()
                    elements = payload.get("elements") or []
                    hospitals = _parse_overpass_elements(elements, latitude, longitude, limit=20)
                    result = HospitalDiscoveryResponse(
                        query_latitude=latitude,
                        query_longitude=longitude,
                        radius_m=radius_m,
                        data_status="live_osm",
                        hospitals=hospitals[:limit],
                        message=(
                            f"Found {len(hospitals)} named hospital(s) from OpenStreetMap within {radius_m} m."
                            if hospitals
                            else f"No named hospitals returned by OpenStreetMap within {radius_m} m."
                        ),
                        fetched_at=utc_now_iso(),
                    )
                    _hospital_cache[cache_key] = (
                        now,
                        result.model_copy(update={"hospitals": hospitals}),
                    )
                    return result
                last_error = f"Overpass endpoint returned HTTP {response.status_code}"
                logger.warning("Overpass %s returned %s", url, response.status_code)
            except Exception as exc:
                last_error = f"{type(exc).__name__}: {exc}"
                logger.warning("Overpass query failed on %s: %s", url, last_error)

    # Graceful unavailable response — NEVER fabricate hospital names.
    return HospitalDiscoveryResponse(
        query_latitude=latitude,
        query_longitude=longitude,
        radius_m=radius_m,
        data_status="unavailable",
        hospitals=[],
        message=(
            "Live OpenStreetMap Overpass API is currently unreachable or rate-limited. "
            "No hospital records were fabricated. Please retry shortly or open OpenStreetMap directly."
            + (f" ({last_error})" if last_error else "")
        ),
        fetched_at=utc_now_iso(),
    )


_route_cache: dict[tuple[float, float, float, float], tuple[float, RouteResponse]] = {}
OSRM_ROUTE_URL = os.getenv("OSRM_ROUTE_URL", "https://router.project-osrm.org/route/v1/driving")


async def compute_osrm_route(
    from_lat: float,
    from_lng: float,
    to_lat: float,
    to_lng: float,
    timeout_seconds: float = 8.0,
) -> RouteResponse:
    """
    Fetch real road-following driving route geometry via OSRM.
    Never invents fake turn-by-turn routes: returns data_status='unavailable' on error.
    """
    cache_key = (round(from_lat, 4), round(from_lng, 4), round(to_lat, 4), round(to_lng, 4))
    now = time.monotonic()
    cached = _route_cache.get(cache_key)
    if cached and (now - cached[0]) < 60:
        return cached[1]

    url = (
        f"{OSRM_ROUTE_URL}/{from_lng:.6f},{from_lat:.6f};{to_lng:.6f},{to_lat:.6f}"
        f"?overview=full&geometries=geojson"
    )
    headers = {"User-Agent": "RESQ-NOW-Emergency-POC/2.0 (OSRM Routing Client)"}
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds, headers=headers) as client:
            resp = await client.get(url)
            if resp.status_code == 200:
                data = resp.json()
                routes = data.get("routes") or []
                if routes:
                    best = routes[0]
                    coords_lonlat = (best.get("geometry") or {}).get("coordinates") or []
                    # Convert GeoJSON [lng, lat] to Leaflet [lat, lng]
                    latlngs = [[float(pt[1]), float(pt[0])] for pt in coords_lonlat if len(pt) >= 2]
                    dist_km = round(float(best.get("distance", 0.0)) / 1000.0, 2)
                    dur_min = round(float(best.get("duration", 0.0)) / 60.0, 1)
                    result = RouteResponse(
                        data_status="live_osrm",
                        from_lat=from_lat,
                        from_lng=from_lng,
                        to_lat=to_lat,
                        to_lng=to_lng,
                        distance_km=dist_km,
                        duration_min=dur_min,
                        coordinates=latlngs,
                        message="Live OSRM road route loaded (estimated duration, no live traffic).",
                    )
                    _route_cache[cache_key] = (now, result)
                    return result
    except Exception as exc:
        logger.warning("OSRM routing request failed: %s", exc)

    return RouteResponse(
        data_status="unavailable",
        from_lat=from_lat,
        from_lng=from_lng,
        to_lat=to_lat,
        to_lng=to_lng,
        coordinates=[],
        message=(
            "OSRM routing service is currently unavailable. "
            "Use external Google Maps directions as fallback."
        ),
    )
