import React, { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import {
  Crosshair,
  ExternalLink,
  Layers,
  LocateFixed,
  Maximize2,
  Minimize2,
  Navigation,
  RotateCcw,
  Route,
  Search,
  X,
} from 'lucide-react'
import { fetchRoadRoute } from '../services/api'
import { TERMINAL_STATUSES, buildDirectionsUrl } from '../services/geo'

// Standard OpenStreetMap tiles ONLY (with required attribution)
const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

const SEVERITY_COLORS = {
  CRITICAL: { main: '#dc2626', ring: 'rgba(220, 38, 38, 0.55)', glow: 'rgba(220, 38, 38, 0.9)', tag: '!' },
  HIGH: { main: '#ea580c', ring: 'rgba(234, 88, 12, 0.48)', glow: 'rgba(234, 88, 12, 0.85)', tag: '▲' },
  MODERATE: { main: '#d97706', ring: 'rgba(217, 119, 6, 0.45)', glow: 'rgba(217, 119, 6, 0.78)', tag: '●' },
  LOW: { main: '#2563eb', ring: 'rgba(37, 99, 235, 0.45)', glow: 'rgba(37, 99, 235, 0.75)', tag: 'i' },
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export default function LiveMap({
  accidents = [],
  ambulances = [],
  hospitals = [],
  selectedAccidentId = null,
  selectedHospitalId = null,
  onSelectAccident = null,
  onSelectHospital = null,
  onPickLocation = null,
  pickedLocation = null,
  center = [11.0168, 76.9558],
  zoom = 13,
  height = '480px',
  autoFit = true,
  fitKey = '',
  showRoutes = true,
  showSearch = true,
  showLegend = true,
  showScale = true,
  className = '',
}) {
  const wrapperRef = useRef(null)
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const layerGroupRef = useRef(null)
  const routeLayerRef = useRef(null)
  const userPinRef = useRef(null)
  const hasFittedRef = useRef('')

  const [overlayMenuOpen, setOverlayMenuOpen] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showAccLayer, setShowAccLayer] = useState(true)
  const [showAmbLayer, setShowAmbLayer] = useState(true)
  const [showHospLayer, setShowHospLayer] = useState(true)
  const [showRouteLayer, setShowRouteLayer] = useState(showRoutes)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchNotice, setSearchNotice] = useState('')
  const [routeSummary, setRouteSummary] = useState({ ambToAcc: null, accToHosp: null })

  const activeSelectedAccident = useMemo(
    () => accidents.find((a) => a.emergency_id === selectedAccidentId) || null,
    [accidents, selectedAccidentId]
  )

  const targetHospital = useMemo(() => {
    if (!hospitals.length) return null
    if (selectedHospitalId) {
      const found = hospitals.find((h) => h.osm_id === selectedHospitalId)
      if (found) return found
    }
    return hospitals[0]
  }, [hospitals, selectedHospitalId])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: false,
      scrollWheelZoom: true,
    })

    L.control.zoom({ position: 'topleft' }).addTo(map)
    if (showScale) {
      L.control.scale({ position: 'bottomright', imperial: false }).addTo(map)
    }

    L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map)

    routeLayerRef.current = L.layerGroup().addTo(map)
    layerGroupRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      layerGroupRef.current = null
      routeLayerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement === wrapperRef.current))
      window.setTimeout(() => mapRef.current?.invalidateSize(), 120)
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !onPickLocation) return
    const handler = (e) => {
      onPickLocation({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      })
    }
    map.on('click', handler)
    return () => map.off('click', handler)
  }, [onPickLocation])

  // Real road-geometry routing (Ambulance -> Accident, Accident -> Hospital)
  useEffect(() => {
    const group = routeLayerRef.current
    if (!group) return
    group.clearLayers()
    setRouteSummary({ ambToAcc: null, accToHosp: null })
    if (!showRouteLayer) return
    let cancelled = false

    const focusAcc =
      activeSelectedAccident ||
      accidents.find((a) => a.assigned_ambulance_id && !TERMINAL_STATUSES.has(a.status))

    async function loadRoutes() {
      const nextSummary = { ambToAcc: null, accToHosp: null }
      if (focusAcc && !TERMINAL_STATUSES.has(focusAcc.status)) {
        if (focusAcc.assigned_ambulance_id) {
          const amb = ambulances.find((x) => x.ambulance_id === focusAcc.assigned_ambulance_id)
          if (amb) {
            try {
              const r = await fetchRoadRoute(amb.latitude, amb.longitude, focusAcc.latitude, focusAcc.longitude)
              if (cancelled) return
              if (r.data_status === 'live_osrm' && r.coordinates.length > 1) {
                L.polyline(r.coordinates, { color: '#1d4ed8', weight: 8, opacity: 0.25 }).addTo(group)
                L.polyline(r.coordinates, { color: '#2563eb', weight: 4, opacity: 0.95 }).addTo(group)
                nextSummary.ambToAcc = {
                  status: 'live_osrm',
                  distance_km: r.distance_km,
                  duration_min: r.duration_min,
                  url: buildDirectionsUrl(focusAcc.latitude, focusAcc.longitude, amb.latitude, amb.longitude),
                }
              } else {
                L.polyline(
                  [
                    [amb.latitude, amb.longitude],
                    [focusAcc.latitude, focusAcc.longitude],
                  ],
                  { color: '#2563eb', weight: 3, opacity: 0.7, dashArray: '7 8' }
                ).addTo(group)
                nextSummary.ambToAcc = {
                  status: 'unavailable',
                  url: buildDirectionsUrl(focusAcc.latitude, focusAcc.longitude, amb.latitude, amb.longitude),
                }
              }
            } catch {
              if (!cancelled) {
                nextSummary.ambToAcc = {
                  status: 'unavailable',
                  url: buildDirectionsUrl(focusAcc.latitude, focusAcc.longitude, amb.latitude, amb.longitude),
                }
              }
            }
          }
        }

        if (targetHospital) {
          try {
            const rh = await fetchRoadRoute(
              focusAcc.latitude,
              focusAcc.longitude,
              targetHospital.latitude,
              targetHospital.longitude
            )
            if (cancelled) return
            if (rh.data_status === 'live_osrm' && rh.coordinates.length > 1) {
              L.polyline(rh.coordinates, {
                color: '#15803d',
                weight: 3.5,
                opacity: 0.9,
                dashArray: '8 7',
              }).addTo(group)
              nextSummary.accToHosp = {
                status: 'live_osrm',
                name: targetHospital.name,
                distance_km: rh.distance_km,
                duration_min: rh.duration_min,
                url: targetHospital.directions_url,
              }
            }
          } catch {
            // Leave unrendered when routing is unavailable
          }
        }
      }
      if (!cancelled) setRouteSummary(nextSummary)
    }

    loadRoutes()
    return () => {
      cancelled = true
    }
  }, [activeSelectedAccident, accidents, ambulances, targetHospital, showRouteLayer])

  // Render markers
  useEffect(() => {
    const map = mapRef.current
    const group = layerGroupRef.current
    if (!map || !group) return
    group.clearLayers()
    const boundsPoints = []

    if (showHospLayer) {
      hospitals.forEach((h) => {
        if (typeof h.latitude !== 'number' || typeof h.longitude !== 'number') return
        boundsPoints.push([h.latitude, h.longitude])
        const isSel = h.osm_id === selectedHospitalId
        const icon = L.divIcon({
          className: '',
          html: `<div class="gis-hospital-marker" style="${isSel ? 'transform:scale(1.18);box-shadow:0 0 0 3px #22c55e;' : ''}" title="${escapeHtml(h.name)}">H</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        })
        const marker = L.marker([h.latitude, h.longitude], { icon, zIndexOffset: isSel ? 420 : 120 }).addTo(group)
        marker.on('click', () => onSelectHospital?.(h))
        marker.bindPopup(`
          <div style="min-width:210px;font-size:12px;">
            <div style="color:#4ade80;font-weight:700;font-size:10px;text-transform:uppercase;letter-spacing:0.06em;">Nearby Hospital</div>
            <div style="font-weight:700;font-size:13px;margin:3px 0;color:#fff;">${escapeHtml(h.name)}</div>
            ${h.address ? `<div style="color:#cbd5e1;font-size:11px;margin-bottom:4px;">${escapeHtml(h.address)}</div>` : ''}
            <div style="color:#e2e8f0;font-family:monospace;font-size:11px;">Approx. ${Number(h.distance_km).toFixed(2)} km</div>
            ${h.phone ? `<div style="color:#cbd5e1;font-size:11px;margin-top:2px;">Tel: ${escapeHtml(h.phone)}</div>` : ''}
            <div style="color:#94a3b8;font-size:10px;margin-top:5px;">Live bed availability is not provided</div>
            <a href="${escapeHtml(h.directions_url)}" target="_blank" rel="noreferrer"
               style="display:inline-block;margin-top:7px;padding:5px 10px;background:#22c55e;color:#052e16;border-radius:7px;text-decoration:none;font-weight:800;font-size:11px;">
              Directions ↗
            </a>
          </div>
        `)
      })
    }

    if (showAmbLayer) {
      ambulances.forEach((amb) => {
        if (typeof amb.latitude !== 'number' || typeof amb.longitude !== 'number') return
        boundsPoints.push([amb.latitude, amb.longitude])
        const isBusy = amb.availability === 'Busy'
        const isPending = amb.verification_status === 'pending'
        const isTracking = Boolean(amb.tracking_active)
        const shortId = amb.ambulance_id.replace('AMB-', '')
        const rot = typeof amb.heading === 'number' ? amb.heading : 0
        const color = isPending ? '#64748b' : isBusy ? '#3b82f6' : '#22c55e'

        const icon = L.divIcon({
          className: '',
          html: `<div class="gis-amb-marker ${isPending ? 'pending' : isBusy ? 'busy' : ''} ${isTracking ? 'tracking' : ''}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="transform:rotate(${rot}deg)">
              <path d="M10 10H6"/><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
              <path d="M19 18h2a1 1 0 0 0 1-1v-3.28a1 1 0 0 0-.684-.948l-1.923-.641a1 1 0 0 1-.578-.502l-1.539-3.076A1 1 0 0 0 16.382 8H14"/>
              <path d="M8 8v4"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>
            </svg>
            <div class="gis-amb-tag">${escapeHtml(shortId)}</div>
          </div>`,
          iconSize: [38, 38],
          iconAnchor: [19, 19],
        })

        const marker = L.marker([amb.latitude, amb.longitude], { icon, zIndexOffset: isBusy ? 300 : 220 }).addTo(group)
        const gpsBadge =
          amb.location_source === 'browser_gps'
            ? `<span style="color:#4ade80;font-weight:700;">LIVE GPS</span>`
            : amb.location_source === 'device_gps'
            ? `<span style="color:#22d3ee;font-weight:700;">DEVICE GPS</span>`
            : `<span style="color:#fbbf24;font-weight:700;">SIMULATED</span>`

        marker.bindPopup(`
          <div style="min-width:210px;font-size:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="color:${color};font-weight:800;font-size:10px;text-transform:uppercase;">${escapeHtml(amb.ambulance_id)} · ${escapeHtml(amb.availability)}</span>
              <span style="font-size:10px;">${gpsBadge}</span>
            </div>
            <div style="font-weight:700;font-size:13px;color:#fff;margin:3px 0;">${escapeHtml(amb.driver_name)}</div>
            <div style="color:#cbd5e1;font-size:11px;">${escapeHtml(amb.vehicle_number)} · ${escapeHtml(amb.phone)}</div>
            ${amb.distance_to_emergency_km != null ? `<div style="color:#60a5fa;font-family:monospace;font-size:11px;margin-top:4px;">Distance: ${Number(amb.distance_to_emergency_km).toFixed(2)} km</div>` : ''}
            ${amb.active_emergency_id ? `<div style="font-size:11px;margin-top:3px;color:#e2e8f0;">Assigned: <strong style="font-family:monospace;">${escapeHtml(amb.active_emergency_id)}</strong></div>` : ''}
          </div>
        `)
      })
    }

    if (showAccLayer) {
      accidents.forEach((acc) => {
        if (typeof acc.latitude !== 'number' || typeof acc.longitude !== 'number') return
        const isTerminal = TERMINAL_STATUSES.has(acc.status)
        if (!isTerminal || acc.emergency_id === selectedAccidentId) {
          boundsPoints.push([acc.latitude, acc.longitude])
        }
        const sev = SEVERITY_COLORS[acc.severity] || SEVERITY_COLORS.LOW
        const isSelected = acc.emergency_id === selectedAccidentId
        const shortId = acc.emergency_id.split('-').slice(-1)[0]

        const icon = isTerminal
          ? L.divIcon({
              className: '',
              html: `<div style="width:14px;height:14px;border-radius:999px;background:#475569;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.4);" title="${escapeHtml(acc.emergency_id)}"></div>`,
              iconSize: [14, 14],
              iconAnchor: [7, 7],
            })
          : L.divIcon({
              className: '',
              html: `<div class="gis-accident-wrap">
                <div class="gis-accident-label" style="border-color:${sev.main};">${escapeHtml(shortId)}</div>
                <div class="gis-accident-ring" style="background:${sev.ring};"></div>
                ${acc.severity === 'CRITICAL' ? `<div class="gis-accident-ring delay" style="background:${sev.ring};"></div>` : ''}
                <div class="gis-accident-core" style="background:${sev.main};box-shadow:0 0 16px ${sev.glow};${isSelected ? 'transform:translate(-50%,-50%) scale(1.24);' : ''}">${sev.tag}</div>
              </div>`,
              iconSize: [34, 34],
              iconAnchor: [17, 17],
            })

        const marker = L.marker([acc.latitude, acc.longitude], {
          icon,
          zIndexOffset: isSelected ? 520 : isTerminal ? 60 : 380,
        }).addTo(group)

        marker.on('click', () => {
          map.flyTo([acc.latitude, acc.longitude], Math.max(map.getZoom(), 14), { duration: 0.6 })
          onSelectAccident?.(acc)
        })

        marker.bindPopup(`
          <div style="min-width:225px;font-size:12px;">
            <div style="color:${sev.main};font-weight:800;font-size:10px;text-transform:uppercase;letter-spacing:0.06em;">
              ${acc.is_simulated ? 'SIMULATED TEST' : 'REAL SENSOR ALERT'} · ${escapeHtml(acc.severity)}
            </div>
            <div style="font-weight:800;font-size:13px;color:#fff;font-family:monospace;margin:2px 0;">${escapeHtml(acc.emergency_id)}</div>
            <div style="color:#e2e8f0;font-size:11px;">Status: <strong>${escapeHtml(acc.status)}</strong></div>
            <div style="color:#cbd5e1;font-family:monospace;font-size:11px;margin-top:2px;">${acc.latitude.toFixed(5)}, ${acc.longitude.toFixed(5)}</div>
            <a href="/emergencies/${encodeURIComponent(acc.emergency_id)}"
               style="display:inline-block;margin-top:7px;padding:5px 10px;background:#3b82f6;color:#fff;border-radius:7px;text-decoration:none;font-weight:700;font-size:11px;">
              Open Incident Details →
            </a>
          </div>
        `)
      })
    }

    if (pickedLocation && typeof pickedLocation.lat === 'number') {
      boundsPoints.push([pickedLocation.lat, pickedLocation.lng])
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:18px;height:18px;border-radius:999px;background:#dc2626;border:3px solid #fff;box-shadow:0 3px 12px rgba(0,0,0,0.5);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      })
      L.marker([pickedLocation.lat, pickedLocation.lng], { icon }).addTo(group)
    }

    if (autoFit && boundsPoints.length > 0 && hasFittedRef.current !== `${fitKey}:${boundsPoints.length > 0}`) {
      try {
        if (boundsPoints.length === 1) {
          map.setView(boundsPoints[0], Math.max(zoom, 14), { animate: false })
        } else {
          map.fitBounds(L.latLngBounds(boundsPoints), { padding: [52, 52], maxZoom: 15, animate: false })
        }
        hasFittedRef.current = `${fitKey}:${boundsPoints.length > 0}`
      } catch {
        // ignore invalid bounds
      }
    }
  }, [
    accidents,
    ambulances,
    hospitals,
    selectedAccidentId,
    selectedHospitalId,
    pickedLocation,
    showAccLayer,
    showAmbLayer,
    showHospLayer,
    autoFit,
    fitKey,
    zoom,
    onSelectAccident,
    onSelectHospital,
  ])

  const handleFitActive = () => {
    const map = mapRef.current
    if (!map) return
    const activePts = accidents
      .filter((a) => !TERMINAL_STATUSES.has(a.status))
      .map((a) => [a.latitude, a.longitude])
    const allPts = activePts.length
      ? activePts
      : [...ambulances.map((a) => [a.latitude, a.longitude]), ...hospitals.map((h) => [h.latitude, h.longitude])]
    if (allPts.length === 1) map.flyTo(allPts[0], 15, { duration: 0.6 })
    else if (allPts.length > 1) map.fitBounds(L.latLngBounds(allPts), { padding: [50, 50], maxZoom: 15 })
    else map.setView(center, zoom)
  }

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setSearchNotice('Location service unavailable in this browser.')
      return
    }
    setSearchNotice('Locating your position...')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const pt = [pos.coords.latitude, pos.coords.longitude]
        const map = mapRef.current
        if (!map) return
        if (userPinRef.current) map.removeLayer(userPinRef.current)
        userPinRef.current = L.circleMarker(pt, {
          radius: 8,
          color: '#fff',
          weight: 2.5,
          fillColor: '#2563eb',
          fillOpacity: 0.95,
        })
          .bindPopup('<strong>Your Current Location</strong>')
          .addTo(map)
        map.flyTo(pt, 14, { duration: 0.7 })
        setSearchNotice('')
      },
      (err) => {
        setSearchNotice(`Location permission denied: ${err.message}`)
        window.setTimeout(() => setSearchNotice(''), 4000)
      }
    )
  }

  const handlePlaceSearch = async (e) => {
    e.preventDefault()
    if (!searchQuery.trim()) return
    setSearchNotice('Searching map...')
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(searchQuery.trim())}`
      )
      const data = await resp.json()
      if (data && data.length > 0) {
        mapRef.current?.flyTo([parseFloat(data[0].lat), parseFloat(data[0].lon)], 14, { duration: 0.8 })
        setSearchNotice(data[0].display_name.slice(0, 48))
        window.setTimeout(() => setSearchNotice(''), 4500)
      } else {
        setSearchNotice('Location not found.')
      }
    } catch {
      setSearchNotice('Search service temporarily unavailable.')
    }
  }

  const handleToggleFullscreen = () => {
    if (!wrapperRef.current) return
    if (!document.fullscreenElement) wrapperRef.current.requestFullscreen?.().catch(() => {})
    else document.exitFullscreen?.().catch(() => {})
  }

  return (
    <div
      ref={wrapperRef}
      className={`relative overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-200 shadow-xl ${className}`}
      style={{ height: isFullscreen ? '100vh' : height }}
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-right Map Toolbar (NO basemap switcher) */}
      <div className="pointer-events-none absolute right-3 top-3 z-[450] flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-700/90 bg-[#101827]/94 p-1 shadow-xl backdrop-blur-md">
          {showSearch && (
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              title="Search location"
              className={`rounded-lg p-1.5 transition ${searchOpen ? 'bg-blue-600 text-white' : 'text-slate-200 hover:bg-slate-800'}`}
            >
              <Search className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleLocateMe}
            title="Locate me"
            className="rounded-lg p-1.5 text-blue-400 hover:bg-slate-800 transition"
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitActive}
            title="Fit active emergencies"
            className="rounded-lg p-1.5 text-emerald-400 hover:bg-slate-800 transition"
          >
            <LocateFixed className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.setView(center, zoom)}
            title="Reset view"
            className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 transition"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setOverlayMenuOpen((v) => !v)}
            title="Toggle overlays"
            className={`rounded-lg p-1.5 transition ${overlayMenuOpen ? 'bg-blue-600 text-white' : 'text-slate-200 hover:bg-slate-800'}`}
          >
            <Layers className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen map'}
            className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 transition"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>

        {searchOpen && (
          <form
            onSubmit={handlePlaceSearch}
            className="pointer-events-auto flex w-64 items-center gap-1.5 rounded-xl border border-slate-700 bg-[#101827]/95 p-1.5 shadow-2xl backdrop-blur-md"
          >
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search street, city or area..."
              className="flex-1 bg-transparent px-2 py-1 text-xs text-white placeholder-slate-400 focus:outline-none"
            />
            <button type="submit" className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white">
              Go
            </button>
            <button type="button" onClick={() => setSearchOpen(false)} className="p-1 text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        )}

        {searchNotice && (
          <div className="pointer-events-auto rounded-lg border border-slate-700 bg-[#101827]/95 px-2.5 py-1 text-[11px] text-slate-100 shadow-lg">
            {searchNotice}
          </div>
        )}

        {overlayMenuOpen && (
          <div className="pointer-events-auto w-44 rounded-xl border border-slate-700 bg-[#101827]/95 p-3 shadow-2xl backdrop-blur-md text-xs space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Map Overlays
            </div>
            {[
              ['Emergencies', showAccLayer, setShowAccLayer],
              ['Ambulances', showAmbLayer, setShowAmbLayer],
              ['Hospitals', showHospLayer, setShowHospLayer],
              ['Routes', showRouteLayer, setShowRouteLayer],
            ].map(([label, val, setter]) => (
              <label key={label} className="flex cursor-pointer items-center justify-between text-[11px] text-slate-100">
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => setter(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-blue-500"
                />
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Live Road Route Summary Badges */}
      {(routeSummary.ambToAcc || routeSummary.accToHosp) && (
        <div className="pointer-events-none absolute left-14 top-3 z-[440] flex flex-wrap gap-2">
          {routeSummary.ambToAcc && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-blue-500/60 bg-[#101827]/94 px-3 py-1.5 text-[11px] text-white shadow-xl backdrop-blur-md">
              <Route className="h-3.5 w-3.5 text-blue-400" />
              {routeSummary.ambToAcc.status === 'live_osrm' ? (
                <span className="font-mono">
                  Ambulance Route: <strong>{routeSummary.ambToAcc.distance_km} km</strong> · est.{' '}
                  <strong>{routeSummary.ambToAcc.duration_min} min</strong>
                </span>
              ) : (
                <span className="text-amber-300">Road route unavailable</span>
              )}
              <a href={routeSummary.ambToAcc.url} target="_blank" rel="noreferrer" className="text-blue-300 hover:text-white" title="Open directions">
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
          {routeSummary.accToHosp && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-emerald-500/60 bg-[#101827]/94 px-3 py-1.5 text-[11px] text-white shadow-xl backdrop-blur-md">
              <Navigation className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-mono">
                Hospital Route: <strong>{routeSummary.accToHosp.distance_km} km</strong> · est.{' '}
                <strong>{routeSummary.accToHosp.duration_min} min</strong>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Map Legend */}
      {showLegend && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[440] hidden flex-wrap items-center gap-3 rounded-xl border border-slate-700/80 bg-[#101827]/92 px-3 py-1.5 text-[10px] font-semibold text-slate-200 shadow-lg backdrop-blur-md sm:flex">
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Critical</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-orange-600" /> High</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Moderate</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] border border-emerald-400 bg-[#101827]" /> Available</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] border border-blue-400 bg-[#0c1f3d]" /> Assigned</span>
          <span className="inline-flex items-center gap-1"><span className="inline-flex h-3 w-3 items-center justify-center rounded-[3px] border border-emerald-400 bg-[#0b2419] text-[8px] font-black text-emerald-400">H</span> Hospital</span>
        </div>
      )}
    </div>
  )
}
