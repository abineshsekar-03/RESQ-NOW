import React from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCircle2, X } from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import { SeverityBadge, SourceBadge } from './StatusBadge'
import { TERMINAL_STATUSES, formatTimeAgo } from '../services/geo'

const SEV_RANK = { CRITICAL: 0, HIGH: 1, MODERATE: 2, LOW: 3 }

export default function AlertHistoryDrawer() {
  const {
    accidents,
    alertDrawerOpen,
    setAlertDrawerOpen,
    acknowledgeEmergencyAlert,
  } = useEmergency()

  if (!alertDrawerOpen) return null

  const sorted = [...accidents].sort((a, b) => {
    if (Boolean(a.acknowledged) !== Boolean(b.acknowledged)) return a.acknowledged ? 1 : -1
    const ra = SEV_RANK[a.severity] ?? 9
    const rb = SEV_RANK[b.severity] ?? 9
    if (ra !== rb) return ra - rb
    return new Date(b.created_at) - new Date(a.created_at)
  })

  return (
    <div className="fixed inset-0 z-[1300] flex justify-end">
      <button
        type="button"
        aria-label="Close notifications"
        onClick={() => setAlertDrawerOpen(false)}
        className="flex-1 bg-black/55 backdrop-blur-xs"
      />
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-700/80 bg-[#0d1526] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-red-400" />
            <h2 className="text-sm font-bold text-white">Alert Notification History</h2>
          </div>
          <button
            type="button"
            onClick={() => setAlertDrawerOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {sorted.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-12 text-center text-xs text-slate-500">
              No alerts recorded yet.
            </div>
          ) : (
            sorted.map((a) => {
              const isActive = !TERMINAL_STATUSES.has(a.status)
              return (
                <div
                  key={a.emergency_id}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    !a.acknowledged && isActive
                      ? a.severity === 'CRITICAL'
                        ? 'border-red-500/60 bg-red-500/12'
                        : 'border-orange-500/45 bg-orange-500/10'
                      : 'border-slate-800 bg-[#080D18]/70 opacity-85'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={`/emergencies/${a.emergency_id}`}
                      onClick={() => setAlertDrawerOpen(false)}
                      className="font-mono text-xs font-bold text-white hover:text-blue-300"
                    >
                      {a.emergency_id}
                    </Link>
                    <SeverityBadge severity={a.severity} compact />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SourceBadge source={a.source} isSimulated={a.is_simulated} />
                    <span className="text-[10px] text-slate-400">{formatTimeAgo(a.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-800/70">
                    <span className="text-[11px] text-slate-300">{a.status}</span>
                    {a.acknowledged ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" /> Acknowledged
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => acknowledgeEmergencyAlert(a.emergency_id)}
                        className="rounded-md bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-500"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
