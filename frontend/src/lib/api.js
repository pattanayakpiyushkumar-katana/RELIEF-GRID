export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export const STORAGE_KEYS = {
  PENDING_SOS: 'reliefgrid_pending_sos',
  SOS_DRAFT: 'reliefgrid_sos_draft',
  MY_SOS_IDS: 'reliefgrid_my_sos_ids',
  PREF_LANG: 'reliefgrid_pref_lang',
  DISPATCH_PIN: 'reliefgrid_dispatch_pin_session',
  COMMUNITY_REPORTS: 'reliefgrid_demo_community_reports',
  RESOURCES_INVENTORY: 'reliefgrid_demo_inventory',
  DELIVERIES: 'reliefgrid_demo_deliveries',
  MISSION_LOGS: 'reliefgrid_demo_mission_logs',
  DEMO_FEEDBACK: 'reliefgrid_demo_feedback',
}

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, options)
  if (!response.ok) {
    let detail = `HTTP ${response.status}`
    try {
      const errBody = await response.json()
      if (errBody?.detail) detail = errBody.detail
    } catch {
      // Ignore parse error
    }
    const err = new Error(detail)
    err.status = response.status
    throw err
  }
  return response.json()
}

export function fetchHealth() {
  return requestJson('/api/health')
}

export function createSos(payload) {
  return requestJson('/api/sos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function fetchSosById(id) {
  return requestJson(`/api/sos/${encodeURIComponent(id)}`)
}

export function fetchNearbyShelters(lat = 22.5726, lng = 88.3639, limit = 10, filters = {}) {
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    limit: String(limit),
  })
  if (filters.maxDistanceKm) params.set('max_distance_km', String(filters.maxDistanceKm))
  if (filters.minAvailable) params.set('min_available', String(filters.minAvailable))
  if (filters.accessibleOnly) params.set('accessible_only', 'true')
  if (filters.facility) params.set('facility', String(filters.facility))
  return requestJson(`/api/shelters/nearby?${params.toString()}`)
}

export function fetchAiStatus(refresh = false) {
  return requestJson(`/api/ai/status${refresh ? '?refresh=true' : ''}`)
}

export function previewAiTriage(message, people = 1) {
  return requestJson('/api/ai/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, people }),
  })
}

export function fetchAllSos(dispatchPin) {
  return requestJson('/api/sos', {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function fetchRescueTeams(dispatchPin) {
  return requestJson('/api/teams', {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function fetchTeamRecommendations(sosId, dispatchPin) {
  return requestJson(`/api/sos/${encodeURIComponent(sosId)}/recommendations`, {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function updateSosStatus(sosId, payload, dispatchPin) {
  return requestJson(`/api/sos/${encodeURIComponent(sosId)}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Dispatch-Pin': dispatchPin,
    },
    body: JSON.stringify(payload),
  })
}

export function fetchSosUpdates(sosId) {
  return requestJson(`/api/sos/${encodeURIComponent(sosId)}/updates`)
}

export function submitSosFeedback(sosId, payload) {
  return requestJson(`/api/sos/${encodeURIComponent(sosId)}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function fetchSosFeedback(sosId) {
  return requestJson(`/api/sos/${encodeURIComponent(sosId)}/feedback`)
}

export function fetchAiSituationSummary(dispatchPin) {
  return requestJson('/api/ai/situation-summary', {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function fetchTransparencyHistory(dispatchPin, limit = 25) {
  return requestJson(`/api/transparency/history?limit=${limit}`, {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function fetchAlerts() {
  return requestJson('/api/alerts')
}

export function fetchReports() {
  return requestJson('/api/reports')
}

export function createReport(payload) {
  return requestJson('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function fetchMissions(dispatchPin) {
  return requestJson('/api/missions', {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function fetchAuditLogs(dispatchPin, limit = 30) {
  return requestJson(`/api/audit-logs?limit=${limit}`, {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function fetchResources(dispatchPin) {
  return requestJson('/api/resources', {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function fetchResourceHistory(dispatchPin, limit = 30) {
  return requestJson(`/api/resources/history?limit=${limit}`, {
    headers: { 'X-Dispatch-Pin': dispatchPin },
  })
}

export function recommendResourceAllocation(payload, dispatchPin) {
  return requestJson('/api/resources/recommend-allocation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Dispatch-Pin': dispatchPin,
    },
    body: JSON.stringify(payload),
  })
}

export function allocateResourceStock(payload, dispatchPin) {
  return requestJson('/api/resources/allocate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Dispatch-Pin': dispatchPin,
    },
    body: JSON.stringify(payload),
  })
}

export function adjustResourceStock(resourceId, payload, dispatchPin) {
  return requestJson(`/api/resources/${encodeURIComponent(resourceId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Dispatch-Pin': dispatchPin,
    },
    body: JSON.stringify(payload),
  })
}

// Local storage helpers
export function loadStorageJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

export function saveStorageJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore quota errors
  }
}

export function rememberSubmittedSosId(id) {
  if (!id) return
  const current = loadStorageJson(STORAGE_KEYS.MY_SOS_IDS, [])
  const next = [id, ...current.filter((item) => item !== id)].slice(0, 12)
  saveStorageJson(STORAGE_KEYS.MY_SOS_IDS, next)
}

export function loadPendingSosQueue() {
  const raw = loadStorageJson(STORAGE_KEYS.PENDING_SOS, [])
  if (!raw) return []
  return Array.isArray(raw) ? raw : [raw]
}

export function savePendingSosQueue(queue) {
  if (!queue.length) {
    try {
      localStorage.removeItem(STORAGE_KEYS.PENDING_SOS)
    } catch {
      // Ignore storage errors
    }
    return
  }
  saveStorageJson(STORAGE_KEYS.PENDING_SOS, queue)
}

export function getSavedDispatchPin() {
  try {
    return sessionStorage.getItem(STORAGE_KEYS.DISPATCH_PIN) || ''
  } catch {
    return ''
  }
}

export function setSavedDispatchPin(pin) {
  try {
    if (pin) {
      sessionStorage.setItem(STORAGE_KEYS.DISPATCH_PIN, pin)
    } else {
      sessionStorage.removeItem(STORAGE_KEYS.DISPATCH_PIN)
    }
  } catch {
    // Ignore storage issues
  }
}
