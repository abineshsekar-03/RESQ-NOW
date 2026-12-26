import React, { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Ambulance,
  ArrowLeft,
  Clock,
  ExternalLink,
  Gauge,
  MapPin,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import { useAuth } from '../context/AuthContext'
import LiveMap from '../components/LiveMap'
import HospitalPanel from '../components/HospitalPanel'
import {
  EmergencyStatusBadge,
  LocationSourceBadge,
  SeverityBadge,
  SourceBadge,
  VerificationBadge,
} from '../components/StatusBadge'
import { adminAssignAmbulance, fetchAccidentById, fetchAccidentHospitals, verifyEmergency } from '../services/api'
import {
  RESPONSE_STEPS,
  TERMINAL_STATUSES,
  buildDirectionsUrl,
  formatCoord,
  formatDateTime,
  formatDuration,
} from '../services/geo'

export default function EmergencyReport() {
  const { id } = useParams()
  const { user } = useAuth()
  const { accidents, ambulances, upsertAccident, upsertAmbulance, pushToast, refreshStats } =
    useEmergency()

  const [fetched, setFetched] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [loadingHosp, setLoadingHosp] = useState(false)
  const [hospMsg, setHospMsg] = useState(null)
  const [hospStatus, setHospStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [assignAmbId, setAssignAmbId] = useState('')
  const isAdmin = user?.role === 'ADMIN'
  const availableAmbs = ambulances.filter(
    (a) => a.availability === 'Available' && a.verification_status === 'approved'
  )

  const handleAssignUnit = async () => {
    if (!accident || !assignAmbId) return
    setBusy(true)
    try {
      const res = await adminAssignAmbulance(accident.emergency_id, assignAmbId, 'Assigned from Incident Report.')
      if (res.accident) upsertAccident(res.accident)
      if (res.ambulance) upsertAmbulance(res.ambulance)
      setAssignAmbId('')
      refreshStats()
      pushToast({ type: 'success', title: 'Unit Assigned', message: res.message })
    } catch (err) {
      pushToast({ type: 'error', title: 'Assign Failed', message: err.response?.data?.detail || 'Error' })
    } finally {
      setBusy(false)
    }
  }

  const accident = useMemo(() => {
    return accidents.find((a) => a.emergency_id === id) || fetched
  }, [accidents, id, fetched])

  useEffect(() => {
    let active = true
    fetchAccidentById(id)
      .then((data) => {
        if (!active) return
        setFetched(data)
        upsertAccident(data)
        setHospStatus(data.hospital_data_status || null)
      })
      .catch(() => {
        if (active) setNotFound(true)
      })
    return () => {
      active = false
    }
  }, [id, upsertAccident])

  const assignedAmbulance = useMemo(() => {
    if (!accident?.assigned_ambulance_id) return null
    return ambulances.find((a) => a.ambulance_id === accident.assigned_ambulance_id) || null
  }, [accident, ambulances])

  const handleRefreshHospitals = async () => {
    if (!accident) return
    setLoadingHosp(true)
    setHospMsg(null)
    try {
      const resp = await fetchAccidentHospitals(accident.emergency_id, 6000, true)
      setHospStatus(resp.data_status)
      setHospMsg(resp.message)
      upsertAccident({
        ...accident,
        nearby_hospitals: resp.hospitals,
        hospital_data_status: resp.data_status,
      })
    } catch {
      setHospStatus('unavailable')
      setHospMsg('Could not query Overpass API.')
    } finally {
      setLoadingHosp(false)
    }
  }

  const handleVerify = async (action) => {
    if (!accident) return
    setBusy(true)
    try {
      const updated = await verifyEmergency(
        accident.emergency_id,
        action,
        action === 'verify'
          ? 'Verified from Emergency Report Dashboard.'
          : 'Cancelled as false alarm from Emergency Report Dashboard.'
      )
      upsertAccident(updated)
      if (action === 'false_alarm' && assignedAmbulance) {
        upsertAmbulance({
          ...assignedAmbulance,
          availability: 'Available',
          active_emergency_id: null,
          tracking_active: false,
        })
      }
      refreshStats()
      pushToast({
        type: action === 'verify' ? 'success' : 'warning',
        title: action === 'verify' ? 'Verified' : 'Marked False Alarm',
        message: `${accident.emergency_id} updated.`,
      })
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Failed',
        message: err.response?.data?.detail || 'Could not update verification.',
      })
    } finally {
      setBusy(false)
    }
  }

  if (notFound && !accident) {
    return (
      <div className="ops-panel mx-auto max-w-lg rounded-2xl p-8 text-center">
        <h1 className="text-lg font-bold text-white">Emergency Not Found</h1>
        <p className="mt-2 text-xs text-slate-400">
          No accident record exists for ID <code className="font-mono text-white">{id}</code>.
        </p>
        <Link
          to="/emergencies"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Reports
        </Link>
      </div>
    )
  }

  if (!accident) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-slate-800/60" />
        <div className="h-96 animate-pulse rounded-2xl bg-slate-800/50" />
      </div>
    )
  }

  const impactPct = Math.min(100, Math.round((accident.impact_level / 14) * 100))
  const isTerminal = TERMINAL_STATUSES.has(accident.status)
  const stepIndex = RESPONSE_STEPS.indexOf(accident.status)

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="ops-panel rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <Link
              to={isAdmin ? '/admin/emergencies' : user?.role === 'DRIVER' ? '/driver' : '/report'}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-blue-300"
            >
              <ArrowLeft className="h-3 w-3" /> Back
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-2xl font-extrabold text-white">
                {accident.emergency_id}
              </h1>
              <SeverityBadge severity={accident.severity} />
              <EmergencyStatusBadge status={accident.status} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SourceBadge source={accident.source} isSimulated={accident.is_simulated} />
              <VerificationBadge state={accident.verification_state} />
              <span className="text-xs text-slate-400 font-mono">Device: {accident.device_id}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && !isTerminal && !accident.assigned_ambulance_id && availableAmbs.length > 0 && (
              <div className="flex items-center gap-1.5">
                <select
                  value={assignAmbId}
                  onChange={(e) => setAssignAmbId(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#080D18] px-2.5 py-2 text-xs text-white"
                >
                  <option value="">Assign Ambulance...</option>
                  {availableAmbs.map((a) => (
                    <option key={a.ambulance_id} value={a.ambulance_id}>
                      {a.ambulance_id} ({a.driver_name})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!assignAmbId || busy}
                  onClick={handleAssignUnit}
                  className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  Dispatch
                </button>
              </div>
            )}
            {isAdmin && !isTerminal && accident.verification_state === 'unverified' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerify('verify')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" /> Verify Real Alert
              </button>
            )}
            {isAdmin && !isTerminal && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleVerify('false_alarm')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-bold text-red-300 hover:bg-red-500/25 disabled:opacity-50"
              >
                <ShieldAlert className="h-4 w-4" /> False Alarm / Cancel
              </button>
            )}
          </div>
        </div>

        {/* Visual step progress strip */}
        {stepIndex >= 0 && (
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {RESPONSE_STEPS.map((s, idx) => (
              <div
                key={s}
                className={`rounded-lg border px-2.5 py-2 text-[10px] font-semibold ${
                  idx <= stepIndex
                    ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                    : 'border-slate-800 bg-slate-950/60 text-slate-500'
                }`}
              >
                <span className="font-mono mr-1">{idx + 1}.</span>
                {s}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Telemetry cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="ops-panel rounded-xl p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-slate-400">
            <MapPin className="h-3.5 w-3.5 text-red-400" />
            Accident GPS Coordinates
          </div>
          <div className="mt-2 font-mono text-sm font-bold text-white">
            {formatCoord(accident.latitude, 6)}, {formatCoord(accident.longitude, 6)}
          </div>
          {accident.location_label && (
            <div className="mt-1 truncate text-[11px] text-slate-400">{accident.location_label}</div>
          )}
          <a
            href={buildDirectionsUrl(accident.latitude, accident.longitude)}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:underline"
          >
            Open on OpenStreetMap <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="ops-panel rounded-xl p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-slate-400">
            <Clock className="h-3.5 w-3.5 text-sky-400" />
            Accident Timestamp
          </div>
          <div className="mt-2 text-sm font-bold text-white">{formatDateTime(accident.timestamp)}</div>
          <div className="mt-1 text-[11px] text-slate-400">
            Accept time:{' '}
            <span className="font-mono text-slate-200">
              {accident.response_time_seconds != null
                ? formatDuration(accident.response_time_seconds)
                : 'Pending'}
            </span>
          </div>
        </div>

        <div className="ops-panel rounded-xl p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-slate-400">
            <Gauge className="h-3.5 w-3.5 text-amber-400" />
            Impact Telemetry
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-xl font-extrabold text-white">
              {Number(accident.impact_level).toFixed(1)} g
            </span>
            <span className="text-[11px] font-bold text-slate-300">{accident.severity}</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-500 to-red-500 transition-all"
              style={{ width: `${impactPct}%` }}
            />
          </div>
        </div>

        <div className="ops-panel rounded-xl p-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-slate-400">
            <Ambulance className="h-3.5 w-3.5 text-emerald-400" />
            Assigned Ambulance
          </div>
          {assignedAmbulance ? (
            <div className="mt-2 space-y-1">
              <div className="text-sm font-bold text-white">
                {assignedAmbulance.driver_name}{' '}
                <span className="font-mono text-xs text-sky-400">
                  ({assignedAmbulance.ambulance_id})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <LocationSourceBadge
                  source={assignedAmbulance.location_source}
                  trackingActive={assignedAmbulance.tracking_active}
                />
                {accident.estimated_distance_km != null && (
                  <span className="font-mono text-[11px] text-sky-300">
                    {accident.estimated_distance_km.toFixed(2)} km · ETA {accident.estimated_eta_min ?? '—'}m
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-2 space-y-1.5">
              <div className="text-sm font-semibold text-amber-300">Awaiting Driver Acceptance</div>
              <Link to="/driver" className="inline-block text-[11px] font-semibold text-sky-400 hover:underline">
                Accept via Driver Dashboard →
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Map + Nearby Hospitals */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7 ops-panel rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-white">Live Incident & Movement Map</h2>
              <p className="text-[11px] text-slate-400">
                Displays accident coordinates, live ambulance location, and nearby OpenStreetMap hospitals.
              </p>
            </div>
          </div>
          <LiveMap
            accidents={[accident]}
            ambulances={assignedAmbulance ? [assignedAmbulance] : []}
            hospitals={accident.nearby_hospitals || []}
            selectedAccidentId={accident.emergency_id}
            height="430px"
            fitKey={`report-${accident.emergency_id}`}
          />
        </div>

        <div className="xl:col-span-5">
          <HospitalPanel
            hospitals={accident.nearby_hospitals || []}
            dataStatus={hospStatus || accident.hospital_data_status}
            message={hospMsg}
            loading={loadingHosp}
            onRefresh={handleRefreshHospitals}
            originLat={accident.latitude}
            originLng={accident.longitude}
            maxItems={10}
          />
        </div>
      </div>

      {/* Status Timeline */}
      <div className="ops-panel rounded-2xl p-5">
        <h3 className="mb-3 text-sm font-bold text-white">Emergency Audit Timeline</h3>
        <div className="space-y-3 border-l border-slate-800 pl-4">
          {(accident.status_history || []).map((entry, idx) => (
            <div key={`${entry.timestamp}-${idx}`} className="relative">
              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[#050a14] bg-sky-400" />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-white">{entry.status}</span>
                <span className="font-mono text-[10px] text-slate-400">
                  {formatDateTime(entry.timestamp)}
                </span>
                <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {entry.actor}
                </span>
              </div>
              {entry.note && <p className="mt-0.5 text-xs text-slate-400">{entry.note}</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
