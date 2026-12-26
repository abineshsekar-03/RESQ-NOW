import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ambulance, ExternalLink, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import LiveMap from '../components/LiveMap'
import {
  EmergencyStatusBadge,
  LocationSourceBadge,
  SeverityBadge,
  SourceBadge,
} from '../components/StatusBadge'
import { adminAssignAmbulance, verifyEmergency } from '../services/api'
import { TERMINAL_STATUSES, formatCoord, formatTimeAgo } from '../services/geo'

export default function AdminLiveMapPage() {
  const { accidents, ambulances, upsertAccident, upsertAmbulance, pushToast, refreshStats } =
    useEmergency()
  const [selectedId, setSelectedId] = useState(null)
  const [selectedHospId, setSelectedHospId] = useState(null)
  const [assignAmbId, setAssignAmbId] = useState('')
  const [busy, setBusy] = useState(false)

  const activeAccidents = useMemo(
    () => accidents.filter((a) => !TERMINAL_STATUSES.has(a.status)),
    [accidents]
  )

  const selectedAccident = useMemo(
    () => accidents.find((a) => a.emergency_id === selectedId) || activeAccidents[0] || null,
    [accidents, selectedId, activeAccidents]
  )

  const availableAmbs = ambulances.filter(
    (a) => a.availability === 'Available' && a.verification_status === 'approved'
  )

  const handleAssign = async () => {
    if (!selectedAccident || !assignAmbId) return
    setBusy(true)
    try {
      const res = await adminAssignAmbulance(
        selectedAccident.emergency_id,
        assignAmbId,
        'Manual dispatch from Live Emergency Map.'
      )
      if (res.accident) upsertAccident(res.accident)
      if (res.ambulance) upsertAmbulance(res.ambulance)
      setAssignAmbId('')
      refreshStats()
      pushToast({ type: 'success', title: 'Unit Dispatched', message: res.message })
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Assign Failed',
        message: err.response?.data?.detail || 'Could not assign ambulance.',
      })
    } finally {
      setBusy(false)
    }
  }

  const handleVerify = async (action) => {
    if (!selectedAccident) return
    setBusy(true)
    try {
      const updated = await verifyEmergency(selectedAccident.emergency_id, action)
      upsertAccident(updated)
      refreshStats()
      pushToast({
        type: action === 'verify' ? 'success' : 'warning',
        title: action === 'verify' ? 'Verified' : 'Marked False Alarm',
        message: selectedAccident.emergency_id,
      })
    } catch (err) {
      pushToast({ type: 'error', title: 'Failed', message: err.response?.data?.detail || 'Error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-[calc(100vh-116px)] min-h-[560px] flex-col gap-4 xl:flex-row">
      {/* Left compact incident selector */}
      <div className="resq-card flex w-full flex-col rounded-2xl p-3 xl:w-80 xl:shrink-0">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Active Incidents ({activeAccidents.length})
          </h2>
          {selectedId && (
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="text-[10px] text-slate-400 hover:text-white"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {activeAccidents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
              No active emergencies. Showing fleet units.
            </div>
          ) : (
            activeAccidents.map((acc) => {
              const isSel = selectedAccident?.emergency_id === acc.emergency_id
              return (
                <button
                  key={acc.emergency_id}
                  type="button"
                  onClick={() => {
                    setSelectedId(acc.emergency_id)
                    setSelectedHospId(null)
                  }}
                  className={`w-full rounded-xl border p-2.5 text-left transition ${
                    isSel
                      ? 'border-blue-500 bg-blue-500/15'
                      : 'border-slate-800 bg-[#080D18]/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-white">
                      {acc.emergency_id}
                    </span>
                    <SeverityBadge severity={acc.severity} compact />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{acc.impact_level}g</span>
                    <span>{formatTimeAgo(acc.created_at)}</span>
                  </div>
                  <div className="mt-1.5">
                    <EmergencyStatusBadge status={acc.status} />
                  </div>
                </button>
              )
            })
          )}
        </div>

        {/* Selected Incident Inspector */}
        {selectedAccident && (
          <div className="mt-3 rounded-xl border border-slate-700/80 bg-[#080D18]/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-extrabold text-white">
                {selectedAccident.emergency_id}
              </span>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="text-slate-500 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <SourceBadge
              source={selectedAccident.source}
              isSimulated={selectedAccident.is_simulated}
            />
            <div className="font-mono text-[10px] text-slate-400">
              {formatCoord(selectedAccident.latitude, 5)}, {formatCoord(selectedAccident.longitude, 5)}
            </div>

            {!selectedAccident.assigned_ambulance_id && availableAmbs.length > 0 && (
              <div className="flex gap-1.5">
                <select
                  value={assignAmbId}
                  onChange={(e) => setAssignAmbId(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-[#101827] px-2 py-1 text-[11px] text-white"
                >
                  <option value="">Assign unit...</option>
                  {availableAmbs.map((a) => (
                    <option key={a.ambulance_id} value={a.ambulance_id}>
                      {a.ambulance_id} ({a.driver_name})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!assignAmbId || busy}
                  onClick={handleAssign}
                  className="rounded-lg bg-blue-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  Go
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerify('verify')}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-1 text-[10px] font-bold text-emerald-300"
              >
                <ShieldCheck className="h-3 w-3" /> Verify
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerify('false_alarm')}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 py-1 text-[10px] font-bold text-red-300"
              >
                <ShieldAlert className="h-3 w-3" /> False
              </button>
              <Link
                to={`/emergencies/${selectedAccident.emergency_id}`}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-blue-300 hover:text-white"
              >
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Dominant Full-Viewport GIS Map */}
      <div className="flex-1 min-h-[420px]">
        <LiveMap
          accidents={accidents}
          ambulances={ambulances}
          hospitals={selectedAccident?.nearby_hospitals || []}
          selectedAccidentId={selectedAccident?.emergency_id}
          selectedHospitalId={selectedHospId}
          onSelectAccident={(acc) => setSelectedId(acc.emergency_id)}
          onSelectHospital={(h) => setSelectedHospId(h.osm_id)}
          height="100%"
          fitKey={`fullmap-${selectedAccident?.emergency_id || 'all'}`}
        />
      </div>
    </div>
  )
}
