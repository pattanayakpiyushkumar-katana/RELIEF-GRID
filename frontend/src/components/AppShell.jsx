import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import CommandSidebar from './CommandSidebar'
import MobileBottomNav from './MobileBottomNav'
import Navbar from './Navbar'

const AUTHORITY_PREFIXES = ['/dashboard', '/map', '/rescue', '/simulator', '/resources']

export default function AppShell({ children }) {
  const location = useLocation()
  const isAuthority = AUTHORITY_PREFIXES.some((prefix) => location.pathname.startsWith(prefix))
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  if (isAuthority) {
    return (
      <div className="rg-command-shell rg-dark flex min-h-screen flex-col">
        <Navbar isAuthority onToggleSidebar={() => setSidebarOpen(true)} />
        <div className="flex flex-1">
          <CommandSidebar mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
          <main id="main-content" className="min-w-0 flex-1">
            {children}
          </main>
        </div>
        <footer className="border-t border-[#223352] bg-[#060b14] px-4 py-3 text-center text-xs text-slate-300">
          RELIEFGRID Command · Prototype only. In an emergency call{' '}
          <a href="tel:112" className="font-semibold text-white underline underline-offset-2">
            112
          </a>
          .
        </footer>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f5f7fa] text-slate-900">
      <Navbar isAuthority={false} />
      <main id="main-content" className="flex-1 pb-20 md:pb-0">
        {children}
      </main>
      <footer className="mb-16 border-t border-[#223352] bg-[#060b14] px-4 py-4 text-center text-xs text-slate-300 md:mb-0">
        RELIEFGRID — Every Request Matters. Every Response Counts. · Prototype only. In an emergency call{' '}
        <a href="tel:112" className="font-semibold text-white underline underline-offset-2">
          112
        </a>
        .
      </footer>
      <MobileBottomNav />
    </div>
  )
}
