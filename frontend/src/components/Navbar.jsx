import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  Activity,
  Bot,
  Compass,
  Menu,
  PhoneCall,
  Radio,
  ShieldAlert,
  X,
} from 'lucide-react'
import { fetchHealth } from '../lib/api'
import { cn } from '../lib/utils'

const CITIZEN_LINKS = [
  { to: '/', label: 'Home', icon: Compass },
  { to: '/citizen', label: 'Citizen Hub', icon: Activity },
  { to: '/sos', label: 'Send SOS', icon: ShieldAlert },
  { to: '/assistant', label: 'AI Assistant', icon: Bot },
  { to: '/track/DEMO-1', label: 'Track (DEMO)', icon: Radio },
]

export default function Navbar({ isAuthority = false, onToggleSidebar }) {
  const location = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [apiStatus, setApiStatus] = useState('checking')

  useEffect(() => {
    let active = true
    async function check() {
      try {
        await fetchHealth()
        if (active) setApiStatus('ok')
      } catch {
        if (active) setApiStatus('offline')
      }
    }
    check()
    const timer = setInterval(check, 20000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  return (
    <div className="sticky top-0 z-40">
      <a href="#main-content" className="rg-skip-link">
        Skip to main content
      </a>

      {/* Mandatory safety disclaimer with one-tap tel:112 link */}
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-red-800 px-3 py-1.5 text-center text-xs font-semibold text-white">
        <PhoneCall className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Prototype only. In an emergency call{' '}
          <a href="tel:112" className="underline underline-offset-2 hover:text-red-100">
            112
          </a>
          .
        </span>
      </div>

      <header
        className={cn(
          'border-b transition-colors',
          isAuthority
            ? 'border-[#223352] bg-[#060b14] text-slate-100'
            : 'border-slate-300 bg-white text-slate-900'
        )}
      >
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-2">
          <div className="flex items-center gap-2.5">
            {isAuthority && (
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label="Open command centre sidebar"
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-slate-600 text-slate-100 hover:bg-slate-800 lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            )}

            <Link to="/" className="flex min-h-10 shrink-0 items-center gap-2.5 rounded-md">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-red-700 text-white">
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="leading-tight">
                <span className="flex items-center gap-2">
                  <span className="text-sm font-extrabold tracking-tight sm:text-base">
                    RELIEFGRID
                  </span>
                  <span
                    className={cn(
                      'hidden rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase sm:inline-block',
                      isAuthority
                        ? 'border-red-500/50 bg-red-950/70 text-red-200'
                        : 'border-slate-300 bg-slate-100 text-slate-700'
                    )}
                  >
                    {isAuthority ? 'Command' : 'Citizen'}
                  </span>
                </span>
                <span
                  className={cn(
                    'hidden text-[11px] xl:block',
                    isAuthority ? 'text-slate-400' : 'text-slate-600'
                  )}
                >
                  Every Request Matters. Every Response Counts.
                </span>
              </span>
            </Link>
          </div>

          {/* Desktop citizen navigation (Authority routes use CommandSidebar) */}
          {!isAuthority && (
            <nav aria-label="Citizen navigation" className="hidden items-center gap-1 md:flex">
              {CITIZEN_LINKS.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors',
                        isActive
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                      )
                    }
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                )
              })}
            </nav>
          )}

          {/* Right status & portal switch */}
          <div className="flex items-center gap-2">
            <span
              role="status"
              aria-live="polite"
              title="Backend /api/health status"
              className={cn(
                'inline-flex min-h-8 items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold',
                apiStatus === 'ok'
                  ? isAuthority
                    ? 'border-emerald-500/50 bg-emerald-950/70 text-emerald-200'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : apiStatus === 'offline'
                    ? isAuthority
                      ? 'border-red-500/50 bg-red-950/70 text-red-200'
                      : 'border-red-300 bg-red-50 text-red-800'
                    : isAuthority
                      ? 'border-slate-600 bg-slate-900 text-slate-300'
                      : 'border-slate-300 bg-slate-100 text-slate-700'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  apiStatus === 'ok'
                    ? 'bg-emerald-500'
                    : apiStatus === 'offline'
                      ? 'bg-red-500'
                      : 'bg-slate-400'
                )}
              />
              <span className="hidden xs:inline">
                {apiStatus === 'ok' ? 'API Online' : apiStatus === 'offline' ? 'API Offline' : 'Checking'}
              </span>
            </span>

            {isAuthority ? (
              <Link
                to="/citizen"
                className="hidden min-h-9 items-center rounded-md border border-[#4e6485] bg-[#0c1526] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-[#16243d] sm:inline-flex"
              >
                Citizen Portal
              </Link>
            ) : (
              <Link
                to="/dashboard"
                className="hidden min-h-9 items-center rounded-md border border-slate-500 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 md:inline-flex"
              >
                Command Centre
              </Link>
            )}

            {!isAuthority && (
              <button
                type="button"
                onClick={() => setMobileOpen((prev) => !prev)}
                aria-expanded={mobileOpen}
                aria-controls="citizen-mobile-menu"
                aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-slate-400 text-slate-800 hover:bg-slate-100 md:hidden"
              >
                {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>

        {/* Citizen mobile overflow menu (Command Centre link + full route list) */}
        {!isAuthority && mobileOpen && (
          <nav
            id="citizen-mobile-menu"
            aria-label="More navigation"
            className="border-t border-slate-300 bg-white px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-1.5">
              <Link
                to="/dashboard"
                className="flex min-h-11 items-center justify-center rounded-lg border border-slate-900 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              >
                Open Authority Command Centre
              </Link>
            </div>
          </nav>
        )}
      </header>
    </div>
  )
}
