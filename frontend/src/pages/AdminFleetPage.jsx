import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Ambulance, CheckCircle2, Phone, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import { LocationSourceBadge } from '../components/StatusBadge'
import { verifyDriverAccount } from '../services/api'
import { formatCoord, formatTimeAgo } from '../services/geo'

export default function AdminFleetPage() {
  const { ambulances, upsertAmbulance, pushToast, refreshStats } = useEmergency()
  const [busyId, setBusyId] = useState('')

  const pending = ambulances.filter((a) => a.verification_status === 'pending')
  const approved = ambulances.filter((a) => a.verification_status !== 'pending')

  const handleVerify = async (ambId, status) => {
    setBusyId(ambId)
    try {
      const res = await verifyDriverAccount(ambId, status)
      if (res.ambulance) upsertAmbulance(res.ambulance)
      refreshStats()
      pushToast({
        type: status === 'approved' ? 'success' : 'warning',
        title: `Driver ${status === 'approved' ? 'Approved' : 'Rejected'}`,
        message: res.message,
      })
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Verification Failed',
        message: err.response?.data?.detail || 'Admin permissions required.',
      })
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold text-white">Ambulance Fleet & Driver Approvals</h1>
        <p className="text-xs text-slate-400">
          Monitor live unit availability, GPS provenance, and approve newly registered drivers.
        </p>
      </div>

      {/* Pending Verification Queue */}
      {pending.length > 0 && (
        <div className="resq-card rounded-2xl border border-amber-500/40 p-5">
          <div className="mb-3 flex items-center gap-2 text-amber-300">
            <ShieldAlert className="h-5 w-5" />
            <h2 className="text-sm font-bold">
              Pending Driver Approvals ({pending.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pending.map((amb) => (
              <div
                key={amb.ambulance_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-[#080D18]/80 p-4"
              >
                <div>
                  <div className="font-mono text-xs font-bold text-amber-300">
                    {amb.ambulance_id} · {amb.vehicle_number}
                  </div>
                  <div className="text-sm font-bold text-white">{amb.driver_name}</div>
                  <div className="text-[11px] text-slate-400">{amb.email} · {amb.phone}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === amb.ambulance_id}
                    onClick={() => handleVerify(amb.ambulance_id, 'approved')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === amb.ambulance_id}
                    onClick={() => handleVerify(amb.ambulance_id, 'rejected')}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/45 bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/25 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fleet Table / Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {approved.map((amb) => (
          <div key={amb.ambulance_id} className="resq-card resq-card-hover rounded-2xl p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
                    amb.availability === 'Available'
                      ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-400'
                      : 'border-blue-500/45 bg-blue-500/15 text-blue-400'
                  }`}
                >
                  <Ambulance className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-mono text-xs font-bold text-blue-300">{amb.ambulance_id}</div>
                  <div className="text-sm font-bold text-white">{amb.driver_name}</div>
                </div>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                  amb.availability === 'Available'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-blue-500/45 bg-blue-500/15 text-blue-300'
                }`}
              >
                {amb.availability}
              </span>
            </div>

            <div className="mt-4 space-y-1.5 text-xs text-slate-400">
              <div className="flex justify-between">
                <span>Vehicle</span>
                <span className="font-mono text-slate-200">{amb.vehicle_number}</span>
              </div>
              <div className="flex justify-between">
                <span>Phone</span>
                <span className="inline-flex items-center gap-1 text-slate-200">
                  <Phone className="h-3 w-3 text-slate-500" /> {amb.phone}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Coordinates</span>
                <span className="font-mono text-slate-200">
                  {formatCoord(amb.latitude, 4)}, {formatCoord(amb.longitude, 4)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Verification</span>
                <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold capitalize">
                  <ShieldCheck className="h-3.5 w-3.5" /> {amb.verification_status}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Trips Completed</span>
                <span className="font-mono font-bold text-white">{amb.completed_trips}</span>
              </div>
              <div className="flex justify-between">
                <span>Last Ping</span>
                <span className="text-slate-300">{formatTimeAgo(amb.last_location_update)}</span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
              <LocationSourceBadge
                source={amb.location_source}
                trackingActive={amb.tracking_active}
              />
              {amb.active_emergency_id && (
                <Link
                  to={`/emergencies/${amb.active_emergency_id}`}
                  className="font-mono text-[11px] font-bold text-blue-400 hover:underline"
                >
                  {amb.active_emergency_id} →
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
