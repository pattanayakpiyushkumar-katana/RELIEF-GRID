import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { cn } from '../../lib/utils'

const ToastContext = createContext({
  showToast: () => {},
})

const TONES = {
  success: {
    icon: CheckCircle2,
    classes: 'border-emerald-500/60 bg-emerald-950 text-emerald-100',
    iconColor: 'text-emerald-300',
  },
  error: {
    icon: AlertTriangle,
    classes: 'border-red-500/60 bg-red-950 text-red-100',
    iconColor: 'text-red-300',
  },
  warning: {
    icon: AlertTriangle,
    classes: 'border-amber-500/60 bg-amber-950 text-amber-100',
    iconColor: 'text-amber-300',
  },
  info: {
    icon: Info,
    classes: 'border-sky-500/60 bg-slate-900 text-slate-100',
    iconColor: 'text-sky-300',
  },
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const idCounter = useRef(1)

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const showToast = useCallback(
    ({ title, description, tone = 'info', duration = 4000 }) => {
      const id = idCounter.current++
      setToasts((prev) => [...prev, { id, title, description, tone }].slice(-4))
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration)
      }
    },
    [dismiss]
  )

  const value = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-20 z-50 flex w-[min(92vw,24rem)] flex-col gap-2 md:bottom-4"
      >
        {toasts.map((toast) => {
          const cfg = TONES[toast.tone] || TONES.info
          const Icon = cfg.icon
          return (
            <div
              key={toast.id}
              role="status"
              className={cn(
                'pointer-events-auto flex items-start gap-2.5 rounded-lg border p-3.5 shadow-xl transition-opacity duration-150',
                cfg.classes
              )}
            >
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', cfg.iconColor)} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-bold">{toast.title}</p>
                {toast.description && <p className="mt-0.5 opacity-90">{toast.description}</p>}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-80 hover:bg-white/10 hover:opacity-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
