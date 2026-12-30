import { cn } from '../../lib/utils'

export function PageHeader({
  title,
  description,
  eyebrow,
  badges,
  actions,
  dark = false,
  className,
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <p
            className={cn(
              'text-[11px] font-bold uppercase tracking-wider',
              dark ? 'text-sky-300' : 'text-red-800'
            )}
          >
            {eyebrow}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1
            className={cn(
              'text-2xl font-extrabold tracking-tight sm:text-3xl',
              dark ? 'text-white' : 'text-slate-950'
            )}
          >
            {title}
          </h1>
          {badges}
        </div>
        {description && (
          <p className={cn('max-w-2xl text-xs sm:text-sm', dark ? 'text-slate-300' : 'text-slate-700')}>
            {description}
          </p>
        )}
      </div>

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
