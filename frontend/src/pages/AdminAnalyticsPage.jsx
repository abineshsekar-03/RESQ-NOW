import React, { useEffect, useState } from 'react'
import { BarChart3, Info, RefreshCw } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { fetchAnalytics } from '../services/api'

const SEV_COLORS = { CRITICAL: '#ef4444', HIGH: '#f97316', MODERATE: '#f59e0b', LOW: '#3b82f6' }
const FLEET_COLORS = ['#22c55e', '#3b82f6', '#f59e0b']

const tooltipStyle = {
  backgroundColor: '#101827',
  border: '1px solid #334155',
  borderRadius: '10px',
  fontSize: '11px',
  color: '#f8fafc',
}

export default function AdminAnalyticsPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = () => {
    setLoading(true)
    fetchAnalytics()
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white">Emergency Response Analytics</h1>
          <p className="text-xs text-slate-400">
            Interactive visualizations computed live from RESQ-NOW backend API records.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#151F30] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-blue-500/50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Honest Data Provenance Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-blue-500/35 bg-blue-500/10 p-3.5 text-xs text-blue-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
        <span>
          {data?.is_demo_data
            ? 'Demo Store Active: Charts reflect live events created during this demo session. No synthetic historical outcomes are fabricated.'
            : data?.data_note || 'Computed live from database records.'}
        </span>
      </div>

      {!data ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-72 animate-pulse rounded-2xl bg-slate-800/50" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Emergencies by Day */}
          <ChartCard title="Emergencies by Day" subtitle="ESP32 hardware vs simulated test alerts">
            {data.emergencies_by_day.length === 0 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={data.emergencies_by_day}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="esp32" name="ESP32 Hardware" stackId="a" fill="#3b82f6" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="simulated" name="Simulated Test" stackId="a" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          {/* Severity Distribution */}
          <ChartCard title="Severity Distribution" subtitle="MPU6050 G-force classification">
            {data.severity_distribution.every((x) => x.value === 0) ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={data.severity_distribution.filter((x) => x.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={88}
                    paddingAngle={4}
                    label
                  >
                    {data.severity_distribution
                      .filter((x) => x.value > 0)
                      .map((entry) => (
                        <Cell key={entry.name} fill={SEV_COLORS[entry.name] || '#64748b'} />
                      ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          {/* Fleet Availability */}
          <ChartCard title="Ambulance Fleet Availability" subtitle="Real-time unit readiness">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.fleet_availability}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="value" name="Units" radius={[8, 8, 0, 0]}>
                  {data.fleet_availability.map((e, i) => (
                    <Cell key={e.name} fill={FLEET_COLORS[i % FLEET_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* Dispatch Response Time */}
          <ChartCard title="Dispatch Response Time (sec)" subtitle="Time from alert ingest to driver accept">
            {data.dispatch_times.length === 0 ? (
              <EmptyChart label="Accept an emergency to plot dispatch latency." />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={data.dispatch_times}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="emergency_id" stroke="#94a3b8" fontSize={9} tickFormatter={(v) => v.slice(-6)} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Line type="monotone" dataKey="seconds" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          {/* Completion Time */}
          <ChartCard title="Emergency Completion Time (min)" subtitle="Alert creation to Reached Hospital">
            {data.completion_times.length === 0 ? (
              <EmptyChart label="Complete an emergency response to view durations." />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={data.completion_times}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="emergency_id" stroke="#94a3b8" fontSize={9} tickFormatter={(v) => v.slice(-6)} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="minutes" name="Minutes" fill="#22c55e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          {/* Hospital Distribution */}
          <ChartCard title="Top Nearby Hospitals (OSM)" subtitle="Most frequently matched near incidents">
            {data.hospital_distribution.length === 0 ? (
              <EmptyChart label="No hospital matches recorded yet." />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={data.hospital_distribution} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" stroke="#94a3b8" fontSize={10} width={140} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" name="Matches" fill="#22c55e" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>
      )}
    </div>
  )
}

function ChartCard({ title, subtitle, children }) {
  return (
    <div className="resq-card rounded-2xl p-5">
      <div className="mb-3 flex items-center gap-2">
        <BarChart3 className="h-4 w-4 text-blue-400" />
        <div>
          <h3 className="text-sm font-bold text-white">{title}</h3>
          <p className="text-[11px] text-slate-400">{subtitle}</p>
        </div>
      </div>
      {children}
    </div>
  )
}

function EmptyChart({ label = 'No incident data yet. Trigger a Test Accident to populate charts.' }) {
  return (
    <div className="flex h-[240px] items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#080D18]/50 px-6 text-center text-xs text-slate-500">
      {label}
    </div>
  )
}
