import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Cpu, FlaskConical, Search, Trash2 } from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import {
  EmergencyStatusBadge,
  SeverityBadge,
  SourceBadge,
  VerificationBadge,
} from '../components/StatusBadge'
import { deleteAccident } from '../services/api'
import { TERMINAL_STATUSES, formatCoord, formatDateTime } from '../services/geo'

export default function EmergenciesList() {
  const { accidents, setTestModalOpen, refreshAll, pushToast } = useEmergency()
  const [filter, setFilter] = useState('all') // all | active | esp32 | manual | false_alarm
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    return accidents.filter((a) => {
      if (filter === 'active' && TERMINAL_STATUSES.has(a.status)) return false
      if (filter === 'esp32' && a.is_simulated) return false
      if (filter === 'manual' && !a.is_simulated) return false
      if (filter === 'false_alarm' && a.status !== 'False Alarm') return false
      if (query.trim()) {
        const q = query.trim().toLowerCase()
        const hay = `${a.emergency_id} ${a.device_id} ${a.status} ${a.assigned_driver_name || ''} ${a.location_label || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [accidents, filter, query])

  const handleDelete = async (id) => {
    try {
      await deleteAccident(id)
      await refreshAll()
      pushToast({ type: 'info', title: 'Record Removed', message: `Deleted ${id}.` })
    } catch {
      pushToast({ type: 'error', title: 'Delete Failed', message: `Could not delete ${id}.` })
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white">Emergency & Accident Reports</h1>
          <p className="text-xs text-slate-400">
            Search, filter, and inspect every reported ESP32 sensor event and Manual Test simulation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTestModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold uppercase text-white hover:bg-red-500 transition"
        >
          <AlertTriangle className="h-3.5 w-3.5" /> Test Accident
        </button>
      </div>

      {/* Filters */}
      <div className="ops-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ['all', 'All'],
            ['active', 'Active'],
            ['esp32', 'ESP32 Hardware'],
            ['manual', 'Manual Test'],
            ['false_alarm', 'False Alarms'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === key
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID, device, driver..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950/80 py-1.5 pl-8 pr-3 text-xs text-white focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="ops-panel rounded-2xl p-10 text-center text-xs text-slate-400">
          No emergency records match the current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((acc) => (
            <div
              key={acc.emergency_id}
              className="ops-panel flex flex-col justify-between rounded-2xl p-4 hover:border-sky-500/45 transition"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/emergencies/${acc.emergency_id}`}
                    className="font-mono text-sm font-extrabold text-white hover:text-sky-300"
                  >
                    {acc.emergency_id}
                  </Link>
                  <SeverityBadge severity={acc.severity} compact />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <SourceBadge source={acc.source} isSimulated={acc.is_simulated} />
                  <VerificationBadge state={acc.verification_state} />
                </div>

                <div className="mt-3 space-y-1 text-[11px] text-slate-400">
                  <div className="flex items-center justify-between">
                    <span>Impact</span>
                    <span className="font-mono font-bold text-slate-200">
                      {Number(acc.impact_level).toFixed(1)} g
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Coordinates</span>
                    <span className="font-mono text-slate-200">
                      {formatCoord(acc.latitude, 4)}, {formatCoord(acc.longitude, 4)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Device</span>
                    <span className="inline-flex items-center gap-1 font-mono text-slate-200">
                      {acc.is_simulated ? (
                        <FlaskConical className="h-3 w-3 text-amber-400" />
                      ) : (
                        <Cpu className="h-3 w-3 text-cyan-400" />
                      )}
                      {acc.device_id}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Reported</span>
                    <span className="text-slate-300">{formatDateTime(acc.timestamp)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Assigned Unit</span>
                    <span className="font-mono text-sky-300">
                      {acc.assigned_ambulance_id || 'Unassigned'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
                <EmergencyStatusBadge status={acc.status} />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDelete(acc.emergency_id)}
                    title="Delete record"
                    className="rounded-md p-1 text-slate-500 hover:bg-red-500/15 hover:text-red-400 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <Link
                    to={`/emergencies/${acc.emergency_id}`}
                    className="rounded-lg bg-sky-600/20 border border-sky-500/40 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-600/35 hover:text-white transition"
                  >
                    Open Report →
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
