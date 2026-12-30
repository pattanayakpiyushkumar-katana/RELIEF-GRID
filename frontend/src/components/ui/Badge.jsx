import {
  AlertCircle,
  AlertOctagon,
  CheckCircle2,
  Clock,
  Info,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react'
import { cn, getPriorityMeta, getStatusMeta } from '../../lib/utils'

const BADGE_VARIANTS = {
  neutral: 'border-slate-300 bg-slate-100 text-slate-800',
  darkNeutral: 'border-slate-500 bg-slate-800 text-slate-200',
  demo: 'border-amber-400 bg-amber-100 text-amber-950',
  darkDemo: 'border-amber-500/60 bg-amber-950/80 text-amber-200',
  live: 'border-emerald-400 bg-emerald-50 text-emerald-900',
  darkLive: 'border-emerald-500/60 bg-emerald-950/80 text-emerald-200',
  danger: 'border-red-300 bg-red-50 text-red-800',
  darkDanger: 'border-red-500/60 bg-red-950/80 text-red-200',
  info: 'border-sky-300 bg-sky-50 text-sky-900',
  darkInfo: 'border-sky-500/60 bg-sky-950/80 text-sky-200',
}

export function Badge({ children, variant = 'neutral', className }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold leading-5',
        BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral,
        className
      )}
    >
      {children}
    </span>
  )
}

export function PriorityBadge({ priority, score, dark = false, className }) {
  const p = String(priority || 'medium').toLowerCase()
  const meta = getPriorityMeta(p)
  const Icon = p === 'high' || p === 'critical' ? AlertOctagon : p === 'medium' ? AlertCircle : Info

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold leading-5 tabular-nums',
        dark ? meta.color : meta.lightColor,
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>
        {meta.label}
        {score !== undefined && score !== null ? ` · ${score}` : ''}
      </span>
    </span>
  )
}

export function StatusBadge({ status, dark = false, className }) {
  const s = String(status || 'pending').toLowerCase()
  const meta = getStatusMeta(s)

  let Icon = Clock
  if (s === 'needs manual review') Icon = AlertCircle
  else if (s === 'approved') Icon = ShieldCheck
  else if (s === 'dispatched') Icon = Truck
  else if (s === 'rescued' || s === 'resolved') Icon = CheckCircle2
  else if (s === 'cancelled') Icon = XCircle

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold leading-5',
        dark ? meta.dark : meta.light,
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  )
}
