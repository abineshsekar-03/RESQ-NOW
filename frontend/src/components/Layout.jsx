import React, { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Ambulance,
  Cpu,
  Database,
  FileWarning,
  Hospital,
  LayoutDashboard,
  Menu,
  Radio,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import TestAccidentModal from './TestAccidentModal'
import { TERMINAL_STATUSES } from '../services/geo'

const NAV_ITEMS = [
  { to: '/', label: 'Control Center', icon: LayoutDashboard, end: true },
  { to: '/driver', label: 'Ambulance Driver', icon: Ambulance },
  { to: '/emergencies', label: 'Incident Reports', icon: FileWarning },
  { to: '/hospitals', label: 'Nearby Hospitals', icon: Hospital },
  { to: '/iot', label: 'ESP32 / IoT Setup', icon: Cpu },
]

export default function Layout() {
  const {
    accidents,
    stats,
    wsStatus,
    soundEnabled,
    setSoundEnabled,
    setTestModalOpen,
    toasts,
    dismissToast,
  } = useEmergency()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const activeCount = accidents.filter((a) => !TERMINAL_STATUSES.has(a.status)).length

  const renderSidebarContent = (onNavigate) => (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-4">
        <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-red-500 to-red-700 shadow-[0_0_24px_rgba(239,68,68,0.45)]">
          <Activity className="h-5 w-5 text-white" />
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#050a14] bg-emerald-400" />
        </div>
        <div>
          <div className="flex items-center gap-1.5 text-base font-extrabold tracking-tight text-white">
            RESQ<span className="text-red-500">-NOW</span>
          </div>
          <p className="text-[10px] font-medium uppercase tracking-widest text-slate-400">
            Emergency Ops Grid
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
          Operations
        </p>
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'border border-sky-500/35 bg-gradient-to-r from-sky-500/20 to-blue-600/10 text-white shadow-[inset_2px_0_0_#38bdf8]'
                  : 'border border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
              }`
            }
          >
            <span className="flex items-center gap-3">
              <Icon className="h-4 w-4" />
              {label}
            </span>
            {to === '/emergencies' && activeCount > 0 && (
              <span className="rounded-full bg-red-500/25 px-2 py-0.5 font-mono text-[10px] font-bold text-red-300">
                {activeCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom system info card */}
      <div className="border-t border-slate-800/80 p-4 space-y-3">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-[11px] space-y-1.5">
          <div className="flex items-center justify-between text-slate-400">
            <span className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-sky-400" />
              Storage
            </span>
            <span className="font-mono font-semibold text-slate-200">
              {stats?.storage_mode === 'firestore' ? 'Firestore' : 'In-Memory Demo'}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-400">
            <span className="flex items-center gap-1.5">
              <Radio className="h-3.5 w-3.5 text-emerald-400" />
              Cooldown
            </span>
            <span className="font-mono font-semibold text-slate-200">
              {stats?.cooldown_seconds ?? 30}s / {stats?.duplicate_radius_meters ?? 150}m
            </span>
          </div>
        </div>
        <div className="text-[10px] text-slate-500 leading-relaxed">
          Prototype PoC · Demo ambulances use simulated locations until driver enables browser GPS.
        </div>
      </div>
    </div>
  )

  return (
    <div className="ops-grid-bg flex h-screen w-full overflow-hidden bg-[#050a14] text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/80 bg-[#070d1a]/95 lg:block">
        {renderSidebarContent(() => {})}
      </aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-[900] flex lg:hidden">
          <div className="w-64 bg-[#070d1a] border-r border-slate-800 shadow-2xl">
            <div className="flex justify-end p-2 border-b border-slate-800/60">
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="h-[calc(100%-48px)]">
              {renderSidebarContent(() => setSidebarOpen(false))}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            className="flex-1 bg-black/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-800/80 bg-[#070e1c]/90 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold text-white sm:text-base">
                  Emergency Response Network
                </span>
                {activeCount > 0 && (
                  <span className="hidden items-center gap-1 rounded-full border border-red-500/50 bg-red-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-red-300 sm:inline-flex">
                    <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-ping" />
                    {activeCount} Active
                  </span>
                )}
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Real-time ESP32 accident telemetry, ambulance dispatch & OpenStreetMap hospitals
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* WebSocket live badge */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                wsStatus === 'connected'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : wsStatus === 'connecting'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-red-500/40 bg-red-500/10 text-red-300'
              }`}
              title="WebSocket real-time feed status"
            >
              {wsStatus === 'connected' ? (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">LIVE</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline uppercase">{wsStatus}</span>
                </>
              )}
            </div>

            {/* Sound toggle */}
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="rounded-lg border border-slate-700/80 bg-slate-900/70 p-2 text-slate-300 hover:border-sky-500/50 hover:text-white transition"
              title={soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4 text-sky-400" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
            </button>

            {/* Test Accident Trigger */}
            <button
              type="button"
              onClick={() => setTestModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-[0_0_20px_rgba(239,68,68,0.38)] hover:bg-red-500 active:scale-[0.98] transition"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Test Accident</span>
              <span className="sm:hidden">Test</span>
            </button>
          </div>
        </header>

        {/* Scrollable route content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>

      {/* Global Test Accident Modal */}
      <TestAccidentModal />

      {/* Toast stack */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[1100] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
        {toasts.map((t) => {
          const styleMap = {
            alert: 'border-red-500/60 bg-[#1a0b10]/95 text-red-100',
            success: 'border-emerald-500/50 bg-[#071a14]/95 text-emerald-100',
            warning: 'border-amber-500/50 bg-[#1a1407]/95 text-amber-100',
            error: 'border-red-500/60 bg-[#1f0909]/95 text-red-100',
            info: 'border-sky-500/45 bg-[#081526]/95 text-sky-100',
          }
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start justify-between gap-3 rounded-xl border p-3 shadow-2xl backdrop-blur ${
                styleMap[t.type] || styleMap.info
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold">{t.title}</div>
                {t.message && <div className="mt-0.5 text-[11px] opacity-85">{t.message}</div>}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
