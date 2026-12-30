import { cn } from '../../lib/utils'

export function Tabs({ tabs, active, onChange, dark = false, ariaLabel = 'View options' }) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex flex-wrap gap-1 rounded-lg border p-1',
        dark ? 'border-[#223352] bg-[#060b14]' : 'border-slate-300 bg-slate-100'
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === active
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'min-h-8 cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition-colors',
              isActive
                ? dark
                  ? 'bg-slate-800 text-white'
                  : 'border border-slate-300 bg-white text-slate-950 shadow-xs'
                : dark
                  ? 'text-slate-300 hover:bg-slate-900 hover:text-white'
                  : 'text-slate-700 hover:text-slate-950'
            )}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
