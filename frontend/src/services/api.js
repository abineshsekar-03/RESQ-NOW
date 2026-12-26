import axios from 'axios'

const rawBaseURL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')
const baseURL = rawBaseURL

export function getApiBaseUrl() {
  return baseURL
}

/**
 * Convert Axios / FastAPI / Pydantic / CORS / timeout errors into a clear human-readable message.
 * Never returns raw objects or crashes React JSX when FastAPI returns 422 detail arrays.
 */
export function extractApiError(err, fallback = 'Request failed. Please try again.') {
  if (!err) return fallback

  if (err.code === 'ECONNABORTED' || String(err.message || '').toLowerCase().includes('timeout')) {
    return 'The server took too long to respond (it may be waking up). Please wait a few seconds and try again.'
  }

  const res = err.response
  if (!res) {
    return 'Unable to reach the backend server. Please check your internet connection, API URL configuration, or CORS settings.'
  }

  const contentType = String(res.headers?.['content-type'] || '')
  if (typeof res.data === 'string') {
    if (contentType.includes('text/html') || res.data.trim().startsWith('<!doctype') || res.data.trim().startsWith('<html')) {
      return 'Backend API URL is misconfigured (received HTML instead of JSON). Verify VITE_API_URL points to your Render backend.'
    }
    if (res.data.trim()) return res.data.trim().slice(0, 220)
  }

  const detail = res.data?.detail
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim()
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const msgs = detail
      .map((item) => {
        if (typeof item === 'string') return item
        const rawMsg = String(item?.msg || '').replace(/^Value error,\s*/i, '')
        const loc = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : null
        if (loc && loc !== 'body' && !rawMsg.toLowerCase().includes(String(loc).toLowerCase())) {
          const prettyField = String(loc).replaceAll('_', ' ')
          return `${prettyField.charAt(0).toUpperCase() + prettyField.slice(1)}: ${rawMsg}`
        }
        return rawMsg
      })
      .filter(Boolean)
    if (msgs.length > 0) return msgs.join(' · ')
  }

  if (res.status === 405) {
    return 'Registration endpoint rejected this request (HTTP 405). Verify VITE_API_URL points to the FastAPI backend.'
  }
  if (res.status >= 500) {
    return `Server error (HTTP ${res.status}). Please check backend logs and try again shortly.`
  }
  return err.message || fallback
}

const TOKEN_KEYS = {
  access: 'resqnow_access_token',
  refresh: 'resqnow_refresh_token',
}

export function getStoredAccessToken() {
  try {
    return localStorage.getItem(TOKEN_KEYS.access) || ''
  } catch {
    return ''
  }
}

export function getStoredRefreshToken() {
  try {
    return localStorage.getItem(TOKEN_KEYS.refresh) || ''
  } catch {
    return ''
  }
}

export function saveAuthTokens(accessToken, refreshToken) {
  try {
    if (accessToken) localStorage.setItem(TOKEN_KEYS.access, accessToken)
    if (refreshToken) localStorage.setItem(TOKEN_KEYS.refresh, refreshToken)
  } catch {
    // ignore storage quota errors
  }
}

export function clearAuthTokens() {
  try {
    localStorage.removeItem(TOKEN_KEYS.access)
    localStorage.removeItem(TOKEN_KEYS.refresh)
  } catch {
    // ignore
  }
}

