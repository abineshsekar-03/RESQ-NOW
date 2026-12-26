import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react'
import BrandLogo from '../components/BrandLogo'
import { authForgotPassword, extractApiError } from '../services/api'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await authForgotPassword(email.trim())
      setResult(res)
    } catch (err) {
      setError(extractApiError(err, 'Could not initiate password reset.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="resq-hero-grid flex min-h-screen flex-col items-center justify-center bg-[#080D18] p-4">
      <div className="mb-5 w-full max-w-md">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
        </Link>
      </div>

      <div className="resq-card w-full max-w-md rounded-3xl p-7">
        <BrandLogo size="sm" subtitle="Password Recovery" />
        <h1 className="mt-5 text-2xl font-extrabold text-white">Forgot Password</h1>
        <p className="mt-1 text-xs text-slate-400">
          Enter your registered email to receive a single-use, 15-minute password reset link.
        </p>

        {!result ? (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-700/80 bg-[#080D18]/80 py-2.5 pl-10 pr-3 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-500 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Request Reset Token
            </button>
          </form>
        ) : (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{result.message}</span>
            </div>

            {result.demo_reset_token && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2 text-xs text-amber-200">
                <div className="font-bold uppercase text-[10px] tracking-wider text-amber-300">
                  Demo Mode Preview (No SMTP Configured)
                </div>
                <p className="text-[11px]">{result.note}</p>
                <Link
                  to={`/reset-password?token=${encodeURIComponent(result.demo_reset_token)}`}
                  className="inline-flex w-full items-center justify-center rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition"
                >
                  Open Reset Password Page →
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
