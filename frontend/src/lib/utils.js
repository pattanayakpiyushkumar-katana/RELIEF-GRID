import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export function parseJsonSafe(value, fallback = null) {
  if (!value) return fallback
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

export function formatTimestamp(value) {
  if (!value) return 'Just now'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  // Regional format for Kolkata / India audience
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

export function formatAge(value) {
  if (!value) return 'Just now'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  const diffMin = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000))
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const hours = Math.floor(diffMin / 60)
  const mins = diffMin % 60
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}m ago` : `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export function formatCoords(lat, lng) {
  const latNum = Number(lat)
  const lngNum = Number(lng)
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return 'Not set'
  return `${latNum.toFixed(4)}, ${lngNum.toFixed(4)}`
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2))
}

export function getPriorityMeta(priority) {
  const p = String(priority || 'medium').toLowerCase()
  if (p === 'high' || p === 'critical') {
    return {
      label: 'High',
      color: 'bg-red-950/80 text-red-200 border-red-500/50',
      lightColor: 'bg-red-50 text-red-800 border-red-300',
      hex: '#dc2626',
    }
  }
  if (p === 'medium') {
    return {
      label: 'Medium',
      color: 'bg-amber-950/80 text-amber-200 border-amber-500/50',
      lightColor: 'bg-amber-50 text-amber-900 border-amber-300',
      hex: '#d97706',
    }
  }
  return {
    label: 'Low',
    color: 'bg-emerald-950/80 text-emerald-200 border-emerald-500/50',
    lightColor: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    hex: '#059669',
  }
}

export function getStatusMeta(status) {
  const s = String(status || 'pending').toLowerCase()
  if (s === 'received' || s === 'pending') {
    return {
      label: s === 'received' ? 'Received' : 'Pending Review',
      dark: 'bg-amber-950/80 text-amber-200 border-amber-500/50',
      light: 'bg-amber-50 text-amber-900 border-amber-300',
    }
  }
  if (s === 'under_review') {
    return {
      label: 'Under Review',
      dark: 'bg-amber-950/80 text-amber-200 border-amber-400/50',
      light: 'bg-amber-50 text-amber-900 border-amber-300',
    }
  }
  if (s === 'needs manual review') {
    return {
      label: 'Needs Manual Review',
      dark: 'bg-orange-950/80 text-orange-200 border-orange-500/50',
      light: 'bg-orange-50 text-orange-900 border-orange-300',
    }
  }
  if (s === 'approved') {
    return {
      label: 'Approved',
      dark: 'bg-sky-950/80 text-sky-200 border-sky-500/50',
      light: 'bg-sky-50 text-sky-900 border-sky-300',
    }
  }
  if (s === 'team_assigned') {
    return {
      label: 'Team Assigned',
      dark: 'bg-cyan-950/80 text-cyan-200 border-cyan-500/50',
      light: 'bg-cyan-50 text-cyan-900 border-cyan-300',
    }
  }
  if (s === 'en_route' || s === 'dispatched') {
    return {
      label: s === 'en_route' ? 'En Route' : 'Dispatched',
      dark: 'bg-indigo-950/80 text-indigo-200 border-indigo-500/50',
      light: 'bg-indigo-50 text-indigo-900 border-indigo-300',
    }
  }
  if (s === 'arrived') {
    return {
      label: 'Arrived',
      dark: 'bg-teal-950/80 text-teal-200 border-teal-500/50',
      light: 'bg-teal-50 text-teal-900 border-teal-300',
    }
  }
  if (s === 'completed' || s === 'rescued' || s === 'resolved') {
    const labelMap = {
      completed: 'Completed',
      rescued: 'Rescued',
      resolved: 'Resolved',
    }
    return {
      label: labelMap[s],
      dark: 'bg-emerald-950/80 text-emerald-200 border-emerald-500/50',
      light: 'bg-emerald-50 text-emerald-900 border-emerald-300',
    }
  }
  if (s === 'unable_to_complete') {
    return {
      label: 'Unable to Complete',
      dark: 'bg-red-950/80 text-red-200 border-red-500/50',
      light: 'bg-red-50 text-red-900 border-red-300',
    }
  }
  if (s === 'cancelled') {
    return {
      label: 'Cancelled',
      dark: 'bg-slate-800 text-slate-200 border-slate-500',
      light: 'bg-slate-100 text-slate-800 border-slate-300',
    }
  }
  return {
    label: String(status || 'Received'),
    dark: 'bg-amber-950/80 text-amber-200 border-amber-500/50',
    light: 'bg-amber-50 text-amber-900 border-amber-300',
  }
}

export function formatCategoryLabel(category) {
  const map = {
    rescue: 'Water Rescue',
    medical: 'Medical Aid',
    food_water: 'Food & Water',
    shelter: 'Shelter',
    other: 'Other',
    general: 'General',
  }
  return map[String(category || '').toLowerCase()] || String(category || 'Other')
}
