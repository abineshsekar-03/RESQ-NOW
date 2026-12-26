import React, { useCallback, useEffect, useState } from 'react'
import { LocateFixed, Search } from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import LiveMap from '../components/LiveMap'
import HospitalPanel from '../components/HospitalPanel'
import { fetchNearbyHospitals } from '../services/api'
import { DEMO_PRESET_LOCATIONS } from '../services/geo'

export default function HospitalsPage() {
  const { accidents } = useEmergency()
  const [coords, setCoords] = useState({
    lat: DEMO_PRESET_LOCATIONS[0].lat,
    lng: DEMO_PRESET_LOCATIONS[0].lng,
  })
  const [radiusM, setRadiusM] = useState(5000)
  const [hospitals, setHospitals] = useState([])
  const [nameFilter, setNameFilter] = useState('')
  const [sortOrder, setSortOrder] = useState('asc')
  const [dataStatus, setDataStatus] = useState(null)
  const [message, setMessage] = useState(null)
  const [loading, setLoading] = useState(false)

  const displayedHospitals = React.useMemo(() => {
    const q = nameFilter.trim().toLowerCase()
    const filtered = q
      ? hospitals.filter(
          (h) =>
            h.name.toLowerCase().includes(q) ||
            (h.address || '').toLowerCase().includes(q)
        )
      : hospitals
    return [...filtered].sort((a, b) =>
      sortOrder === 'asc' ? a.distance_km - b.distance_km : b.distance_km - a.distance_km
    )
  }, [hospitals, nameFilter, sortOrder])

  const search = useCallback(
    async (lat, lng, radius = radiusM) => {
      setLoading(true)
      setMessage(null)
      try {
        const resp = await fetchNearbyHospitals(lat, lng, radius, 15)
        setHospitals(resp.hospitals || [])
        setDataStatus(resp.data_status)
        setMessage(resp.message)
      } catch {
        setHospitals([])
        setDataStatus('unavailable')
        setMessage('Failed to query Overpass API. Please retry shortly.')
      } finally {
        setLoading(false)
      }
    },
    [radiusM]
  )

  useEffect(() => {
    search(coords.lat, coords.lng, radiusM)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleUseGps = () => {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition((pos) => {
      const next = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
      }
      setCoords(next)
      search(next.lat, next.lng, radiusM)
    })
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white">Nearby Hospital Discovery</h1>
          <p className="text-xs text-slate-400">
            Click anywhere on the map or enter coordinates to query real hospitals via OpenStreetMap Overpass API.
          </p>
        </div>
        <button
          type="button"
          onClick={handleUseGps}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20"
        >
          <LocateFixed className="h-3.5 w-3.5" /> Use My Location
        </button>
      </div>

      {/* Controls */}
      <div className="ops-panel flex flex-wrap items-end gap-3 rounded-xl p-4">
        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Latitude</label>
          <input
            type="number"
            step="0.0001"
            value={coords.lat}
            onChange={(e) => setCoords({ ...coords, lat: parseFloat(e.target.value) || 0 })}
            className="w-36 rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Longitude</label>
          <input
            type="number"
            step="0.0001"
            value={coords.lng}
            onChange={(e) => setCoords({ ...coords, lng: parseFloat(e.target.value) || 0 })}
            className="w-36 rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Radius</label>
          <select
            value={radiusM}
            onChange={(e) => setRadiusM(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white"
          >
            <option value={3000}>3 km</option>
            <option value={5000}>5 km</option>
            <option value={8000}>8 km</option>
            <option value={12000}>12 km</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => search(coords.lat, coords.lng, radiusM)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition"
        >
          <Search className="h-3.5 w-3.5" /> Search OSM Hospitals
        </button>

        {accidents.length > 0 && (
          <div className="ml-auto">
            <label className="mb-1 block text-[11px] text-slate-400">Jump to Reported Accident</label>
            <select
              onChange={(e) => {
                const acc = accidents.find((a) => a.emergency_id === e.target.value)
                if (acc) {
                  setCoords({ lat: acc.latitude, lng: acc.longitude })
                  search(acc.latitude, acc.longitude, radiusM)
                }
              }}
              defaultValue=""
              className="rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white"
            >
              <option value="" disabled>
                Select incident...
              </option>
              {accidents.map((a) => (
                <option key={a.emergency_id} value={a.emergency_id}>
                  {a.emergency_id} ({a.severity})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7 resq-card rounded-2xl p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Click anywhere on the map to move the search pin and re-query Overpass API.</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={nameFilter}
                onChange={(e) => setNameFilter(e.target.value)}
                placeholder="Filter hospital name..."
                className="rounded-lg border border-slate-700 bg-[#080D18] px-2.5 py-1 text-[11px] text-white"
              />
              <button
                type="button"
                onClick={() => setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'))}
                className="rounded-lg border border-slate-700 bg-[#080D18] px-2 py-1 text-[10px] font-bold text-slate-300"
              >
                Dist {sortOrder === 'asc' ? '↑' : '↓'}
              </button>
            </div>
          </div>
          <LiveMap
            hospitals={displayedHospitals}
            pickedLocation={coords}
            onPickLocation={(pt) => {
              setCoords(pt)
              search(pt.lat, pt.lng, radiusM)
            }}
            height="480px"
            fitKey={`hosp-${coords.lat}-${coords.lng}`}
          />
        </div>
        <div className="xl:col-span-5">
          <HospitalPanel
            hospitals={displayedHospitals}
            dataStatus={dataStatus}
            message={message}
            loading={loading}
            onRefresh={() => search(coords.lat, coords.lng, radiusM)}
            originLat={coords.lat}
            originLng={coords.lng}
            maxItems={15}
          />
        </div>
      </div>
    </div>
  )
}
