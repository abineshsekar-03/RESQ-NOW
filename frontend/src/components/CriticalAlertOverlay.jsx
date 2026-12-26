import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import { startCriticalSiren, stopCriticalSiren } from '../services/sound'
import { formatCoord, formatDateTime } from '../services/geo'

/**
 * Full-screen high-priority emergency alert overlay for unacknowledged CRITICAL alerts.
 * Remains persistent until explicitly acknowledged by the Operations Commander.
 * Automatically updates dispatch status in real time when an ambulance accepts.
 */
export default function CriticalAlertOverlay() {
  const {
    unacknowledgedCritical,
    ambulances,
    soundEnabled,
    setSoundEnabled,
    acknowledgeEmergencyAlert,
  } = useEmergency()
  const navigate = useNavigate()
  const [ackBusy, setAckBusy] = useState(false)

  const currentAlert = unacknowledgedCritical[0] || null
  const availableCount = ambulances.filter((a) => a.availability === 'Available').length

  useEffect(() => {
    if (currentAlert && soundEnabled) {
      startCriticalSiren(currentAlert.emergency_id)
    } else {
      stopCriticalSiren()
    }
    return () => stopCriticalSiren()
  }, [currentAlert, soundEnabled])

  if (!currentAlert) return null

  const handleAcknowledge = async () => {
    setAckBusy(true)
    try {
      await acknowledgeEmergencyAlert(currentAlert.emergency_id)
    } finally {
      setAckBusy(false)
    }
  }

  const handleViewIncident = () => {
    stopCriticalSiren()
    navigate(`/emergencies/${currentAlert.emergency_id}`)
  }

  const isAssigned = Boolean(currentAlert.assigned_ambulance_id)

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Critical Emergency Alert"
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-[#180306]/92 p-4 backdrop-blur-md"
    >
      {/* Pulsing perimeter glow */}
      <div className="pointer-events-none fixed inset-0 border-[6px] border-red-500/80 animate-pulse shadow-[inset_0_0_120px_rgba(239,68,68,0.55)]" />

      <div className="relative w-full max-w-2xl overflow-hidden rounded-3xl border-2 border-red-500 bg-[#14070a] shadow-[0_0_90px_rgba(239,68,68,0.55)]">
        {/* Top siren strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-red-600 px-6 py-3 text-white">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-3.5 w-3.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-90" />
              <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-white" />
            </span>
            <span className="text-xs font-black tracking-[0.2em] uppercase">
              Critical Emergency Alert
              {unacknowledgedCritical.length > 1
                ? ` (${unacknowledgedCritical.length} Pending)`
                : ''}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black/30 px-3 py-1 text-[11px] font-bold hover:bg-black/45 transition"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="h-3.5 w-3.5" /> Mute Siren
              </>
            ) : (
              <>
                <VolumeX className="h-3.5 w-3.5" /> Enable Siren
              </>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-7 w-7 text-red-400 animate-pulse" />
                <span className="font-mono text-2xl sm:text-3xl font-black tracking-tight text-white">
                  {currentAlert.emergency_id}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-red-400/70 bg-red-500/25 px-3 py-0.5 text-[11px] font-black uppercase tracking-wider text-red-200">
                  {currentAlert.severity} PRIORITY
                </span>
                <span
                  className={`rounded-full border px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                    currentAlert.is_simulated
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                      : 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                  }`}
                >
                  {currentAlert.is_simulated ? 'Simulated Test' : 'Real Hardware Alert'}
                </span>
              </div>
            </div>

            <div className="text-right">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Impact Severity
              </div>
              <div className="font-mono text-3xl font-black text-red-400">
                {Number(currentAlert.impact_level).toFixed(1)} g
              </div>
            </div>
          </div>

          {/* Info grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-red-500/25 bg-black/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <MapPin className="h-3.5 w-3.5 text-red-400" /> Accident Location
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-white">
                {formatCoord(currentAlert.latitude, 5)}, {formatCoord(currentAlert.longitude, 5)}
              </div>
              {currentAlert.location_label && (
                <div className="mt-0.5 text-xs text-slate-300 truncate">
                  {currentAlert.location_label}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-red-500/25 bg-black/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <Clock className="h-3.5 w-3.5 text-red-400" /> Alert Timestamp
              </div>
              <div className="mt-1 text-sm font-bold text-white">
                {formatDateTime(currentAlert.timestamp)}
              </div>
              <div className="mt-0.5 text-xs text-slate-400">
                {availableCount} ambulance(s) currently available
              </div>
            </div>
          </div>

          {/* Live dispatch status */}
          <div
            className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${
              isAssigned
                ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-200'
                : 'border-amber-500/45 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="flex items-center gap-3">
              <Ambulance className={`h-6 w-6 ${isAssigned ? 'text-emerald-400' : 'text-amber-400 animate-bounce'}`} />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                  Live Dispatch Status
                </div>
                <div className="text-sm font-bold text-white">
                  {isAssigned
                    ? `Accepted by ${currentAlert.assigned_driver_name} (${currentAlert.assigned_ambulance_id}) · ${currentAlert.status}`
                    : `Awaiting first ambulance acceptance (${availableCount} notified)`}
                </div>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={ackBusy}
              onClick={handleAcknowledge}
              className="flex flex-1 min-w-[180px] items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-black uppercase tracking-wider text-white shadow-[0_0_24px_rgba(34,197,94,0.4)] hover:bg-emerald-500 disabled:opacity-60 transition"
            >
              <CheckCircle2 className="h-5 w-5" />
              {ackBusy ? 'Acknowledging...' : 'Acknowledge Alert'}
            </button>
            <button
              type="button"
              onClick={handleViewIncident}
              className="flex flex-1 min-w-[180px] items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 py-3.5 text-sm font-bold uppercase tracking-wider text-white hover:bg-white/20 transition"
            >
              <ExternalLink className="h-4 w-4" />
              View Incident
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
