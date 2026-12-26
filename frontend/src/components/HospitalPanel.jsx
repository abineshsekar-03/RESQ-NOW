import React from 'react'
import { AlertCircle, ExternalLink, Hospital, MapPin, Phone, RefreshCw } from 'lucide-react'

export default function HospitalPanel({
  hospitals = [],
  dataStatus = null,
  message = null,
  loading = false,
  onRefresh = null,
  originLat = null,
  originLng = null,
  maxItems = 8,
}) {
  const statusPill = () => {
    if (loading) {
      return (
        <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-sky-300">
          Querying OSM...
        </span>
      )
    }
    if (dataStatus === 'live_osm') {
      return (
        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
          Live Overpass OSM
        </span>
      )
    }
    if (dataStatus === 'cached_osm') {
      return (
        <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-cyan-300">
          Cached OSM
        </span>
      )
    }
    if (dataStatus === 'unavailable') {
      return (
        <span className="rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
          Overpass Unavailable
        </span>
      )
    }
    return null
  }

  const osmSearchUrl =
    originLat != null && originLng != null
      ? `https://www.openstreetmap.org/search?query=hospital#map=14/${originLat}/${originLng}`
      : 'https://www.openstreetmap.org'

  return (
    <div className="ops-panel rounded-xl p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
            <Hospital className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Nearby Hospitals</h3>
            <p className="text-[11px] text-slate-400">
              OpenStreetMap hospital directory · bed availability not provided
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {statusPill()}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-sky-500/50 hover:text-white disabled:opacity-50 transition"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>
      </div>

      {dataStatus === 'unavailable' && (
        <div className="mb-3 flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="space-y-1">
            <p>{message || 'Live OpenStreetMap Overpass API could not be reached. No hospitals were fabricated.'}</p>
            <a
              href={osmSearchUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-amber-300 underline hover:text-white"
            >
              Open OpenStreetMap directly <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}

      {loading && hospitals.length === 0 ? (
        <div className="space-y-2 py-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-800/60" />
          ))}
        </div>
      ) : hospitals.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-700/80 bg-slate-900/40 px-4 py-6 text-center text-xs text-slate-400">
          {dataStatus === 'unavailable'
            ? 'Retry when Overpass API is available.'
            : 'No hospital results loaded yet. Trigger or select an emergency to discover real nearby hospitals.'}
        </div>
      ) : (
        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          {hospitals.slice(0, maxItems).map((h) => (
            <div
              key={h.osm_id}
              className="group flex items-start justify-between gap-3 rounded-lg border border-slate-800/90 bg-slate-950/60 p-3 hover:border-emerald-500/40 transition"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-xs font-semibold text-slate-100">{h.name}</span>
                  {h.emergency_tag === 'yes' && (
                    <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-red-300">
                      ER
                    </span>
                  )}
                </div>
                {h.address && (
                  <p className="mt-0.5 truncate text-[11px] text-slate-400 flex items-center gap-1">
                    <MapPin className="h-3 w-3 shrink-0 text-slate-500" />
                    {h.address}
                  </p>
                )}
                {h.phone && (
                  <p className="mt-0.5 text-[11px] text-slate-400 flex items-center gap-1">
                    <Phone className="h-3 w-3 shrink-0 text-slate-500" />
                    {h.phone}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right">
                <div className="font-mono text-xs font-bold text-emerald-400">
                  {Number(h.distance_km).toFixed(2)} km
                </div>
                <a
                  href={h.directions_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25 hover:text-white transition"
                >
                  Route <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
