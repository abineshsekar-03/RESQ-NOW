import React from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { Loader2, ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function ProtectedRoute({ allowedRoles = [], children }) {
  const { user, loading, isAuthenticated, logout } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#080D18] text-slate-300">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
          <p className="text-xs font-medium tracking-wide uppercase text-slate-400">
            Verifying secure session...
          </p>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    const fallbackHome =
      user.role === 'ADMIN' ? '/admin' : user.role === 'DRIVER' ? '/driver' : '/report'
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#080D18] p-6">
        <div className="resq-card max-w-md rounded-2xl p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-red-500/40 bg-red-500/15 text-red-400">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold text-white">Access Restricted</h1>
          <p className="mt-2 text-sm text-slate-400">
            Your account (<strong className="text-slate-200">{user.role}</strong>) does not have permission to open{' '}
            <code className="font-mono text-xs text-blue-300">{location.pathname}</code>.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to={fallbackHome}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 transition"
            >
              Go to My Dashboard
            </Link>
            <button
              type="button"
              onClick={logout}
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white transition"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    )
  }

  return children
}
