import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, FlaskConical, Loader2, LocateFixed, X } from 'lucide-react'
import { useEmergency } from '../context/EmergencyContext'
import { DEMO_PRESET_LOCATIONS } from '../services/geo'

export default function TestAccidentModal() {
  const { testModalOpen, setTestModalOpen, triggerAccident, pushToast } = useEmergency()
  const navigate = useNavigate()

  const [selectedPreset, setSelectedPreset] = useState(0)
  const [latitude, setLatitude] = useState(DEMO_PRESET_LOCATIONS[0].lat)
  const [longitude, setLongitude] = useState(DEMO_PRESET_LOCATIONS[0].lng)
  const [locationLabel, setLocationLabel] = useState(DEMO_PRESET_LOCATIONS[0].label)
  const [impactLevel, setImpactLevel] = useState(8.5)
  const [deviceId, setDeviceId] = useState('MANUAL_TEST_UI')
  const [bypassCooldown, setBypassCooldown] = useState(false)
  const [notes, setNotes] = useState('Simulated hackathon demonstration impact trigger.')
  const [submitting, setSubmitting] = useState(false)
  const [gpsStatus, setGpsStatus] = useState('')
  const [error, setError] = useState('')

  if (!testModalOpen) return null

  const applyPreset = (idx) => {
    setSelectedPreset(idx)
    const p = DEMO_PRESET_LOCATIONS[idx]
    setLatitude(p.lat)
    setLongitude(p.lng)
    setLocationLabel(p.label)
  }

  const useBrowserLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Browser geolocation is not supported on this device.')
      return
    }
    setGpsStatus('Requesting browser GPS permission...')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(6)))
        setLongitude(Number(pos.coords.longitude.toFixed(6)))
        setLocationLabel(`Browser GPS (±${Math.round(pos.coords.accuracy)}m)`)
        setSelectedPreset(-1)
        setGpsStatus('Browser coordinates captured.')
      },
      (err) => {
        setGpsStatus(`Location unavailable: ${err.message}`)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const severityPreview =
    impactLevel >= 9 ? 'CRITICAL' : impactLevel >= 6.5 ? 'HIGH' : impactLevel >= 4 ? 'MODERATE' : 'LOW'

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const resp = await triggerAccident({
        device_id: deviceId.trim() || 'MANUAL_TEST_UI',
        latitude: Number(latitude),
        longitude: Number(longitude),
        impact_level: Number(impactLevel),
        source: 'Manual Test',
        is_simulated: true,
        location_label: locationLabel || undefined,
        notes: notes || undefined,
        bypass_cooldown: bypassCooldown,
        timestamp: new Date().toISOString(),
      })
      setTestModalOpen(false)
      if (resp.created && resp.accident?.emergency_id) {
        pushToast({
          type: 'alert',
          title: 'Test Accident Triggered',
          message: `Created ${resp.accident.emergency_id} and notified ${resp.eligible_ambulances_count} ambulance(s).`,
        })
        navigate(`/emergencies/${resp.accident.emergency_id}`)
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to trigger test accident. Check backend status.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="ops-panel relative w-full max-w-lg rounded-2xl border border-amber-500/40 p-6 shadow-2xl">
        <button
          type="button"
          onClick={() => setTestModalOpen(false)}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/45 bg-amber-500/15 text-amber-400">
            <FlaskConical className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Trigger Manual Test Accident</h2>
            <p className="text-xs text-amber-300/90">
              Clearly tagged as <strong>Manual Test (Simulated)</strong> — separated from real ESP32 events.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Presets */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">Demo Location Preset</label>
              <button
                type="button"
                onClick={useBrowserLocation}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                Use My GPS
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {DEMO_PRESET_LOCATIONS.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(idx)}
                  className={`rounded-lg border px-2.5 py-2 text-left text-[11px] transition ${
                    selectedPreset === idx
                      ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                      : 'border-slate-700/80 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="truncate font-semibold">{p.label}</div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
                  </div>
                </button>
              ))}
            </div>
            {gpsStatus && <p className="mt-1.5 text-[11px] text-sky-300">{gpsStatus}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Latitude</label>
              <input
                type="number"
                step="0.000001"
                required
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Longitude</label>
              <input
                type="number"
                step="0.000001"
                required
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Impact level slider */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">Simulated Impact Level (G-Force)</label>
              <span className="font-mono text-xs font-bold text-white">
                {Number(impactLevel).toFixed(1)} g ·{' '}
                <span
                  className={
                    severityPreview === 'CRITICAL'
                      ? 'text-red-400'
                      : severityPreview === 'HIGH'
                      ? 'text-orange-400'
                      : severityPreview === 'MODERATE'
                      ? 'text-amber-400'
                      : 'text-sky-400'
                  }
                >
                  {severityPreview}
                </span>
              </span>
            </div>
            <input
              type="range"
              min="1.5"
              max="16"
              step="0.1"
              value={impactLevel}
              onChange={(e) => setImpactLevel(parseFloat(e.target.value))}
              className="w-full accent-red-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Simulator Device ID</label>
              <input
                type="text"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={bypassCooldown}
                  onChange={(e) => setBypassCooldown(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-sky-500"
                />
                Bypass duplicate cooldown
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Scenario Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTestModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2 text-xs font-bold uppercase tracking-wide text-white shadow-[0_0_20px_rgba(239,68,68,0.4)] hover:bg-red-500 disabled:opacity-60 transition"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertTriangle className="h-4 w-4" />}
              Dispatch Test Alert
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
