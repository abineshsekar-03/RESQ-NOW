import React, { useState } from 'react'
import { Ambulance, Loader2, LogIn, UserPlus, Zap } from 'lucide-react'
import { loginAmbulance, registerAmbulance } from '../services/api'
import { useEmergency } from '../context/EmergencyContext'

export default function DriverAuthPanel({ onAuthenticated }) {
  const { ambulances, upsertAmbulance, pushToast } = useEmergency()
  const [mode, setMode] = useState('login') // 'login' | 'register'
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [loginEmail, setLoginEmail] = useState('arjun@resqnow.demo')
  const [loginPassword, setLoginPassword] = useState('demo')

  const [regForm, setRegForm] = useState({
    driver_name: '',
    email: '',
    password: '',
    phone: '',
    vehicle_number: '',
    latitude: 11.0168,
    longitude: 76.9558,
  })

  const demoAccounts = ambulances.filter((a) => a.is_demo_account)

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await loginAmbulance({ email: loginEmail, password: loginPassword })
      upsertAmbulance(res.ambulance)
      onAuthenticated(res.ambulance.ambulance_id)
      pushToast({
        type: 'success',
        title: 'Driver Signed In',
        message: `Welcome, ${res.ambulance.driver_name} (${res.ambulance.ambulance_id}).`,
      })
    } catch (err) {
      setError(err.response?.data?.detail || 'Sign in failed.')
    } finally {
      setLoading(false)
    }
  }

  const handleRegister = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const amb = await registerAmbulance({
        ...regForm,
        latitude: Number(regForm.latitude),
        longitude: Number(regForm.longitude),
        location_source: 'simulated',
        is_demo_account: false,
      })
      upsertAmbulance(amb)
      onAuthenticated(amb.ambulance_id)
      pushToast({
        type: 'success',
        title: 'Driver Registered',
        message: `${amb.driver_name} assigned ID ${amb.ambulance_id}.`,
      })
    } catch (err) {
      setError(err.response?.data?.detail || 'Registration failed.')
    } finally {
      setLoading(false)
    }
  }

  const quickSelectDemo = (amb) => {
    onAuthenticated(amb.ambulance_id)
    pushToast({
      type: 'info',
      title: 'Demo Driver Session',
      message: `Switched to ${amb.driver_name} (${amb.ambulance_id}).`,
    })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="ops-panel rounded-2xl p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/15 text-sky-400">
              <Ambulance className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Ambulance Driver Portal</h1>
              <p className="text-xs text-slate-400">
                Sign in with a demo driver account or register a new response unit.
              </p>
            </div>
          </div>

          <div className="flex rounded-lg border border-slate-800 bg-slate-950/70 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError('')
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'login' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" /> Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setError('')
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'register' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" /> Register
            </button>
          </div>
        </div>

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Driver Email</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="arjun@resqnow.demo"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="demo"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-60 transition"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
              Sign In to Driver Cockpit
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Full Name</label>
              <input
                type="text"
                required
                value={regForm.driver_name}
                onChange={(e) => setRegForm({ ...regForm, driver_name: e.target.value })}
                placeholder="e.g. Suresh Babu"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Phone</label>
              <input
                type="text"
                required
                value={regForm.phone}
                onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                placeholder="+91 98400 55501"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Email</label>
              <input
                type="email"
                required
                value={regForm.email}
                onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                placeholder="driver@hospital.org"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
              <input
                type="password"
                required
                minLength={4}
                value={regForm.password}
                onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                placeholder="Min 4 chars"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">Vehicle Number</label>
              <input
                type="text"
                required
                value={regForm.vehicle_number}
                onChange={(e) => setRegForm({ ...regForm, vehicle_number: e.target.value })}
                placeholder="TN-38-G-1099"
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white uppercase focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Start Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={regForm.latitude}
                onChange={(e) => setRegForm({ ...regForm, latitude: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Start Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={regForm.longitude}
                onChange={(e) => setRegForm({ ...regForm, longitude: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            {error && (
              <div className="sm:col-span-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="sm:col-span-2 flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Create Unit & Enter Cockpit
            </button>
          </form>
        )}
      </div>

      {/* Quick Demo Switcher */}
      <div className="ops-panel rounded-2xl p-5">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
          <Zap className="h-3.5 w-3.5" />
          Quick Demo Ambulance Accounts (Password: <code className="font-mono text-white">demo</code>)
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {demoAccounts.map((amb) => (
            <button
              key={amb.ambulance_id}
              type="button"
              onClick={() => quickSelectDemo(amb)}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-left hover:border-sky-500/50 hover:bg-slate-900/80 transition"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-sky-400">{amb.ambulance_id}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      amb.availability === 'Available'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-sky-500/20 text-sky-300'
                    }`}
                  >
                    {amb.availability}
                  </span>
                </div>
                <div className="mt-0.5 text-sm font-semibold text-white">{amb.driver_name}</div>
                <div className="text-[11px] text-slate-400">{amb.email}</div>
              </div>
              <span className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                Enter →
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
