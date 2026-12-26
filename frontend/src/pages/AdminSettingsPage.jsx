import React, { useEffect, useState } from 'react'
import { Database, Lock, Radio, Server, ShieldCheck } from 'lucide-react'
import { fetchHealth } from '../services/api'
import { useAuth } from '../context/AuthContext'

export default function AdminSettingsPage() {
  const { user } = useAuth()
  const [health, setHealth] = useState(null)

  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => {})
  }, [])

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-extrabold text-white">Platform Settings & Security</h1>
        <p className="text-xs text-slate-400">
          Inspect runtime configuration, storage adapter, deduplication cooldowns, and RBAC status.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="resq-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-blue-400">
            <Server className="h-4 w-4" />
            <h2 className="text-sm font-bold text-white">Backend Runtime</h2>
          </div>
          <div className="space-y-2 text-xs">
            <Row label="API Version" value={health?.version || '2.0.0'} />
            <Row label="Status" value={health?.status === 'ok' ? 'Operational' : 'Checking...'} accent="text-emerald-400" />
            <Row label="Demo Mode" value={health?.demo_mode ? 'Enabled' : 'Disabled (Production)'} accent={health?.demo_mode ? 'text-amber-300' : 'text-emerald-400'} />
            <Row label="WebSocket Clients" value={String(health?.ws_clients ?? '—')} />
          </div>
        </div>

        <div className="resq-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-400">
            <Database className="h-4 w-4" />
            <h2 className="text-sm font-bold text-white">Storage & Deduplication</h2>
          </div>
          <div className="space-y-2 text-xs">
            <Row label="Storage Engine" value={health?.storage_mode === 'firestore' ? 'Firebase Firestore' : 'In-Memory Demo Store'} />
            <Row label="Cooldown Window" value={`${health?.cooldown_seconds ?? 30} seconds`} />
            <Row label="Duplicate Radius" value={`${health?.duplicate_radius_meters ?? 150} meters`} />
            <Row label="Hospital Provider" value="OpenStreetMap Overpass API" />
          </div>
        </div>

        <div className="resq-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-cyan-400">
            <Lock className="h-4 w-4" />
            <h2 className="text-sm font-bold text-white">Authentication & RBAC</h2>
          </div>
          <div className="space-y-2 text-xs">
            <Row label="Token Standard" value="JWT (HS256) + Refresh Rotation" />
            <Row label="Password Hashing" value="PBKDF2-SHA256 (120k iter)" />
            <Row label="Public Admin Signup" value="Blocked (HTTP 403)" accent="text-emerald-400" />
            <Row label="Driver Approval Gate" value="Admin Verification Required" />
          </div>
        </div>

        <div className="resq-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-400">
            <ShieldCheck className="h-4 w-4" />
            <h2 className="text-sm font-bold text-white">Current Session</h2>
          </div>
          <div className="space-y-2 text-xs">
            <Row label="User" value={user?.full_name || '—'} />
            <Row label="Email" value={user?.email || '—'} />
            <Row label="Role" value={user?.role || '—'} accent="text-blue-400" />
            <Row label="Account Type" value={user?.is_demo_account ? 'Demo Account' : 'Standard'} />
          </div>
        </div>
      </div>

      <div className="resq-card rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-2">
          <Radio className="h-4 w-4 text-blue-400" />
          <h3 className="text-sm font-bold text-white">Production Hardening Environment Variables</h3>
        </div>
        <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-[#080D18] p-3 font-mono text-[11px] text-slate-300 leading-relaxed">{`DEMO_MODE=false
JWT_SECRET_KEY=<generate-64-byte-random-secret>
RESQ_ADMIN_EMAIL=ops@your-hospital-network.org
RESQ_ADMIN_PASSWORD=<strong-unique-password>
ESP32_API_KEY=<shared-device-secret>
STORAGE_MODE=firestore
FIREBASE_CREDENTIALS_PATH=/secure/serviceAccountKey.json`}</pre>
      </div>
    </div>
  )
}

function Row({ label, value, accent = 'text-slate-100' }) {
  return (
    <div className="flex items-center justify-between border-b border-slate-800/70 pb-1.5">
      <span className="text-slate-400">{label}</span>
      <span className={`font-mono font-semibold ${accent}`}>{value}</span>
    </div>
  )
}