export const api = axios.create({
  baseURL,
  timeout: 45000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = getStoredAccessToken()
  if (token) {
    config.headers = config.headers || {}
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshPromise = null

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config
    const status = error.response?.status
    const isAuthCall =
      original?.url?.includes('/api/auth/login') ||
      original?.url?.includes('/api/auth/refresh') ||
      original?.url?.includes('/api/auth/register')

    if (status === 401 && !original?._retry && !isAuthCall) {
      const refreshToken = getStoredRefreshToken()
      if (refreshToken) {
        original._retry = true
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${baseURL}/api/auth/refresh`, { refresh_token: refreshToken })
              .finally(() => {
                refreshPromise = null
              })
          }
          const { data } = await refreshPromise
          saveAuthTokens(data.access_token, data.refresh_token)
          original.headers.Authorization = `Bearer ${data.access_token}`
          return api(original)
        } catch {
          clearAuthTokens()
          window.dispatchEvent(new Event('resqnow:session-expired'))
        }
      }
    }
    return Promise.reject(error)
  }
)

export function getWebSocketUrl() {
  if (import.meta.env.VITE_WS_URL) return import.meta.env.VITE_WS_URL
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}/ws`
}

// --- Auth & RBAC ---
export const authRegister = (payload) => api.post('/api/auth/register', payload).then((r) => r.data)
export const authLogin = (payload) => api.post('/api/auth/login', payload).then((r) => r.data)
export const authLogout = (refreshToken) =>
  api.post('/api/auth/logout', { refresh_token: refreshToken || '' }).then((r) => r.data)
export const authMe = () => api.get('/api/auth/me').then((r) => r.data)
export const authForgotPassword = (email) =>
  api.post('/api/auth/forgot-password', { email }).then((r) => r.data)
export const authResetPassword = (token, newPassword) =>
  api.post('/api/auth/reset-password', { token, new_password: newPassword }).then((r) => r.data)
export const fetchDemoAccounts = () => api.get('/api/auth/demo-accounts').then((r) => r.data)

// --- System & Analytics & Devices & Routing ---
export const fetchHealth = () => api.get('/api/health').then((r) => r.data)
export const fetchStats = () => api.get('/api/stats').then((r) => r.data)
export const fetchAnalytics = () => api.get('/api/analytics').then((r) => r.data)
export const fetchDevices = () => api.get('/api/devices').then((r) => r.data)
export const fetchRoadRoute = (fromLat, fromLng, toLat, toLng) =>
  api
    .get('/api/routing', {
      params: { from_lat: fromLat, from_lng: fromLng, to_lat: toLat, to_lng: toLng },
    })
    .then((r) => r.data)

// --- Admin Governance ---
export const fetchAdminUsers = () => api.get('/api/admin/users').then((r) => r.data)
export const fetchPendingDrivers = () => api.get('/api/admin/drivers/pending').then((r) => r.data)
export const verifyDriverAccount = (ambulanceId, status, note = '') =>
  api
    .post(`/api/admin/drivers/${encodeURIComponent(ambulanceId)}/verify`, { status, note })
    .then((r) => r.data)
export const adminAssignAmbulance = (emergencyId, ambulanceId, note = '') =>
  api
    .post(`/api/accidents/${encodeURIComponent(emergencyId)}/assign`, {
      ambulance_id: ambulanceId,
      note,
    })
    .then((r) => r.data)

// --- Accidents & Emergencies ---
export const fetchAccidents = (params = {}) =>
  api.get('/api/accidents', { params }).then((r) => r.data)
export const fetchAccidentById = (id) =>
  api.get(`/api/accidents/${encodeURIComponent(id)}`).then((r) => r.data)
export const createAccident = (payload) =>
  api.post('/api/accidents', payload).then((r) => r.data)
export const acceptEmergency = (emergencyId, ambulanceId) =>
  api
    .post(`/api/accidents/${encodeURIComponent(emergencyId)}/accept`, {
      ambulance_id: ambulanceId,
    })
    .then((r) => r.data)
export const rejectEmergency = (emergencyId, ambulanceId, reason = '') =>
  api
    .post(`/api/accidents/${encodeURIComponent(emergencyId)}/reject`, {
      ambulance_id: ambulanceId,
      reason,
    })
    .then((r) => r.data)
export const verifyEmergency = (emergencyId, action, note = '', actor = 'Admin Control Center') =>
  api
    .post(`/api/accidents/${encodeURIComponent(emergencyId)}/verify`, { action, note, actor })
    .then((r) => r.data)
export const updateEmergencyStatus = (emergencyId, status, actor = 'Ambulance Driver', note = '') =>
  api
    .post(`/api/accidents/${encodeURIComponent(emergencyId)}/status`, { status, actor, note })
    .then((r) => r.data)
export const fetchAccidentHospitals = (emergencyId, radiusM = 6000, refresh = false) =>
  api
    .get(`/api/accidents/${encodeURIComponent(emergencyId)}/hospitals`, {
      params: { radius_m: radiusM, refresh },
    })
    .then((r) => r.data)
export const deleteAccident = (emergencyId) =>
  api.delete(`/api/accidents/${encodeURIComponent(emergencyId)}`).then((r) => r.data)
export const acknowledgeAlert = (emergencyId, note = '') =>
  api
    .post(`/api/accidents/${encodeURIComponent(emergencyId)}/acknowledge`, { note })
    .then((r) => r.data)
export const fetchAlertHistory = () => api.get('/api/alerts').then((r) => r.data)

// --- Ambulances & Drivers ---
export const fetchAmbulances = () => api.get('/api/ambulances').then((r) => r.data)
export const registerAmbulance = (payload) =>
  api.post('/api/ambulances/register', payload).then((r) => r.data)
export const loginAmbulance = (payload) =>
  api.post('/api/ambulances/login', payload).then((r) => r.data)
export const updateAmbulanceAvailability = (ambulanceId, availability) =>
  api
    .post(`/api/ambulances/${encodeURIComponent(ambulanceId)}/availability`, { availability })
    .then((r) => r.data)
export const updateAmbulanceLocation = (ambulanceId, payload) =>
  api
    .post(`/api/ambulances/${encodeURIComponent(ambulanceId)}/location`, payload)
    .then((r) => r.data)
export const stopAmbulanceTracking = (ambulanceId) =>
  api.post(`/api/ambulances/${encodeURIComponent(ambulanceId)}/stop-tracking`).then((r) => r.data)
export const fetchPendingAlerts = (ambulanceId) =>
  api.get(`/api/ambulances/${encodeURIComponent(ambulanceId)}/pending-alerts`).then((r) => r.data)

// --- Hospitals ---
export const fetchNearbyHospitals = (lat, lng, radiusM = 6000, limit = 15) =>
  api
    .get('/api/hospitals/nearby', { params: { lat, lng, radius_m: radiusM, limit } })
    .then((r) => r.data)
