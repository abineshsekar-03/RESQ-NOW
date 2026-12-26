import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  Ambulance,
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  Zap,
} from 'lucide-react'
import BrandLogo from '../components/BrandLogo'
import { useAuth } from '../context/AuthContext'
import { extractApiError, fetchDemoAccounts } from '../services/api'

export default function LoginPage() {
  const { login, isAuthenticated, user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const nextPath = searchParams.get('next')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [demoAccounts, setDemoAccounts] = useState([])

  useEffect(() => {
    fetchDemoAccounts()
      .then((res) => {
        if (res.demo_mode) setDemoAccounts(res.accounts || [])
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (isAuthenticated && user) {
      const target =
        nextPath || (user.role === 'ADMIN' ? '/admin' : user.role === 'DRIVER' ? '/driver' : '/report')
      navigate(target, { replace: true })
    }
  }, [isAuthenticated, user, nextPath, navigate])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const data = await login(email.trim(), password)
      const role = data.user?.role
      const fallback = role === 'ADMIN' ? '/admin' : role === 'DRIVER' ? '/driver' : '/report'
      navigate(nextPath || fallback, { replace: true })
    } catch (err) {
      setError(extractApiError(err, 'Invalid credentials or server unreachable.'))
    } finally {
      setLoading(false)
    }
  }

  const roleIcon = (role) => {
    if (role === 'ADMIN') return <ShieldCheck className="h-4 w-4 text-blue-400" />
    if (role === 'DRIVER') return <Ambulance className="h-4 w-4 text-emerald-400" />
    return <User className="h-4 w-4 text-red-400" />
  }

  return (
    <div className="resq-hero-grid flex min-h-screen flex-col items-center justify-center bg-[#080D18] p-4 sm:p-6">
      <div className="mb-6 w-full max-w-4xl">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Landing Page
        </Link>
      </div>

      <div className="grid w-full max-w-4xl grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Login card */}
        <div className="resq-card rounded-3xl p-6 sm:p-8 lg:col-span-7">
          <BrandLogo size="md" subtitle="Secure Role-Based Access" />
          <h1 className="mt-6 text-2xl font-extrabold text-white">Sign In to RESQ-NOW</h1>
          <p className="mt-1 text-xs text-slate-400">
            Secure, role-based sign-in for command center staff, ambulance drivers, and emergency callers.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">Email Address</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.com"
                  className="w-full rounded-xl border border-slate-700/80 bg-[#080D18]/80 py-2.5 pl-10 pr-3 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">Password</label>
                <Link
                  to="/forgot-password"
                  className="text-[11px] font-medium text-blue-400 hover:text-blue-300"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-700/80 bg-[#080D18]/80 py-2.5 pl-10 pr-10 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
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
              <div className="flex items-start gap-2 rounded-xl border border-red-500/45 bg-red-500/10 p-3 text-xs text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white shadow-[0_0_24px_rgba(59,130,246,0.35)] hover:bg-blue-500 disabled:opacity-60 transition"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Sign In
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-400">
            Don't have an account?{' '}
            <Link to="/register" className="font-semibold text-blue-400 hover:text-blue-300">
              Create an account
            </Link>
          </p>
        </div>

        {/* Demo Mode Quick-Fill Panel */}
        <div className="resq-card rounded-3xl p-6 lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              <Zap className="h-3 w-3" /> Demo Mode Accounts
            </div>
            <h2 className="mt-3 text-base font-bold text-white">One-Click Credential Fill</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Clearly labelled sandbox accounts for evaluation and demonstration.
            </p>

            <div className="mt-4 space-y-2.5">
              {demoAccounts.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#080D18]/70 p-4 text-xs text-slate-500">
                  Demo accounts are disabled on this server.
                </div>
              ) : (
                demoAccounts.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => {
                      setEmail(acct.email)
                      setPassword(acct.password_hint)
                      setError('')
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-700/70 bg-[#080D18]/75 p-3 text-left hover:border-blue-500/55 hover:bg-slate-900/90 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-[#151F30]">
                        {roleIcon(acct.role)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">{acct.label}</div>
                        <div className="truncate font-mono text-[10px] text-slate-400">
                          {acct.email}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-300">
                      Fill
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-slate-800 bg-[#080D18]/60 p-3 text-[10px] text-slate-500 leading-relaxed">
            Security note: Admin accounts cannot be created via public registration. Production admins are provisioned via server environment variables.
          </div>
        </div>
      </div>
    </div>
  )
}
