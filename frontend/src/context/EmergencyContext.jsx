import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  acknowledgeAlert as apiAcknowledgeAlert,
  createAccident as apiCreateAccident,
  fetchAccidents,
  fetchAmbulances,
  fetchStats,
  getWebSocketUrl,
} from '../services/api'
import { playEmergencyAlertTone, playSuccessTone, stopCriticalSiren } from '../services/sound'
import { TERMINAL_STATUSES } from '../services/geo'

const EmergencyContext = createContext(null)

export function EmergencyProvider({ children }) {
  const [accidents, setAccidents] = useState([])
  const [ambulances, setAmbulances] = useState([])
  const [stats, setStats] = useState(null)
  const [wsStatus, setWsStatus] = useState('connecting')
  const [loading, setLoading] = useState(true)
  const [toasts, setToasts] = useState([])
  const [soundEnabled, setSoundEnabled] = useState(false) // Respects browser autoplay — user explicitly enables
  const [testModalOpen, setTestModalOpen] = useState(false)
  const [alertDrawerOpen, setAlertDrawerOpen] = useState(false)

  const soundEnabledRef = useRef(soundEnabled)
  soundEnabledRef.current = soundEnabled

  const pushToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [{ id, type: 'info', duration: 5500, ...toast }, ...prev].slice(0, 5))
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, toast.duration || 5500)
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const upsertAccident = useCallback((record) => {
    if (!record?.emergency_id) return
    setAccidents((prev) => {
      const idx = prev.findIndex((a) => a.emergency_id === record.emergency_id)
      if (idx === -1) return [record, ...prev]
      const next = [...prev]
      next[idx] = record
      return next.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    })
  }, [])

  const upsertAmbulance = useCallback((record) => {
    if (!record?.ambulance_id) return
    setAmbulances((prev) => {
      const idx = prev.findIndex((a) => a.ambulance_id === record.ambulance_id)
      if (idx === -1) return [...prev, record].sort((a, b) => a.ambulance_id.localeCompare(b.ambulance_id))
      const next = [...prev]
      next[idx] = record
      return next
    })
  }, [])

  const refreshStats = useCallback(async () => {
    try {
      const data = await fetchStats()
      setStats(data)
    } catch {
      // ignore transient errors
    }
  }, [])

  const refreshAll = useCallback(async () => {
    try {
      const [accData, ambData, statData] = await Promise.all([
        fetchAccidents(),
        fetchAmbulances(),
        fetchStats(),
      ])
      setAccidents(accData)
      setAmbulances(ambData)
      setStats(statData)
    } catch {
      // Will retry automatically on WS reconnect
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshAll()
  }, [refreshAll])

  // Real-time WebSocket with auto-reconnect & full state recovery
  useEffect(() => {
    let ws = null
    let reconnectTimer = null
    let pingTimer = null
    let cancelled = false

    function connect() {
      if (cancelled) return
      setWsStatus('connecting')
      try {
        ws = new WebSocket(getWebSocketUrl())
      } catch {
        setWsStatus('disconnected')
        reconnectTimer = window.setTimeout(connect, 2500)
        return
      }

      ws.onopen = () => {
        if (cancelled) return
        setWsStatus('connected')
        // Ensure state is never stale after disconnect
        refreshAll()
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) ws.send('ping')
        }, 25000)
      }

      ws.onmessage = (evt) => {
        if (cancelled) return
        try {
          const msg = JSON.parse(evt.data)
          const { event, data } = msg
          if (event === 'snapshot') {
            if (Array.isArray(data.accidents)) setAccidents(data.accidents)
            if (Array.isArray(data.ambulances)) setAmbulances(data.ambulances)
            refreshStats()
          } else if (event === 'accident_created') {
            if (data.accident) {
              upsertAccident(data.accident)
              if (soundEnabledRef.current && data.accident.severity !== 'CRITICAL') {
                playEmergencyAlertTone(data.accident.emergency_id)
              }
              pushToast({
                type: data.accident.severity === 'CRITICAL' ? 'alert' : 'warning',
                title: `${data.accident.severity} · ${data.accident.is_simulated ? 'Simulated Test' : 'Automated Sensor'}`,
                message: `${data.accident.emergency_id} detected — ${data.accident.impact_level}g impact`,
                duration: 7000,
              })
            }
            refreshStats()
          } else if (event === 'alert_acknowledged') {
            if (data.accident) {
              upsertAccident(data.accident)
              stopCriticalSiren()
            }
            refreshStats()
          } else if (event === 'emergency_assigned') {
            if (data.accident) upsertAccident(data.accident)
            if (data.ambulance) upsertAmbulance(data.ambulance)
            if (soundEnabledRef.current) playSuccessTone()
            pushToast({
              type: 'success',
              title: 'Ambulance Dispatched',
              message: `${data.ambulance?.driver_name || data.accident?.assigned_driver_name} accepted ${data.accident?.emergency_id}.`,
            })
            refreshStats()
          } else if (event === 'status_updated' || event === 'accident_updated') {
            if (data.accident) upsertAccident(data.accident)
            if (data.ambulance) upsertAmbulance(data.ambulance)
            refreshStats()
          } else if (event === 'ambulance_location') {
            if (data.ambulance) upsertAmbulance(data.ambulance)
            if (data.accident) upsertAccident(data.accident)
          } else if (event === 'ambulance_updated') {
            if (data.ambulance) upsertAmbulance(data.ambulance)
            refreshStats()
          } else if (event === 'hospitals_updated') {
            if (data.accident) upsertAccident(data.accident)
          } else if (event === 'accident_deleted') {
            if (data.emergency_id) {
              setAccidents((prev) => prev.filter((a) => a.emergency_id !== data.emergency_id))
            }
            refreshStats()
          }
        } catch {
          // ignore malformed frame
        }
      }

      ws.onclose = () => {
        if (cancelled) return
        setWsStatus('disconnected')
        if (pingTimer) window.clearInterval(pingTimer)
        reconnectTimer = window.setTimeout(connect, 2500)
      }

      ws.onerror = () => {
        try {
          ws.close()
        } catch {
          // ignore
        }
      }
    }

    connect()
    return () => {
      cancelled = true
      stopCriticalSiren()
      if (reconnectTimer) window.clearTimeout(reconnectTimer)
      if (pingTimer) window.clearInterval(pingTimer)
      if (ws) ws.close()
    }
  }, [pushToast, refreshAll, refreshStats, upsertAccident, upsertAmbulance])

  const triggerAccident = useCallback(
    async (payload) => {
      const resp = await apiCreateAccident(payload)
      if (resp.accident) upsertAccident(resp.accident)
      if (resp.duplicate_suppressed) {
        pushToast({
          type: 'warning',
          title: 'Duplicate Alert Suppressed',
          message: resp.message,
          duration: 6000,
        })
      }
      refreshStats()
      return resp
    },
    [pushToast, refreshStats, upsertAccident]
  )

  const acknowledgeEmergencyAlert = useCallback(
    async (emergencyId, note = '') => {
      const updated = await apiAcknowledgeAlert(emergencyId, note)
      upsertAccident(updated)
      stopCriticalSiren()
      refreshStats()
      pushToast({
        type: 'success',
        title: 'Alert Acknowledged',
        message: `${emergencyId} marked acknowledged.`,
      })
      return updated
    },
    [pushToast, refreshStats, upsertAccident]
  )

  const unacknowledgedCritical = useMemo(
    () =>
      accidents.filter(
        (a) =>
          !TERMINAL_STATUSES.has(a.status) &&
          a.severity === 'CRITICAL' &&
          !a.acknowledged
      ),
    [accidents]
  )

  const unacknowledgedCount = useMemo(
    () => accidents.filter((a) => !TERMINAL_STATUSES.has(a.status) && !a.acknowledged).length,
    [accidents]
  )

  const value = useMemo(
    () => ({
      accidents,
      ambulances,
      stats,
      wsStatus,
      loading,
      toasts,
      soundEnabled,
      setSoundEnabled,
      testModalOpen,
      setTestModalOpen,
      alertDrawerOpen,
      setAlertDrawerOpen,
      unacknowledgedCritical,
      unacknowledgedCount,
      pushToast,
      dismissToast,
      refreshAll,
      refreshStats,
      upsertAccident,
      upsertAmbulance,
      triggerAccident,
      acknowledgeEmergencyAlert,
    }),
    [
      accidents,
      ambulances,
      stats,
      wsStatus,
      loading,
      toasts,
      soundEnabled,
      testModalOpen,
      alertDrawerOpen,
      unacknowledgedCritical,
      unacknowledgedCount,
      pushToast,
      dismissToast,
      refreshAll,
      refreshStats,
      upsertAccident,
      upsertAmbulance,
      triggerAccident,
      acknowledgeEmergencyAlert,
    ]
  )

  return <EmergencyContext.Provider value={value}>{children}</EmergencyContext.Provider>
}

export function useEmergency() {
  const ctx = useContext(EmergencyContext)
  if (!ctx) throw new Error('useEmergency must be used inside EmergencyProvider')
  return ctx
}
