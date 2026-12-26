import React, { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  Loader2,
  LocateFixed,
  LogOut,
  MapPin,
  Phone,
  ShieldAlert,
} from 'lucide-react'
import BrandLogo from '../components/BrandLogo'
import LiveMap from '../components/LiveMap'
import HospitalPanel from '../components/HospitalPanel'
import { EmergencyStatusBadge, LocationSourceBadge, SeverityBadge } from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useEmergency } from '../context/EmergencyContext'
import { DEMO_PRESET_LOCATIONS, TERMINAL_STATUSES, formatCoord, formatTimeAgo } from '../services/geo'

export default function EmergencyUserPage() {
  const { user, logout } = useAuth()
  const { accidents, ambulances, triggerAccident, pushToast } = useEmergency()
  const navigate = useNavigate()

  const [lat, setLat] = useState(DEMO_PRESET_LOCATIONS[0].lat)
  const [lng, setLng] = useState(DEMO_PRESET_LOCATIONS[0].lng)
  const [locationLabel, setLocationLabel] = useState(DEMO_PRESET_LOCATIONS[0].label)
  const [impactLevel, setImpactLevel] = useState(8.0)
  const [notes, setNotes] = useState('')
  const [gpsStatus, setGpsStatus] = useState('')
  const [gpsDenied, setGpsDenied] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmation, setConfirmation] = useState(null)
  const [myEmergencyId, setMyEmergencyId] = useState(() => {
    try {
      return localStorage.getItem('resqnow_last_user_emergency') || ''
    } catch {
      return ''
    }
  })

  const trackedEmergency = useMemo(() => {
    if (myEmergencyId) {
      const found = accidents.find((a) => a.emergency_id === myEmergencyId)
      if (found) return found
    }
    return accidents.find((a) => !TERMINAL_STATUSES.has(a.status)) || null
  }, [accidents, myEmergencyId])

  const assignedAmb = useMemo(() => {
    if (!trackedEmergency?.assigned_ambulance_id) return null
    return ambulances.find((a) => a.ambulance_id === trackedEmergency.assigned_ambulance_id) || null
  }, [trackedEmergency, ambulances])

  const captureLocation = () => {
    if (!navigator.geolocation) {
      setGpsDenied(true)
      setGpsStatus('Location services are unavailable on this device. Please tap your location on the map.')
      return
    }
    setGpsDenied(false)
    setGpsStatus('Requesting location permission...')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)))
        setLng(Number(pos.coords.longitude.toFixed(6)))
        setLocationLabel('Shared Live Location')
        setGpsStatus('Your current location has been attached.')
      },
      () => {
        setGpsDenied(true)
        setGpsStatus('Location permission was denied. Please tap the exact spot on the map instead.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleReport = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const resp = await triggerAccident({
        device_id: 'CITIZEN_REPORT',
        latitude: Number(lat),
        longitude: Number(lng),
        impact_level: Number(impactLevel),
        source: 'Manual Test',
        is_simulated: true,
        location_label: locationLabel,
        notes: notes.trim() || 'Emergency assistance requested via RESQ-NOW.',
        bypass_cooldown: true,
        timestamp: new Date().toISOString(),
      })
      if (resp.accident?.emergency_id) {
        setMyEmergencyId(resp.accident.emergency_id)
        setConfirmation(resp.accident)
        try {
          localStorage.setItem('resqnow_last_user_emergency', resp.accident.emergency_id)
        } catch {
          // ignore
        }
        pushToast({
          type: 'alert',
          title: 'Emergency Alert Sent',
          message: `Reference ID: ${resp.accident.emergency_id}`,
        })
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Unable to Send Alert',
        message: err.response?.data?.detail || 'Please try again or call emergency services directly.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="ops-grid-bg min-h-screen bg-[#080D18] text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#101827]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <BrandLogo size="sm" subtitle="Emergency Assistance" />
          <div className="flex items-center gap-3">
            {user?.role === 'ADMIN' && (
              <Link to="/admin" className="text-xs font-semibold text-blue-400 hover:underline">
                Command Center
              </Link>
            )}
            <span className="hidden text-xs text-slate-300 sm:inline">{user?.full_name}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
        {/* Emergency Helpline Banner (General public numbers) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs">
          <span className="flex items-center gap-2 font-semibold text-red-100">
            <Phone className="h-4 w-4 text-red-400" />
            In a life-threatening emergency, always call official emergency services directly.
          </span>
          <div className="flex items-center gap-3 font-mono font-bold text-white">
            <a href="tel:112" className="rounded-lg bg-red-600 px-2.5 py-1 hover:bg-red-500">112 National</a>
            <a href="tel:108" className="rounded-lg border border-red-400/60 px-2.5 py-1 hover:bg-red-500/20">108 Ambulance</a>
          </div>
        </div>

        {/* Submission Confirmation */}
        {confirmation && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/45 bg-emerald-500/12 p-4 text-xs text-emerald-100">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" />
              <div>
                <div className="font-bold text-sm text-white">Emergency Report Confirmed</div>
                <div>
                  Your reference ID is <strong className="font-mono text-emerald-300">{confirmation.emergency_id}</strong>. Nearby ambulances have been notified.
                </div>
              </div>
            </div>
            <Link to={`/emergencies/${confirmation.emergency_id}`} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500">
              Track Live →
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Primary Report Form */}
          <div className="xl:col-span-5 resq-card rounded-3xl p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/45 bg-red-500/15 text-red-400">
                <Activity className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-white">Report an Accident</h1>
                <p className="text-xs text-slate-400">
                  Share the accident location to alert nearby emergency responders immediately.
                </p>
              </div>
            </div>

            <form onSubmit={handleReport} className="space-y-4">
              <button
                type="button"
                onClick={captureLocation}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-500/45 bg-blue-500/15 py-2.5 text-xs font-bold text-blue-200 hover:bg-blue-500/25 transition"
              >
                <LocateFixed className="h-4 w-4 text-blue-400" />
                Use My Current Location
              </button>

              {gpsStatus && (
                <div className={`flex items-start gap-2 rounded-xl border p-2.5 text-[11px] ${gpsDenied ? 'border-amber-500/40 bg-amber-500/10 text-amber-200' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'}`}>
                  {gpsDenied ? <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
                  <span>{gpsStatus}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-400">Latitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#080D18]/85 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-400">Longitude</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#080D18]/85 px-3 py-2 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-semibold text-slate-300">Urgency Level</span>
                  <span className="font-bold text-red-400">
                    {impactLevel >= 9 ? 'Critical' : impactLevel >= 6.5 ? 'High' : 'Moderate'}
                  </span>
                </div>
                <input
                  type="range"
                  min="4"
                  max="12"
                  step="0.5"
                  value={impactLevel}
                  onChange={(e) => setImpactLevel(parseFloat(e.target.value))}
                  className="w-full accent-red-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  Landmark or Brief Details (optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Near bus stop, two vehicles involved"
                  className="w-full rounded-xl border border-slate-700 bg-[#080D18]/85 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-red-600 py-4 text-base font-black uppercase tracking-wider text-white shadow-[0_0_32px_rgba(239,68,68,0.45)] hover:bg-red-500 active:scale-[0.99] disabled:opacity-60 transition"
              >
                {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <AlertTriangle className="h-5 w-5" />}
                Report Accident Now
              </button>
              <p className="text-center text-[10px] text-slate-500">
                No extra personal information is required. Demo reports are clearly marked as simulated.
              </p>
            </form>
          </div>

          {/* OpenStreetMap selector & live tracking */}
          <div className="xl:col-span-7 resq-card rounded-3xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div>
                <h2 className="text-sm font-bold text-white">Tap Map to Select Location</h2>
                <p className="text-[11px] text-slate-400">
                  Displays your pinned spot, assigned ambulance approach, and nearby hospitals.
                </p>
              </div>
              {trackedEmergency && (
                <Link to={`/emergencies/${trackedEmergency.emergency_id}`} className="text-xs font-bold text-blue-400 hover:underline">
                  View Status →
                </Link>
              )}
            </div>
            <LiveMap
              accidents={trackedEmergency ? [trackedEmergency] : []}
              ambulances={assignedAmb ? [assignedAmb] : []}
              hospitals={trackedEmergency?.nearby_hospitals || []}
              selectedAccidentId={trackedEmergency?.emergency_id}
              pickedLocation={{ lat: Number(lat), lng: Number(lng) }}
              onPickLocation={(pt) => {
                setLat(pt.lat)
                setLng(pt.lng)
                setLocationLabel('Selected on map')
              }}
              height="440px"
              fitKey={`user-${trackedEmergency?.emergency_id || 'pin'}`}
            />
          </div>
        </div>

        {/* Active Emergency Status & Nearby Hospitals */}
        {trackedEmergency && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 resq-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-extrabold text-white">{trackedEmergency.emergency_id}</span>
                <SeverityBadge severity={trackedEmergency.severity} />
              </div>
              <EmergencyStatusBadge status={trackedEmergency.status} />
              <div className="flex items-center gap-1.5 font-mono text-xs text-slate-300">
                <MapPin className="h-3.5 w-3.5 text-red-400" />
                {formatCoord(trackedEmergency.latitude, 5)}, {formatCoord(trackedEmergency.longitude, 5)}
              </div>
              <div className="text-[11px] text-slate-400">Reported {formatTimeAgo(trackedEmergency.created_at)}</div>

              <div className="border-t border-slate-800 pt-3">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-400">
                  <Ambulance className="h-3.5 w-3.5 text-emerald-400" /> Ambulance Status
                </h3>
                {assignedAmb ? (
                  <div className="space-y-1.5 text-xs">
                    <div className="font-bold text-white">{assignedAmb.driver_name} ({assignedAmb.ambulance_id})</div>
                    <div className="text-slate-400">{assignedAmb.vehicle_number}</div>
                    <LocationSourceBadge source={assignedAmb.location_source} trackingActive={assignedAmb.tracking_active} />
                  </div>
                ) : (
                  <p className="text-xs text-amber-300">Alert sent. Waiting for nearest available ambulance...</p>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              <HospitalPanel
                hospitals={trackedEmergency.nearby_hospitals || []}
                dataStatus={trackedEmergency.hospital_data_status}
                originLat={trackedEmergency.latitude}
                originLng={trackedEmergency.longitude}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
