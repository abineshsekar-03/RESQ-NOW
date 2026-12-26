import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  Hospital,
  Maximize2,
  Search,
  Siren,
  Timer,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useEmergency } from '../context/EmergencyContext'
import LiveMap from '../components/LiveMap'
import {
  EmergencyStatusBadge,
  LocationSourceBadge,
  SeverityBadge,
  SourceBadge,
} from '../components/StatusBadge'
import { fetchAnalytics, fetchDevices } from '../services/api'
import { TERMINAL_STATUSES, formatDuration, formatTimeAgo } from '../services/geo'

const SEV_COLORS = { CRITICAL: '#ef4444', HIGH: '#f97316', MODERATE: '#f59e0b', LOW: '#3b82f6' }
const SEV_RANK = { CRITICAL: 0, HIGH: 1, MODERATE: 2, LOW: 3 }
const tooltipStyle = { backgroundColor: '#101827', border: '1px solid #334155', borderRadius: '10px', fontSize: '11px' }

export default function AdminDashboard() {
  const { accidents, ambulances, stats, setTestModalOpen, acknowledgeEmergencyAlert } = useEmergency()
  const [selectedId, setSelectedId] = useState(null)
  const [analytics, setAnalytics] = useState(null)
  const [devices, setDevices] = useState([])

  // Command Queue Filters
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [dateFilter, setDateFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    fetchAnalytics().then(setAnalytics).catch(() => {})
    fetchDevices().then(setDevices).catch(() => {})
  }, [accidents.length, ambulances.length])

  const activeAccidents = useMemo(
    () => accidents.filter((a) => !TERMINAL_STATUSES.has(a.status)),
    [accidents]
  )

  const criticalActive = activeAccidents.filter((a) => a.severity === 'CRITICAL')
  const availCount = ambulances.filter((a) => a.availability === 'Available').length
  const busyCount = ambulances.filter((a) => a.availability === 'Busy').length
  const completedCount = accidents.filter((a) => a.status === 'Reached Hospital').length

  const filteredQueue = useMemo(() => {
    return accidents
      .filter((a) => {
        if (severityFilter !== 'ALL' && a.severity !== severityFilter) return false
        if (dateFilter && !(a.created_at || '').startsWith(dateFilter)) return false
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase()
          const hay = `${a.emergency_id} ${a.assigned_ambulance_id || ''} ${a.assigned_driver_name || ''} ${a.location_label || ''}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        const activeA = !TERMINAL_STATUSES.has(a.status) ? 0 : 1
        const activeB = !TERMINAL_STATUSES.has(b.status) ? 0 : 1
        if (activeA !== activeB) return activeA - activeB
        const ra = SEV_RANK[a.severity] ?? 9
        const rb = SEV_RANK[b.severity] ?? 9
        if (ra !== rb) return ra - rb
        return new Date(b.created_at) - new Date(a.created_at)
      })
  }, [accidents, severityFilter, dateFilter, searchQuery])

  const selectedAccident = useMemo(() => {
    if (selectedId) return accidents.find((a) => a.emergency_id === selectedId) || null
    return activeAccidents[0] || accidents[0] || null
  }, [selectedId, accidents, activeAccidents])

  const exportCsv = () => {
    const header = ['Emergency ID', 'Severity', 'Source', 'Status', 'Impact (g)', 'Latitude', 'Longitude', 'Assigned Ambulance', 'Driver', 'Acknowledged', 'Created At']
    const rows = filteredQueue.map((a) => [
      a.emergency_id,
      a.severity,
      a.is_simulated ? 'Simulated Test' : 'Real Sensor',
      a.status,
      a.impact_level,
      a.latitude,
      a.longitude,
      a.assigned_ambulance_id || '',
      a.assigned_driver_name || '',
      a.acknowledged ? 'Yes' : 'No',
      a.created_at,
    ])
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `resq-now-incidents-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  // 8 KPI cards matching Level 5 spec
  const kpis = [
    { label: 'Total Emergencies', value: stats?.total_accidents ?? accidents.length, icon: Activity, tone: 'text-blue-400 border-blue-500/30 bg-blue-500/12' },
    { label: 'Active Emergencies', value: activeAccidents.length, icon: AlertTriangle, tone: activeAccidents.length > 0 ? 'text-orange-400 border-orange-500/40 bg-orange-500/15' : 'text-slate-400 border-slate-700 bg-slate-800/60' },
    { label: 'Critical Alerts', value: criticalActive.length, icon: Siren, tone: criticalActive.length > 0 ? 'text-red-400 border-red-500/55 bg-red-500/20' : 'text-slate-400 border-slate-700 bg-slate-800/60', pulse: criticalActive.length > 0 },
    { label: 'Available Units', value: availCount, icon: Ambulance, tone: 'text-emerald-400 border-emerald-500/35 bg-emerald-500/12' },
    { label: 'Busy Units', value: busyCount, icon: Clock, tone: 'text-cyan-400 border-cyan-500/35 bg-cyan-500/12' },
    { label: 'Completed', value: completedCount, icon: CheckCircle2, tone: 'text-emerald-400 border-emerald-500/35 bg-emerald-500/12' },
    { label: 'Avg Dispatch', value: stats?.avg_acceptance_seconds != null ? formatDuration(stats.avg_acceptance_seconds) : '—', icon: Timer, tone: 'text-amber-400 border-amber-500/35 bg-amber-500/12' },
    { label: 'Avg Response', value: stats?.avg_total_response_seconds != null ? formatDuration(stats.avg_total_response_seconds) : '—', icon: Timer, tone: 'text-indigo-400 border-indigo-500/35 bg-indigo-500/12' },
  ]

  const sevData = (analytics?.severity_distribution || []).filter((d) => d.value > 0)
  const timelineItems = useMemo(() => {
    const entries = []
    accidents.slice(0, 12).forEach((acc) => {
      ;(acc.status_history || []).forEach((h) => entries.push({ ...h, emergency_id: acc.emergency_id }))
    })
    return entries.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 8)
  }, [accidents])

  const knownHospitals = selectedAccident?.nearby_hospitals || []

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white sm:text-2xl">
            Emergency Operations Overview
          </h1>
          <p className="text-xs text-slate-400">
            Live multi-agency command view powered by real backend data and OpenStreetMap.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#151F30] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-blue-500/50 transition"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" /> Export CSV
          </button>
          <Link
            to="/admin/map"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-500 transition"
          >
            <Maximize2 className="h-3.5 w-3.5" /> Fullscreen Map
          </Link>
        </div>
      </div>

      {/* 8 KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        {kpis.map(({ label, value, icon: Icon, tone, pulse }) => (
          <div key={label} className="resq-card rounded-2xl p-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-400">
                {label}
              </span>
              <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${tone}`}>
                <Icon className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <span className="font-mono text-xl font-black text-white">{value}</span>
              {pulse && <span className="h-2 w-2 rounded-full bg-red-500 animate-ping" />}
            </div>
          </div>
        ))}
      </div>

      {/* Map + Priority Command Queue */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7 resq-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-white">Live OpenStreetMap Operations View</h2>
              <p className="text-[11px] text-slate-400">
                Select any emergency from the queue to focus map & road route.
              </p>
            </div>
            {selectedAccident && (
              <Link to={`/emergencies/${selectedAccident.emergency_id}`} className="text-xs font-semibold text-blue-400 hover:underline">
                Full Report →
              </Link>
            )}
          </div>
          <LiveMap
            accidents={accidents}
            ambulances={ambulances}
            hospitals={knownHospitals}
            selectedAccidentId={selectedAccident?.emergency_id}
            onSelectAccident={(acc) => setSelectedId(acc.emergency_id)}
            height="430px"
            fitKey={selectedAccident?.emergency_id || 'ops'}
          />
        </div>

        {/* Filterable Priority-Sorted Command Queue */}
        <div className="xl:col-span-5 resq-card flex flex-col rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              Emergency Command Queue ({filteredQueue.length})
            </h2>
          </div>

          <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="relative sm:col-span-1">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ID / Unit..."
                className="w-full rounded-lg border border-slate-700 bg-[#080D18] py-1.5 pl-8 pr-2 text-[11px] text-white"
              />
            </div>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080D18] px-2 py-1.5 text-[11px] text-white"
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MODERATE">Moderate</option>
              <option value="LOW">Low</option>
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080D18] px-2 py-1.5 text-[11px] text-white"
            />
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto pr-1 max-h-[340px]">
            {filteredQueue.length === 0 ? (
              <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#080D18]/40 text-center text-xs text-slate-500">
                <p>No matching emergencies.</p>
                <button
                  type="button"
                  onClick={() => setTestModalOpen(true)}
                  className="mt-2.5 rounded-lg bg-red-600/25 border border-red-500/45 px-3 py-1 text-[11px] font-bold text-red-200 hover:bg-red-600/35"
                >
                  Trigger Test Alert
                </button>
              </div>
            ) : (
              filteredQueue.map((a) => {
                const isSel = selectedAccident?.emergency_id === a.emergency_id
                return (
                  <div
                    key={a.emergency_id}
                    onClick={() => setSelectedId(a.emergency_id)}
                    className={`cursor-pointer rounded-xl border p-3 transition ${
                      isSel
                        ? 'border-blue-500 bg-blue-500/12'
                        : 'border-slate-800 bg-[#080D18]/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-white">{a.emergency_id}</span>
                      <SeverityBadge severity={a.severity} compact />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <SourceBadge source={a.source} isSimulated={a.is_simulated} />
                      <EmergencyStatusBadge status={a.status} />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="font-mono">
                        {a.assigned_ambulance_id ? `Unit: ${a.assigned_ambulance_id}` : 'Awaiting dispatch'}
                      </span>
                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        {!a.acknowledged && !TERMINAL_STATUSES.has(a.status) && (
                          <button
                            type="button"
                            onClick={() => acknowledgeEmergencyAlert(a.emergency_id)}
                            className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500"
                          >
                            Ack
                          </button>
                        )}
                        <Link to={`/emergencies/${a.emergency_id}`} className="font-bold text-blue-400 hover:underline">
                          Report →
                        </Link>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Analytics Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="resq-card rounded-2xl p-4">
          <h3 className="mb-2 text-sm font-bold text-white">Severity Distribution</h3>
          {sevData.length === 0 ? (
            <EmptyMini text="No incidents yet." />
          ) : (
            <ResponsiveContainer width="100%" height={190}>
              <PieChart>
                <Pie data={sevData} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68} paddingAngle={3}>
                  {sevData.map((e) => <Cell key={e.name} fill={SEV_COLORS[e.name] || '#64748b'} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="resq-card rounded-2xl p-4">
          <h3 className="mb-2 text-sm font-bold text-white">Dispatch Performance (s)</h3>
          {(analytics?.dispatch_times || []).length === 0 ? (
            <EmptyMini text="Accept an incident to track dispatch speed." />
          ) : (
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={analytics.dispatch_times}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="emergency_id" stroke="#94a3b8" fontSize={9} tickFormatter={(v) => v.slice(-5)} />
                <YAxis stroke="#94a3b8" fontSize={10} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="seconds" fill="#3b82f6" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="resq-card rounded-2xl p-4">
          <h3 className="mb-2 text-sm font-bold text-white">Response Time Trend (min)</h3>
          {(analytics?.completion_times || []).length === 0 ? (
            <EmptyMini text="Complete an incident to see response trend." />
          ) : (
            <ResponsiveContainer width="100%" height={190}>
              <LineChart data={analytics.completion_times}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="emergency_id" stroke="#94a3b8" fontSize={9} tickFormatter={(v) => v.slice(-5)} />
                <YAxis stroke="#94a3b8" fontSize={10} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line type="monotone" dataKey="minutes" stroke="#22c55e" strokeWidth={2.5} dot={{ r: 3.5 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Fleet + Timeline + Devices + Hospital Summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-4 resq-card rounded-2xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Fleet Monitoring</h3>
            <Link to="/admin/fleet" className="text-[11px] font-semibold text-blue-400 hover:underline">Manage →</Link>
          </div>
          <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
            {ambulances.map((a) => (
              <div key={a.ambulance_id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#080D18]/70 p-2.5 text-xs">
                <div>
                  <div className="font-mono font-bold text-white">{a.ambulance_id} · {a.driver_name}</div>
                  <div className="mt-0.5"><LocationSourceBadge source={a.location_source} trackingActive={a.tracking_active} /></div>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${a.availability === 'Available' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-blue-500/20 text-blue-300'}`}>
                  {a.availability}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 resq-card rounded-2xl p-4">
          <h3 className="mb-3 text-sm font-bold text-white">Recent Activity</h3>
          {timelineItems.length === 0 ? (
            <EmptyMini text="No activity recorded yet." />
          ) : (
            <div className="space-y-2.5 border-l border-slate-800 pl-3 max-h-[250px] overflow-y-auto pr-1">
              {timelineItems.map((it, idx) => (
                <div key={`${it.emergency_id}-${idx}`} className="relative text-[11px]">
                  <span className="absolute -left-[17px] top-1 h-2 w-2 rounded-full bg-blue-500" />
                  <div className="flex justify-between gap-2">
                    <span className="font-bold text-white truncate">{it.status}</span>
                    <span className="text-[10px] text-slate-500 shrink-0">{formatTimeAgo(it.timestamp)}</span>
                  </div>
                  <div className="font-mono text-[10px] text-blue-300">{it.emergency_id}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="resq-card rounded-2xl p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Cpu className="h-4 w-4 text-cyan-400" /> Device Connectivity
              </h3>
              <Link to="/admin/devices" className="text-[11px] font-semibold text-blue-400 hover:underline">Open →</Link>
            </div>
            {devices.length === 0 ? (
              <p className="text-xs text-slate-500">No sensor signals received yet.</p>
            ) : (
              <div className="space-y-1.5">
                {devices.slice(0, 3).map((d) => (
                  <div key={d.device_id} className="flex items-center justify-between text-[11px]">
                    <span className="font-mono text-slate-200 truncate">{d.device_id}</span>
                    <span className={`text-[10px] font-bold uppercase ${d.status === 'online_recent' ? 'text-emerald-400' : d.status === 'simulated' ? 'text-amber-300' : 'text-slate-400'}`}>
                      {d.status === 'online_recent' ? 'Active' : d.status === 'simulated' ? 'Simulated' : 'Standby'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="resq-card rounded-2xl p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Hospital className="h-4 w-4 text-emerald-400" /> Hospital Network
              </h3>
              <Link to="/admin/hospitals" className="text-[11px] font-semibold text-blue-400 hover:underline">Explore →</Link>
            </div>
            <p className="text-xs text-slate-300">
              {knownHospitals.length > 0
                ? `${knownHospitals.length} nearby hospital(s) matched for ${selectedAccident?.emergency_id}.`
                : 'Select an active incident to view nearby hospitals.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function EmptyMini({ text }) {
  return (
    <div className="flex h-[170px] items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#080D18]/40 px-4 text-center text-xs text-slate-500">
      {text}
    </div>
  )
}
