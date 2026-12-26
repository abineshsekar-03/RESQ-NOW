export const TERMINAL_STATUSES = new Set([
  'Reached Hospital',
  'False Alarm',
  'Cancelled',
])

export const RESPONSE_STEPS = [
  'Alert Received',
  'Accepted',
  'En Route',
  'Arrived at Accident Location',
  'Patient Picked Up',
  'Reached Hospital',
]

export const DEMO_PRESET_LOCATIONS = [
  {
    label: 'Gandhipuram Cross-Cut Rd, Coimbatore',
    lat: 11.0168,
    lng: 76.9558,
  },
  {
    label: 'Avinashi Road Flyover, Coimbatore',
    lat: 11.0089,
    lng: 76.9812,
  },
  {
    label: 'RS Puram DB Road, Coimbatore',
    lat: 11.0102,
    lng: 76.9495,
  },
  {
    label: 'Peelamedu Hopes College Junction',
    lat: 11.0282,
    lng: 77.0124,
  },
  {
    label: 'Ukkadam Bypass, Coimbatore',
    lat: 10.9936,
    lng: 76.9605,
  },
]

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371.0088
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 100) / 100
}

export function estimateEtaMinutes(distanceKm, avgSpeedKmh = 34) {
  if (distanceKm == null) return null
  if (distanceKm <= 0.05) return 0
  return Math.max(1, Math.ceil((distanceKm / avgSpeedKmh) * 60))
}

export function formatCoord(val, digits = 5) {
  if (typeof val !== 'number' || Number.isNaN(val)) return '—'
  return val.toFixed(digits)
}

export function formatTimeAgo(isoString) {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return isoString
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (diffSec < 10) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return date.toLocaleDateString()
}

export function formatDateTime(isoString) {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return isoString
  return date.toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function buildDirectionsUrl(destLat, destLng, originLat, originLng) {
  if (originLat != null && originLng != null) {
    return `https://www.google.com/maps/dir/?api=1&origin=${originLat.toFixed(6)},${originLng.toFixed(6)}&destination=${destLat.toFixed(6)},${destLng.toFixed(6)}&travelmode=driving`
  }
  return `https://www.openstreetmap.org/directions?route=%3B${destLat.toFixed(6)}%2C${destLng.toFixed(6)}`
}

export function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return '—'
  if (seconds < 60) return `${Math.round(seconds)}s`
  const mins = Math.floor(seconds / 60)
  const secs = Math.round(seconds % 60)
  return `${mins}m ${secs}s`
}
