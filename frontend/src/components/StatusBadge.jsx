import React from 'react'
import { Activity, FlaskConical, MapPin, Navigation, Radio, ShieldCheck, ShieldAlert } from 'lucide-react'

export function SeverityBadge({ severity, compact = false }) {
  const styles = {
    CRITICAL: 'bg-red-500/20 text-red-300 border-red-500/55 shadow-[0_0_12px_rgba(239,68,68,0.2)]',
    HIGH: 'bg-orange-500/20 text-orange-300 border-orange-500/45',
    MODERATE: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    LOW: 'bg-blue-500/15 text-blue-300 border-blue-500/40',
  }
  const cls = styles[severity] || styles.LOW
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-bold tracking-wide uppercase ${cls} ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          severity === 'CRITICAL'
            ? 'bg-red-400 animate-pulse'
            : severity === 'HIGH'
            ? 'bg-orange-400'
            : severity === 'MODERATE'
            ? 'bg-amber-400'
            : 'bg-blue-400'
        }`}
      />
      {severity || 'UNKNOWN'}
    </span>
  )
}

export function SourceBadge({ source, isSimulated }) {
  if (isSimulated || source === 'Manual Test') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
        <FlaskConical className="h-3 w-3" />
        Simulated Test
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/45 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
      <Activity className="h-3 w-3" />
      Real Sensor Alert
    </span>
  )
}

export function EmergencyStatusBadge({ status }) {
  const styles = {
    'Alert Received': 'bg-red-500/20 text-red-300 border-red-500/45',
    Accepted: 'bg-blue-500/20 text-blue-300 border-blue-500/45',
    'En Route': 'bg-sky-500/20 text-sky-300 border-sky-500/45',
    'Arrived at Accident Location': 'bg-indigo-500/20 text-indigo-300 border-indigo-500/45',
    'Patient Picked Up': 'bg-violet-500/20 text-violet-300 border-violet-500/45',
    'Reached Hospital': 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45',
    'False Alarm': 'bg-slate-600/25 text-slate-300 border-slate-500/45',
    Cancelled: 'bg-slate-600/25 text-slate-300 border-slate-500/45',
  }
  const cls = styles[status] || 'bg-slate-700/40 text-slate-300 border-slate-600'
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${cls}`}>
      {status}
    </span>
  )
}

export function LocationSourceBadge({ source, trackingActive }) {
  if (source === 'browser_gps') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
        <Navigation className={`h-3 w-3 ${trackingActive ? 'animate-pulse' : ''}`} />
        {trackingActive ? 'Live GPS' : 'Real GPS'}
      </span>
    )
  }
  if (source === 'device_gps') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/45 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
        <Radio className="h-3 w-3" />
        Device GPS
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
      <MapPin className="h-3 w-3" />
      {trackingActive ? 'Simulated Movement' : 'Simulated Position'}
    </span>
  )
}

export function VerificationBadge({ state }) {
  if (state === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
        <ShieldCheck className="h-3 w-3" />
        Verified
      </span>
    )
  }
  if (state === 'false_alarm') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-500/40 bg-slate-700/35 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
        <ShieldAlert className="h-3 w-3" />
        False Alarm
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
      Pending Verify
    </span>
  )
}
