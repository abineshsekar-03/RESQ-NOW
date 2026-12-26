import React, { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Ambulance,
  BarChart3,
  Bell,
  Clock,
  Cpu,
  History,
  Hospital,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Settings,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import BrandLogo from './BrandLogo'
import TestAccidentModal from './TestAccidentModal'
import CriticalAlertOverlay from './CriticalAlertOverlay'
import AlertHistoryDrawer from './AlertHistoryDrawer'
import { useEmergency } from '../context/EmergencyContext'
import { useAuth } from '../context/AuthContext'
import { TERMINAL_STATUSES } from '../services/geo'

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/map', label: 'Live Emergency Map', icon: Map },
  { to: '/admin/emergencies', label: 'Active Emergencies', icon: Activity },
  { to: '/admin/fleet', label: 'Ambulance Fleet', icon: Ambulance },
  { to: '/admin/hospitals', label: 'Hospital Network', icon: Hospital },
  { to: '/admin/history', label: 'Incident History', icon: History },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/admin/devices', label: 'Device Management', icon: Cpu },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
]

export default function AdminLayout() {
  const {
    accidents,
    stats,
    wsStatus,
    soundEnabled,
    setSoundEnabled,
    setTestModalOpen,
    setAlertDrawerOpen,
    unacknowledgedCount,
    toasts,
    dismissToast,
  } = useEmergency()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [clockText, setClockText] = useState(() => new Date().toLocaleString([], { weekday: 'short', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }))

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(
        new Date().toLocaleString([], {
          weekday: 'short',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      )
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  const activeCount = accidents.filter((a) => !TERMINAL_STATUSES.has(a.status)).length

  const handleLogout = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  const renderSidebar = (onNav) => (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-800/80 px-5 py-4">
        <BrandLogo size="sm" subtitle="Command Center" />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          Operations
        </div>
        {ADMIN_NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNav}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                isActive
                  ? 'border border-blue-500/40 bg-gradient-to-r from-blue-600/20 to-blue-500/5 text-white shadow-[inset_3px_0_0_#3b82f6]'
                  : 'border border-transparent text-slate-400 hover:bg-slate-800/55 hover:text-slate-100'
              }`
            }
          >
            <span className="flex items-center gap-3">
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </span>
            {to === '/admin/emergencies' && activeCount > 0 && (
              <span className="rounded-full bg-red-500/25 px-2 py-0.5 font-mono text-[10px] font-bold text-red-300">
                {activeCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-800/80 p-4 space-y-2.5">
        <div className="rounded-xl border border-slate-800 bg-[#080D18]/80 p-3 text-[10px] space-y-1 text-slate-400">
          <div className="flex justify-between">
            <span>Status</span>
            <span className="font-semibold text-emerald-400">Operational</span>
          </div>
          <div className="flex justify-between">
            <span>Data Store</span>
            <span className="font-mono font-bold text-slate-200">
              {stats?.storage_mode === 'firestore' ? 'Cloud DB' : 'Demo Mode'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/70 py-2 text-xs font-semibold text-slate-300 hover:border-red-500/50 hover:text-red-300 transition"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>
    </div>
  )

  return (
    <div className="ops-grid-bg flex h-screen w-full overflow-hidden bg-[#080D18] text-slate-100">
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/80 bg-[#0b1220]/95 lg:block">
        {renderSidebar(() => {})}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-[950] flex lg:hidden">
          <div className="w-64 border-r border-slate-800 bg-[#0b1220] shadow-2xl">
            <div className="flex justify-end border-b border-slate-800 p-2">
              <button type="button" onClick={() => setSidebarOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="h-[calc(100%-48px)]">{renderSidebar(() => setSidebarOpen(false))}</div>
          </div>
          <button type="button" aria-label="Close sidebar" className="flex-1 bg-black/65" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-800/80 bg-[#101827]/95 px-4 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setSidebarOpen(true)} className="rounded-lg border border-slate-700 p-2 text-slate-300 lg:hidden">
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold text-white sm:text-base">
                  Command Center
                </span>
                {activeCount > 0 ? (
                  <span className="hidden items-center gap-1 rounded-full border border-red-500/45 bg-red-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-red-300 sm:inline-flex">
                    <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-ping" />
                    {activeCount} Active
                  </span>
                ) : (
                  <span className="hidden items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300 sm:inline-flex">
                    System Clear
                  </span>
                )}
              </div>
              <div className="hidden items-center gap-1.5 text-[10px] font-mono text-slate-400 sm:flex">
                <Clock className="h-3 w-3 text-slate-500" />
                {clockText}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${
                wsStatus === 'connected'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
              title="Live event stream status"
            >
              {wsStatus === 'connected' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              <span className="hidden sm:inline">{wsStatus === 'connected' ? 'Live' : 'Reconnecting'}</span>
            </div>

            {/* Alert History Drawer Trigger */}
            <button
              type="button"
              onClick={() => setAlertDrawerOpen(true)}
              className="relative rounded-lg border border-slate-700/80 bg-[#080D18]/75 p-2 text-slate-200 hover:border-blue-500/50 hover:text-white"
              title="Alert notification history"
            >
              <Bell className="h-4 w-4" />
              {unacknowledgedCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white animate-pulse">
                  {unacknowledgedCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="rounded-lg border border-slate-700/80 bg-[#080D18]/75 p-2 text-slate-300 hover:text-white"
              title={soundEnabled ? 'Mute emergency siren' : 'Enable emergency siren'}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4 text-blue-400" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
            </button>

            <button
              type="button"
              onClick={() => setTestModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-white shadow-[0_0_18px_rgba(239,68,68,0.35)] hover:bg-red-500 transition"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Test Alert</span>
              <span className="sm:hidden">Test</span>
            </button>

            <div className="hidden items-center gap-2 rounded-xl border border-slate-700/70 bg-[#080D18]/75 px-2.5 py-1.5 md:flex">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-[11px] font-bold text-white">
                {(user?.full_name || 'A').slice(0, 1).toUpperCase()}
              </div>
              <div className="leading-tight">
                <div className="text-[11px] font-bold text-white max-w-[110px] truncate">
                  {user?.full_name || 'Commander'}
                </div>
                <div className="text-[9px] font-semibold uppercase text-blue-400">
                  {user?.role || 'ADMIN'}
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>

      {/* Persistent Full-Screen Critical Emergency Alert Overlay */}
      <CriticalAlertOverlay />
      <AlertHistoryDrawer />
      <TestAccidentModal />

      {/* Toast stack */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[1200] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
        {toasts.map((t) => {
          const map = {
            alert: 'border-red-500/70 bg-[#1a0b10]/95 text-red-100',
            success: 'border-emerald-500/50 bg-[#071a14]/95 text-emerald-100',
            warning: 'border-amber-500/50 bg-[#1a1407]/95 text-amber-100',
            error: 'border-red-500/60 bg-[#1f0909]/95 text-red-100',
            info: 'border-blue-500/45 bg-[#081526]/95 text-blue-100',
          }
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start justify-between gap-3 rounded-xl border p-3 shadow-2xl backdrop-blur ${map[t.type] || map.info}`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold">{t.title}</div>
                {t.message && <div className="mt-0.5 text-[11px] opacity-85">{t.message}</div>}
              </div>
              <button type="button" onClick={() => dismissToast(t.id)} className="shrink-0 opacity-70 hover:opacity-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
