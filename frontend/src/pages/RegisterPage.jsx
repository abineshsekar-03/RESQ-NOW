import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Ambulance,
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  User,
} from 'lucide-react'
import BrandLogo from '../components/BrandLogo'
import { useAuth } from '../context/AuthContext'

export default function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()

  const [role, setRole] = useState('USER') // 'USER' | 'DRIVER'
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const payload = {
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
        role,
        vehicle_number: role === 'DRIVER' ? vehicleNumber.trim().toUpperCase() : undefined,
      }
      const data = await register(payload)
      if (data.user?.role === 'DRIVER') {
        navigate('/driver', { replace: true })
      } else {
        navigate('/report', { replace: true })
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Registration failed. Please review your details.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="resq-hero-grid flex min-h-screen flex-col items-center justify-center bg-[#080D18] p-4 sm:p-6">
      <div className="mb-5 w-full max-w-xl">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
        </Link>
      </div>

      <div className="resq-card w-full max-w-xl rounded-3xl p-6 sm:p-8">
        <BrandLogo size="md" subtitle="Create RESQ-NOW Account" />
        <h1 className="mt-5 text-2xl font-extrabold text-white">Register</h1>
        <p className="mt-1 text-xs text-slate-400">
          Choose your role. Admin accounts cannot be registered publicly and are provisioned securely.
        </p>

        {/* Role Selector */}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setRole('USER')}
            className={`rounded-2xl border p-3.5 text-left transition ${
              role === 'USER'
                ? 'border-red-500/70 bg-red-500/12 text-white'
                : 'border-slate-700/80 bg-[#080D18]/70 text-slate-400 hover:border-slate-600'
            }`}
          >
            <User className="h-5 w-5 text-red-400" />
            <div className="mt-2 text-xs font-bold text-white">Emergency User</div>
            <div className="text-[10px] text-slate-400">Report & track incidents</div>
          </button>

          <button
            type="button"
            onClick={() => setRole('DRIVER')}
            className={`rounded-2xl border p-3.5 text-left transition ${
              role === 'DRIVER'
                ? 'border-emerald-500/70 bg-emerald-500/12 text-white'
                : 'border-slate-700/80 bg-[#080D18]/70 text-slate-400 hover:border-slate-600'
            }`}
          >
            <Ambulance className="h-5 w-5 text-emerald-400" />
            <div className="mt-2 text-xs font-bold text-white">Ambulance Driver</div>
            <div className="text-[10px] text-slate-400">Requires Admin verification</div>
          </button>
        </div>

        {role === 'DRIVER' && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] text-amber-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              New driver accounts start as <strong>Pending Verification</strong> and cannot accept live dispatches until approved by an Admin in Fleet Management.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-300">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Suresh Babu"
              className="w-full rounded-xl border border-slate-700/80 bg-[#080D18]/80 px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-slate-700/80 bg-[#080D18]/80 px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">Phone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98400 00000"
              className="w-full rounded-xl border border-slate-700/80 bg-[#080D18]/80 px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          {role === 'DRIVER' && (
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Ambulance Vehicle Number
              </label>
              <input
                type="text"
                required
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="TN-38-G-1099"
                className="w-full rounded-xl border border-slate-700/80 bg-[#080D18]/80 px-3 py-2.5 font-mono text-sm uppercase text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Password (min 6 characters)
            </label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full rounded-xl border border-slate-700/80 bg-[#080D18]/80 px-3 py-2.5 pr-10 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                aria-label="Toggle password visibility"
                className="absolute right-3 top-2.5 text-slate-400 hover:text-white"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="sm:col-span-2 flex items-start gap-2 rounded-xl border border-red-500/45 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="sm:col-span-2 flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-500 disabled:opacity-60 transition"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create {role === 'DRIVER' ? 'Driver' : 'User'} Account
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-400">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-blue-400 hover:text-blue-300">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
