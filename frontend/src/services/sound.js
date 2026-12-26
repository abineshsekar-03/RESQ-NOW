// Web Audio Emergency Siren & Alert Chimes — user-controlled, respects browser autoplay rules.
let audioCtx = null
let sirenTimer = null
let activeSirenIncidentId = null
const playedIncidentIds = new Set()

function getCtx() {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) audioCtx = new Ctx()
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

export function playEmergencyAlertTone(incidentId = null) {
  if (incidentId && playedIncidentIds.has(incidentId)) return
  if (incidentId) playedIncidentIds.add(incidentId)
  try {
    const ctx = getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    ;[880, 660, 880].forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, now + idx * 0.16)
      gain.gain.setValueAtTime(0.0001, now + idx * 0.16)
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.16 + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.14)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.16)
      osc.stop(now + idx * 0.16 + 0.15)
    })
  } catch {
    // Autoplay blocked silently
  }
}

export function startCriticalSiren(incidentId) {
  if (!incidentId) return
  if (activeSirenIncidentId === incidentId && sirenTimer) return
  stopCriticalSiren()
  activeSirenIncidentId = incidentId

  const cycle = () => {
    try {
      const ctx = getCtx()
      if (!ctx) return
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(620, now)
      osc.frequency.linearRampToValueAtTime(980, now + 0.45)
      osc.frequency.linearRampToValueAtTime(620, now + 0.9)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(0.065, now + 0.06)
      gain.gain.exponentialRampToValueAtTime(0.065, now + 0.84)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.95)
    } catch {
      // Ignore autoplay restriction
    }
  }

  cycle()
  sirenTimer = window.setInterval(cycle, 1300)
}

export function stopCriticalSiren() {
  if (sirenTimer) {
    window.clearInterval(sirenTimer)
    sirenTimer = null
  }
  activeSirenIncidentId = null
}

export function playSuccessTone() {
  try {
    const ctx = getCtx()
    if (!ctx) return
    const now = ctx.currentTime
    ;[523.25, 659.25].forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f, now + idx * 0.1)
      gain.gain.setValueAtTime(0.0001, now + idx * 0.1)
      gain.gain.exponentialRampToValueAtTime(0.07, now + idx * 0.1 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.1 + 0.14)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.1)
      osc.stop(now + idx * 0.1 + 0.15)
    })
  } catch {
    // Ignore
  }
}
