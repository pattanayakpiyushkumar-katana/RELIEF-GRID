import { cn } from '../lib/utils'

export function DistributionBarChart({ items, dark = true, emptyLabel = 'No data available' }) {
  const maxVal = Math.max(1, ...items.map((item) => item.value))
  const total = items.reduce((sum, item) => sum + item.value, 0)

  if (!items.length || total === 0) {
    return (
      <p className={cn('py-5 text-center text-xs', dark ? 'text-slate-400' : 'text-slate-600')}>
        {emptyLabel}
      </p>
    )
  }

  return (
    <ul className="space-y-3" aria-label="Distribution chart">
      {items.map((item) => {
        const pct = Math.round((item.value / maxVal) * 100)
        return (
          <li key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={cn('font-medium', dark ? 'text-slate-200' : 'text-slate-800')}>
                {item.label}
              </span>
              <span className={cn('font-mono font-semibold tabular-nums', dark ? 'text-slate-100' : 'text-slate-900')}>
                {item.value}
                {item.suffix || ''}
              </span>
            </div>
            <div
              className={cn(
                'h-2 w-full overflow-hidden rounded-sm',
                dark ? 'bg-slate-800' : 'bg-slate-200'
              )}
              role="presentation"
            >
              <div
                className="h-full rounded-sm transition-all duration-300"
                style={{
                  width: `${item.value > 0 ? Math.max(4, pct) : 0}%`,
                  backgroundColor: item.color || '#dc2626',
                }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function ComparisonBarChart({ rows }) {
  const maxVal = Math.max(1, ...rows.flatMap((row) => [row.before, row.after]))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-xs bg-slate-400" />
          Baseline (Before)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-xs bg-amber-400" />
          Simulated (After)
        </span>
      </div>

      <ul className="space-y-3" aria-label="Before and after simulation comparison">
        {rows.map((row) => {
          const beforePct = Math.round((row.before / maxVal) * 100)
          const afterPct = Math.round((row.after / maxVal) * 100)
          const delta = row.after - row.before
          const deltaLabel = delta > 0 ? `+${delta}` : `${delta}`
          return (
            <li
              key={row.label}
              className="rounded-lg border border-[#24324a] bg-[#070d18] p-3"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-100">{row.label}</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {row.before} → <strong className="text-amber-300">{row.after}</strong> {row.unit}{' '}
                  <span className={delta > 0 ? 'text-red-300' : delta < 0 ? 'text-emerald-300' : 'text-slate-400'}>
                    ({deltaLabel})
                  </span>
                </span>
              </div>
              <div className="space-y-1.5" role="presentation">
                <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-800">
                  <div
                    className="h-full rounded-sm bg-slate-400 transition-all duration-300"
                    style={{ width: `${Math.max(3, beforePct)}%` }}
                  />
                </div>
                <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-800">
                  <div
                    className="h-full rounded-sm bg-amber-400 transition-all duration-300"
                    style={{ width: `${Math.max(3, afterPct)}%` }}
                  />
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
