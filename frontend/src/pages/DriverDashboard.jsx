import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Ambulance,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  LogOut,
  MapPin,
  Navigation,
  Play,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react'
import BrandLogo from '../components/BrandLogo'
import LiveMap from '../components/LiveMap'
import {
  EmergencyStatusBadge,
  LocationSourceBadge,
  SeverityBadge,
  SourceBadge,
} from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { useEmergency } from '../context/EmergencyContext'
import {
  acceptEmergency,
  rejectEmergency,
  stopAmbulanceTracking,
  updateAmbulanceAvailability,
  updateAmbulanceLocation,
  updateEmergencyStatus,
} from '../services/api'
import {
  RESPONSE_STEPS,
  TERMINAL_STATUSES,
  buildDirectionsUrl,
  estimateEtaMinutes,
  formatCoord,
  formatTimeAgo,
  haversineKm,
} from '../services/geo'

export default function DriverDashboard() {
  const { user, ambulance: authAmb, logout } = useAuth()
  const {
    accidents,
    ambulances,
    upsertAccident,
    upsertAmbulance,
    pushToast,
    refreshStats,
  } = useEmergency()
  const navigate = useNavigate()

  // Admin inspecting driver view can pick a unit; DRIVER is bound strictly to their own JWT unit
  const [adminPickedAmbId, setAdminPickedAmbId] = useState('')
  const targetAmbId =
    user?.role === 'DRIVER'
      ? user.ambulance_id || authAmb?.ambulance_id
      : adminPickedAmbId || ambulances[0]?.ambulance_id

  const activeDriver = useMemo(
    () => ambulances.find((a) => a.ambulance_id === targetAmbId) || authAmb || null,
    [ambulances, targetAmbId, authAmb]
  )

  const [busyAction, setBusyAction] = useState('')
  const [gpsPermState, setGpsPermState] = useState('idle') // idle | requesting | active | denied | error | unavailable
  const [gpsMessage, setGpsMessage] = useState('')
  const [lastGpsFix, setLastGpsFix] = useState(null)
  const [simRunning, setSimRunning] = useState(false)

  const watchIdRef = useRef(null)
  const lastSendRef = useRef(0)
  const simIntervalRef = useRef(null)
  const simPosRef = useRef(null)

  const isPendingApproval = activeDriver?.verification_status === 'pending'

  const assignedAccident = useMemo(() => {
    if (!activeDriver?.active_emergency_id) return null
    return accidents.find((a) => a.emergency_id === activeDriver.active_emergency_id) || null
  }, [accidents, activeDriver])

  const pendingAlerts = useMemo(() => {
    if (!activeDriver || isPendingApproval) return []
    if (activeDriver.availability !== 'Available' || activeDriver.active_emergency_id) return []
    return accidents
      .filter(
        (a) =>
          !TERMINAL_STATUSES.has(a.status) &&
          !a.assigned_ambulance_id &&
          !(a.rejected_by_ambulance_ids || []).includes(activeDriver.ambulance_id)
      )
      .map((a) => {
        const dist = haversineKm(a.latitude, a.longitude, activeDriver.latitude, activeDriver.longitude)
        return { ...a, distanceKm: dist, etaMin: estimateEtaMinutes(dist) }
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
  }, [accidents, activeDriver, isPendingApproval])

  const stopRealGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
  }, [])

  const stopSimulation = useCallback(() => {
    if (simIntervalRef.current !== null) {
      window.clearInterval(simIntervalRef.current)
      simIntervalRef.current = null
    }
    setSimRunning(false)
  }, [])

  const stopAllTracking = useCallback(
    async (notifyBackend = true) => {
      stopRealGpsWatch()
      stopSimulation()
      setGpsPermState((prev) => (prev === 'denied' ? 'denied' : 'idle'))
      if (notifyBackend && activeDriver?.ambulance_id) {
        try {
          const updated = await stopAmbulanceTracking(activeDriver.ambulance_id)
          upsertAmbulance(updated)
        } catch {
          // ignore
        }
      }
    },
    [activeDriver?.ambulance_id, stopRealGpsWatch, stopSimulation, upsertAmbulance]
  )

  useEffect(() => () => {
    stopRealGpsWatch()
    stopSimulation()
  }, [stopRealGpsWatch, stopSimulation])

  useEffect(() => {
    if (activeDriver && !activeDriver.active_emergency_id && (watchIdRef.current !== null || simRunning)) {
      stopAllTracking(false)
      setGpsMessage('Emergency completed — GPS tracking stopped automatically.')
    }
  }, [activeDriver, simRunning, stopAllTracking])

  const startBrowserGps = useCallback(() => {
    if (!activeDriver) return
    stopSimulation()
    if (!navigator.geolocation) {
      setGpsPermState('unavailable')
      setGpsMessage('Browser Geolocation API is not supported on this device.')
      return
    }
    setGpsPermState('requesting')
    setGpsMessage('Requesting browser GPS permission...')
    stopRealGpsWatch()

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        setGpsPermState('active')
        const { latitude, longitude, accuracy, heading, speed } = pos.coords
        setLastGpsFix({
          lat: latitude,
          lng: longitude,
          accuracy: Math.round(accuracy || 0),
          at: new Date().toLocaleTimeString(),
        })
        setGpsMessage(`Live REAL GPS active (±${Math.round(accuracy || 0)} m).`)

        const now = Date.now()
        if (now - lastSendRef.current < 3000) return
        lastSendRef.current = now
        try {
          const res = await updateAmbulanceLocation(activeDriver.ambulance_id, {
            latitude,
            longitude,
            accuracy_meters: accuracy ?? undefined,
            heading: heading ?? undefined,
            speed_mps: speed ?? undefined,
            location_source: 'browser_gps',
            timestamp: new Date().toISOString(),
          })
          if (res.ambulance) upsertAmbulance(res.ambulance)
          if (res.accident) upsertAccident(res.accident)
        } catch {
          // keep watching
        }
      },
      (err) => {
        stopRealGpsWatch()
        if (err.code === 1) {
          setGpsPermState('denied')
          setGpsMessage(
            'GPS permission DENIED. RESQ-NOW will NOT fake live GPS. Allow location access in browser settings, or explicitly click "Simulate Movement" for demo testing.'
          )
        } else {
          setGpsPermState('error')
          setGpsMessage(`GPS unavailable: ${err.message}`)
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 2000 }
    )
  }, [activeDriver, stopRealGpsWatch, stopSimulation, upsertAccident, upsertAmbulance])

  const startSimulatedMovement = () => {
    if (!activeDriver || !assignedAccident) return
    stopRealGpsWatch()
    setGpsPermState('idle')
    setGpsMessage('DEMO SIMULATION ACTIVE — moving unit toward incident (tagged SIMULATED).')
    setSimRunning(true)
    simPosRef.current = { lat: activeDriver.latitude, lng: activeDriver.longitude }

    simIntervalRef.current = window.setInterval(async () => {
      const curr = simPosRef.current
      if (!curr) return
      const dist = haversineKm(curr.lat, curr.lng, assignedAccident.latitude, assignedAccident.longitude)
      const bearing = Math.atan2(
        assignedAccident.longitude - curr.lng,
        assignedAccident.latitude - curr.lat
      )
      const headingDeg = ((bearing * 180) / Math.PI + 360) % 360

      const nextLat = dist < 0.08 ? assignedAccident.latitude : curr.lat + (assignedAccident.latitude - curr.lat) * 0.16
      const nextLng = dist < 0.08 ? assignedAccident.longitude : curr.lng + (assignedAccident.longitude - curr.lng) * 0.16
      simPosRef.current = { lat: nextLat, lng: nextLng }

      try {
        const res = await updateAmbulanceLocation(activeDriver.ambulance_id, {
          latitude: Number(nextLat.toFixed(6)),
          longitude: Number(nextLng.toFixed(6)),
          heading: headingDeg,
          location_source: 'simulated',
          speed_mps: dist < 0.08 ? 0 : 11.1,
          timestamp: new Date().toISOString(),
        })
        if (res.ambulance) upsertAmbulance(res.ambulance)
        if (res.accident) upsertAccident(res.accident)
      } catch {
        // ignore transient error
      }
      if (dist < 0.08) {
        stopSimulation()
        setGpsMessage('Simulated unit arrived at incident coordinates.')
      }
    }, 1800)
  }

  const handleToggleAvailability = async () => {
    if (!activeDriver) return
    const next = activeDriver.availability === 'Available' ? 'Busy' : 'Available'
    setBusyAction('toggle')
    try {
      const updated = await updateAmbulanceAvailability(activeDriver.ambulance_id, next)
      upsertAmbulance(updated)
      refreshStats()
      pushToast({ type: 'info', title: 'Status Updated', message: `You are now ${next}.` })
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Blocked',
        message: err.response?.data?.detail || 'Cannot change status.',
      })
    } finally {
      setBusyAction('')
    }
  }

  const handleAccept = async (emergencyId) => {
    if (!activeDriver) return
    setBusyAction(emergencyId)
    try {
      const res = await acceptEmergency(emergencyId, activeDriver.ambulance_id)
      if (res.accident) upsertAccident(res.accident)
      if (res.ambulance) upsertAmbulance(res.ambulance)
      refreshStats()
      pushToast({
        type: 'success',
        title: 'Emergency Accepted',
        message: 'Dispatch locked. Requesting browser GPS permission...',
      })
      window.setTimeout(() => startBrowserGps(), 250)
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could Not Accept',
        message: err.response?.data?.detail || 'Another driver may have accepted first.',
      })
    } finally {
      setBusyAction('')
    }
  }

  const handleReject = async (emergencyId) => {
    if (!activeDriver) return
    setBusyAction(emergencyId)
    try {
      const res = await rejectEmergency(emergencyId, activeDriver.ambulance_id, 'Declined by driver')
      if (res.accident) upsertAccident(res.accident)
      pushToast({ type: 'info', title: 'Alert Declined', message: `Declined ${emergencyId}.` })
    } finally {
      setBusyAction('')
    }
  }

  const handleStatusStep = async (step) => {
    if (!assignedAccident || !activeDriver) return
    setBusyAction(step)
    try {
      const updated = await updateEmergencyStatus(
        assignedAccident.emergency_id,
        step,
        `${activeDriver.driver_name} (${activeDriver.ambulance_id})`,
        'Updated via Mobile Driver Cockpit.'
      )
      upsertAccident(updated)
      if (step === 'Reached Hospital') {
        await stopAllTracking(false)
        setGpsMessage('Emergency completed. Tracking stopped & unit returned to Available.')
        pushToast({ type: 'success', title: 'Mission Complete', message: `${assignedAccident.emergency_id} reached hospital.` })
      }
      refreshStats()
    } catch (err) {
      pushToast({ type: 'error', title: 'Update Failed', message: err.response?.data?.detail || 'Error' })
    } finally {
      setBusyAction('')
    }
  }

  const handleLogout = async () => {
    await stopAllTracking(false)
    await logout()
    navigate('/login', { replace: true })
  }

  if (!activeDriver) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080D18] p-6 text-center">
        <div className="resq-card max-w-md rounded-2xl p-8 space-y-3">
          <Ambulance className="mx-auto h-10 w-10 text-blue-400" />
          <h1 className="text-lg font-bold text-white">No Ambulance Assigned</h1>
          <p className="text-xs text-slate-400">Your account is not linked to an ambulance unit yet.</p>
          <button onClick={handleLogout} className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white">
            Sign Out
          </button>
        </div>
      </div>
    )
  }

  const liveDistanceKm = assignedAccident
    ? haversineKm(activeDriver.latitude, activeDriver.longitude, assignedAccident.latitude, assignedAccident.longitude)
    : null
  const liveEtaMin = liveDistanceKm != null ? estimateEtaMinutes(liveDistanceKm) : null
  const currentStepIdx = assignedAccident ? RESPONSE_STEPS.indexOf(assignedAccident.status) : -1

  return (
    <div className="ops-grid-bg min-h-screen bg-[#080D18] text-slate-100 pb-8">
      {/* Mobile-first Sticky Cockpit Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#101827]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size="sm" subtitle="Driver Cockpit" />
            {user?.role === 'ADMIN' && ambulances.length > 0 && (
              <select
                value={activeDriver.ambulance_id}
                onChange={(e) => setAdminPickedAmbId(e.target.value)}
                className="hidden rounded-lg border border-slate-700 bg-[#080D18] px-2.5 py-1 font-mono text-xs text-white sm:block"
              >
                {ambulances.map((a) => (
                  <option key={a.ambulance_id} value={a.ambulance_id}>
                    {a.ambulance_id} · {a.driver_name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2">
            {user?.role === 'ADMIN' && (
              <Link to="/admin" className="hidden text-xs font-semibold text-blue-400 hover:underline sm:inline">
                Admin
              </Link>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {/* Profile & Online/Offline Switch */}
        <div className="resq-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-500/40 bg-blue-500/15 text-blue-400">
              <Ambulance className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-white">{activeDriver.driver_name}</h1>
                <span className="rounded-md border border-slate-700 bg-[#080D18] px-2 py-0.5 font-mono text-[11px] font-bold text-blue-300">
                  {activeDriver.ambulance_id}
                </span>
                {activeDriver.verification_status === 'approved' ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300 uppercase">
                    <ShieldCheck className="h-3 w-3" /> Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300 uppercase">
                    <ShieldAlert className="h-3 w-3" /> {activeDriver.verification_status}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>{activeDriver.vehicle_number}</span>
                <span>·</span>
                <LocationSourceBadge source={activeDriver.location_source} trackingActive={activeDriver.tracking_active} />
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busyAction === 'toggle' || Boolean(activeDriver.active_emergency_id) || isPendingApproval}
            onClick={handleToggleAvailability}
            className={`inline-flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider transition disabled:opacity-60 ${
              activeDriver.availability === 'Available'
                ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'border-blue-500/50 bg-blue-500/20 text-blue-200 hover:bg-blue-500/30'
            }`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${activeDriver.availability === 'Available' ? 'bg-emerald-400 animate-pulse' : 'bg-blue-400'}`} />
            {activeDriver.availability === 'Available' ? 'Online · Available' : 'Offline · Busy'}
          </button>
        </div>

        {/* Pending Driver Approval Banner */}
        {isPendingApproval && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4 text-xs text-amber-200">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <p className="font-bold text-amber-300">Account Pending Admin Verification</p>
              <p className="mt-0.5">
                An Operations Admin must approve your driver unit before you can go Online or accept live emergency dispatches.
              </p>
            </div>
          </div>
        )}

        {assignedAccident ? (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-5 space-y-4">
              {/* Assigned incident */}
              <div className="resq-card rounded-2xl border border-red-500/45 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-black text-white">
                    {assignedAccident.emergency_id}
                  </span>
                  <SeverityBadge severity={assignedAccident.severity} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <SourceBadge source={assignedAccident.source} isSimulated={assignedAccident.is_simulated} />
                  <EmergencyStatusBadge status={assignedAccident.status} />
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[#080D18]/85 p-2.5 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Dist</div>
                    <div className="font-mono text-base font-black text-blue-400">
                      {liveDistanceKm != null ? `${liveDistanceKm.toFixed(2)}` : '—'} km
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#080D18]/85 p-2.5 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Est. ETA</div>
                    <div className="font-mono text-base font-black text-white">
                      {liveEtaMin ?? '—'} min
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#080D18]/85 p-2.5 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Impact</div>
                    <div className="font-mono text-base font-black text-red-400">
                      {assignedAccident.impact_level} g
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-300 flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-red-400" />
                    {formatCoord(assignedAccident.latitude, 5)}, {formatCoord(assignedAccident.longitude, 5)}
                  </span>
                  <a
                    href={buildDirectionsUrl(
                      assignedAccident.latitude,
                      assignedAccident.longitude,
                      activeDriver.latitude,
                      activeDriver.longitude
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-blue-500"
                  >
                    Navigate <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                {assignedAccident.nearby_hospitals?.length > 0 && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                        Nearest Hospital
                      </div>
                      <div className="truncate font-bold text-white">
                        {assignedAccident.nearby_hospitals[0].name}
                      </div>
                      <div className="font-mono text-[10px] text-emerald-200">
                        Approx. {Number(assignedAccident.nearby_hospitals[0].distance_km).toFixed(2)} km away
                      </div>
                    </div>
                    <a
                      href={assignedAccident.nearby_hospitals[0].directions_url}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-500"
                    >
                      Route ↗
                    </a>
                  </div>
                )}
              </div>

              {/* GPS sharing panel */}
              <div className="resq-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm font-bold text-white">
                    <Radio className={`h-4 w-4 ${gpsPermState === 'active' ? 'text-emerald-400 animate-pulse' : simRunning ? 'text-amber-400 animate-pulse' : 'text-slate-400'}`} />
                    GPS Sharing
                  </span>
                  <LocationSourceBadge source={activeDriver.location_source} trackingActive={gpsPermState === 'active' || simRunning} />
                </div>

                {gpsPermState === 'denied' && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-500/45 bg-red-500/15 p-3 text-xs text-red-200">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                    <span>{gpsMessage}</span>
                  </div>
                )}
                {gpsMessage && gpsPermState !== 'denied' && (
                  <p className="rounded-xl border border-slate-800 bg-[#080D18]/80 p-2.5 text-[11px] text-slate-300">
                    {gpsMessage}
                  </p>
                )}
                {lastGpsFix && gpsPermState === 'active' && (
                  <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2 font-mono text-[11px] text-emerald-300">
                    {lastGpsFix.lat.toFixed(5)}, {lastGpsFix.lng.toFixed(5)} (±{lastGpsFix.accuracy}m) · {lastGpsFix.at}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={startBrowserGps}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Real GPS
                  </button>
                  {!simRunning ? (
                    <button
                      type="button"
                      onClick={startSimulatedMovement}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Simulate Move
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => stopAllTracking(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/50 bg-red-500/20 py-2.5 text-xs font-bold text-red-200"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Stop Sim
                    </button>
                  )}
                </div>
              </div>

              {/* 6-Step Visual Progress Tracker */}
              <div className="resq-card rounded-2xl p-4 space-y-2">
                <h3 className="text-sm font-bold text-white mb-2">Emergency Lifecycle</h3>
                {RESPONSE_STEPS.map((step, idx) => {
                  const isDone = idx <= currentStepIdx
                  const isNext = idx === currentStepIdx + 1
                  return (
                    <button
                      key={step}
                      type="button"
                      disabled={idx <= currentStepIdx || busyAction === step}
                      onClick={() => handleStatusStep(step)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                        idx === currentStepIdx
                          ? 'border-blue-500 bg-blue-500/20 text-white'
                          : isDone
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                          : isNext
                          ? 'border-blue-400 bg-blue-600/25 text-white hover:bg-blue-600/40'
                          : 'border-slate-800 bg-[#080D18]/70 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${isDone ? 'bg-emerald-500 text-slate-950' : isNext ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-400'}`}>
                          {isDone ? <Check className="h-3 w-3" /> : idx + 1}
                        </span>
                        {step}
                      </span>
                      {busyAction === step ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : isNext && <span className="rounded bg-blue-500 px-2 py-0.5 text-[10px] font-bold text-white">NEXT</span>}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="xl:col-span-7 resq-card rounded-2xl p-3">
              <LiveMap
                accidents={[assignedAccident]}
                ambulances={[activeDriver]}
                hospitals={assignedAccident.nearby_hospitals || []}
                selectedAccidentId={assignedAccident.emergency_id}
                height="580px"
                fitKey={`drv-${assignedAccident.emergency_id}`}
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-5 resq-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">Incoming Alerts</h2>
                {pendingAlerts.length > 0 && (
                  <span className="rounded-full bg-red-500/25 px-2.5 py-0.5 font-mono text-xs font-bold text-red-300 animate-pulse">
                    {pendingAlerts.length}
                  </span>
                )}
              </div>

              {pendingAlerts.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-[#080D18]/50 py-14 px-4 text-center">
                  <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500/70" />
                  <p className="text-sm font-semibold text-white">
                    {isPendingApproval ? 'Verification Required' : activeDriver.availability === 'Available' ? 'Standing By' : 'Currently Busy'}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">New emergency dispatches appear here in real time.</p>
                </div>
              ) : (
                pendingAlerts.map((alert) => (
                  <div key={alert.emergency_id} className="rounded-2xl border border-red-500/50 bg-gradient-to-br from-red-500/12 to-[#080D18] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-mono text-sm font-black text-white">
                        <AlertTriangle className="h-4 w-4 text-red-400 animate-pulse" />
                        {alert.emergency_id}
                      </span>
                      <SeverityBadge severity={alert.severity} compact />
                    </div>
                    <SourceBadge source={alert.source} isSimulated={alert.is_simulated} />
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="rounded-lg bg-[#101827] p-2"><div className="text-[10px] text-slate-400">Dist</div><div className="font-mono font-bold text-blue-400">{alert.distanceKm.toFixed(2)} km</div></div>
                      <div className="rounded-lg bg-[#101827] p-2"><div className="text-[10px] text-slate-400">ETA</div><div className="font-mono font-bold text-white">{alert.etaMin} min</div></div>
                      <div className="rounded-lg bg-[#101827] p-2"><div className="text-[10px] text-slate-400">Impact</div><div className="font-mono font-bold text-red-400">{alert.impact_level} g</div></div>
                    </div>
                    <div className="text-[11px] text-slate-400">Reported {formatTimeAgo(alert.created_at)}</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busyAction === alert.emergency_id}
                        onClick={() => handleAccept(alert.emergency_id)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-extrabold uppercase text-white hover:bg-emerald-500"
                      >
                        <Check className="h-4 w-4" /> Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === alert.emergency_id}
                        onClick={() => handleReject(alert.emergency_id)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold uppercase text-slate-300 hover:border-red-500/50 hover:text-red-300"
                      >
                        <X className="h-4 w-4" /> Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="xl:col-span-7 resq-card rounded-2xl p-3">
              <LiveMap
                accidents={pendingAlerts}
                ambulances={ambulances}
                height="480px"
                fitKey={`standby-${activeDriver.ambulance_id}`}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
