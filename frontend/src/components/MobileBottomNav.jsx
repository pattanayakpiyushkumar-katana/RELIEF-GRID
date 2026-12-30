import { NavLink } from 'react-router-dom'
import { Activity, Bot, Compass, Radio, ShieldAlert } from 'lucide-react'
import { cn } from '../lib/utils'

const MOBILE_ITEMS = [
  { to: '/', label: 'Home', icon: Compass, end: true },
  { to: '/citizen', label: 'Hub', icon: Activity },
  { to: '/sos', label: 'SOS', icon: ShieldAlert, primary: true },
  { to: '/assistant', label: 'AI', icon: Bot },
  { to: '/track/DEMO-1', label: 'Track', icon: Radio },
]

export default function MobileBottomNav() {
  return (
    <nav
      aria-label="Mobile quick navigation"
      className="rg-safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-300 bg-white/98 px-2 pt-1.5 backdrop-blur-sm md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
        {MOBILE_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[11px] font-semibold transition-colors',
                  item.primary
                    ? isActive
                      ? 'bg-red-800 text-white'
                      : 'bg-red-700 text-white hover:bg-red-800'
                    : isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="leading-none">{item.label}</span>
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}
