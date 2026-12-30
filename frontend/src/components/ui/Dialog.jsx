import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from './Button'

export function Modal({ open, onClose, title, description, children, dark = false, maxWidth = 'max-w-lg' }) {
  const titleId = useId()
  const descId = useId()
  const closeBtnRef = useRef(null)
  const previousFocusRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    previousFocusRef.current = document.activeElement
    closeBtnRef.current?.focus()

    function handleKey(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('keydown', handleKey)
      if (previousFocusRef.current instanceof HTMLElement) {
        previousFocusRef.current.focus()
      }
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          'max-h-[90vh] w-full overflow-y-auto rounded-lg border p-5 shadow-2xl',
          maxWidth,
          dark
            ? 'rg-dark border-[#2f4263] bg-[#0c1526] text-slate-100'
            : 'border-slate-300 bg-white text-slate-900'
        )}
      >
        <div
          className={cn(
            'mb-4 flex items-start justify-between gap-3 border-b pb-3',
            dark ? 'border-[#223352]' : 'border-slate-200'
          )}
        >
          <div>
            <h3 id={titleId} className="text-base font-bold">
              {title}
            </h3>
            {description && (
              <p id={descId} className={cn('mt-0.5 text-xs', dark ? 'text-slate-300' : 'text-slate-600')}>
                {description}
              </p>
            )}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className={cn(
              'inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent transition-colors',
              dark
                ? 'text-slate-300 hover:border-slate-600 hover:bg-slate-800 hover:text-white'
                : 'text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-950'
            )}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export const Dialog = Modal

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmVariant = 'primary',
  dark = false,
  loading = false,
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} description={description} dark={dark} maxWidth="max-w-md">
      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button type="button" variant={dark ? 'darkSecondary' : 'secondary'} onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button type="button" variant={confirmVariant} loading={loading} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
