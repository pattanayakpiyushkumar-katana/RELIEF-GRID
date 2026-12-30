import { AlertTriangle, Inbox, Loader2, RefreshCw } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from './Button'

export function LoadingState({ label = 'Loading data...', dark = false, className }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center text-xs',
        dark
          ? 'border-[#2b4066] bg-[#060b14] text-slate-300'
          : 'border-slate-400 bg-[#f5f7fa] text-slate-700',
        className
      )}
    >
      <Loader2 className="h-5 w-5 animate-spin opacity-80" aria-hidden="true" />
      <span className="font-medium">{label}</span>
    </div>
  )
}

export function Skeleton({ dark = false, className }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'rounded-md',
        dark ? 'bg-slate-800/80' : 'bg-slate-200',
        className
      )}
    />
  )
}

export function EmptyState({
  icon: Icon = Inbox,
  title = 'Nothing here yet',
  description,
  actionLabel,
  onAction,
  actionSlot,
  dark = false,
  className,
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center',
        dark
          ? 'border-slate-600 bg-[#060b14] text-slate-300'
          : 'border-slate-400 bg-[#f5f7fa] text-slate-700',
        className
      )}
    >
      <Icon className="h-6 w-6 opacity-75" aria-hidden="true" />
      <p className={cn('text-sm font-bold', dark ? 'text-white' : 'text-slate-950')}>{title}</p>
      {description && <p className="max-w-sm text-xs">{description}</p>}
      {actionLabel && onAction && (
        <Button type="button" size="sm" variant={dark ? 'darkSecondary' : 'secondary'} className="mt-2" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
      {actionSlot && <div className="mt-2">{actionSlot}</div>}
    </div>
  )
}

export function ErrorState({
  title = 'Could not load data',
  message,
  onRetry,
  dark = false,
  className,
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-start gap-2 rounded-lg border p-4 text-xs sm:flex-row sm:items-center sm:justify-between',
        dark
          ? 'border-red-500/50 bg-red-950/60 text-red-100'
          : 'border-red-300 bg-red-50 text-red-950',
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className={cn('mt-0.5 h-4 w-4 shrink-0', dark ? 'text-red-300' : 'text-red-700')} aria-hidden="true" />
        <div>
          <p className="font-bold">{title}</p>
          {message && <p className="mt-0.5 opacity-90">{message}</p>}
        </div>
      </div>
      {onRetry && (
        <Button type="button" size="sm" variant={dark ? 'darkSecondary' : 'secondary'} onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  )
}
