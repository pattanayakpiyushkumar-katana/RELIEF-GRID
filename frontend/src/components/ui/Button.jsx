import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'

const VARIANTS = {
  primary:
    'bg-red-700 text-white border border-red-700 hover:bg-red-800 hover:border-red-800 active:bg-red-900 shadow-xs',
  navy:
    'bg-slate-900 text-white border border-slate-900 hover:bg-slate-800 active:bg-slate-950 shadow-xs',
  secondary:
    'bg-white text-slate-900 border border-slate-500 hover:bg-slate-100 active:bg-slate-200',
  darkSecondary:
    'bg-slate-800 text-slate-100 border border-slate-500 hover:bg-slate-700 active:bg-slate-600',
  dangerOutline:
    'bg-transparent text-red-800 border border-red-700 hover:bg-red-50 active:bg-red-100',
  ghost:
    'bg-transparent text-slate-700 border border-transparent hover:bg-slate-100 hover:text-slate-950',
  darkGhost:
    'bg-transparent text-slate-200 border border-transparent hover:bg-slate-800 hover:text-white',
  emerald:
    'bg-emerald-700 text-white border border-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 shadow-xs',
  amber:
    'bg-amber-700 text-white border border-amber-700 hover:bg-amber-800 active:bg-amber-900 shadow-xs',
}

const SIZES = {
  sm: 'min-h-9 px-3 py-1.5 text-xs rounded-md',
  md: 'min-h-10 px-4 py-2 text-sm rounded-lg',
  lg: 'min-h-12 px-5 py-3 text-base rounded-lg',
  icon: 'h-10 w-10 rounded-lg p-0',
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className,
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-2 font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55',
        VARIANTS[variant] || VARIANTS.primary,
        SIZES[size] || SIZES.md,
        className
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  )
}
