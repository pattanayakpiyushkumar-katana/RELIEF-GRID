import { Link, NavLink } from 'react-router-dom'
import {
  ArrowLeft,
  LayoutDashboard,
  Map as MapIcon,
  Package,
  ShieldCheck,
  Sliders,
  Users,
  X,
} from 'lucide-react'
import { cn } from '../lib/utils'

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Command Centre', icon: LayoutDashboard, note: 'Triage & KPIs' },
  { to: '/map', label: 'Disaster Map', icon: MapIcon, note: 'Layers & markers' },
  { to: '/rescue', label: 'Rescue Ops', icon: Users, note: 'Team dispatch' },
  { to: '/simulator', label: 'What-If Sim', icon: Sliders, note: 'DEMO scenarios' },
  { to: '/resources', label: 'Resources', icon: Package, note: 'DEMO stock' },
]

function SidebarBody({ onNavigate }) {
  return (
    <div className="flex h-full flex-col justify-between p-3">
      <div className="space-y-4">
        <p className="px-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Operations
        </p>
        <nav aria-label="Command centre sidebar navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-xs transition-colors',
                    isActive
                      ? 'border-[#334c75] bg-[#16243d] font-bold text-white'
                      : 'border-transparent font-medium text-slate-300 hover:bg-[#0f1a2e] hover:text-white'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate">{item.label}</span>
                  <span className="block truncate text-[10px] font-normal text-slate-400">
                    {item.note}
                  </span>
                </span>
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[#223352] pt-3">
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/40 p-2.5 text-[11px] leading-snug text-amber-100">
          <p className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            Human approval required
          </p>
          <p className="mt-1 text-amber-200/90">
            Every assignment and status change requires dispatcher sign-off.
          </p>
        </div>

        <Link
          to="/citizen"
          onClick={onNavigate}
          className="flex min-h-10 items-center gap-2 rounded-lg border border-[#4e6485] bg-[#0c1526] px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-[#16243d]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Citizen Portal
        </Link>
      </div>
    </div>
  )
}

export default function CommandSidebar({ mobileOpen, onClose }) {
  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[#223352] bg-[#060b14] lg:block">
        <div className="sticky top-[92px] h-[calc(100vh-92px)] overflow-y-auto">
          <SidebarBody />
        </div>
      </aside>

      {/* Mobile / tablet slide-over sidebar */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/70 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose()
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Command centre menu"
            className="flex h-full w-64 max-w-[82vw] flex-col border-r border-[#223352] bg-[#060b14] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#223352] px-4 py-3">
              <span className="text-sm font-extrabold text-white">RELIEFGRID Ops</span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close command sidebar"
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-slate-600 text-slate-200 hover:bg-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarBody onNavigate={onClose} />
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
