import { cn } from '../../lib/utils'

export const inputClassLight =
  'min-h-10 w-full rounded-md border border-slate-500 bg-white px-3 py-2 text-sm text-slate-900 transition-colors focus:border-blue-600 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70'

export const inputClassDark =
  'min-h-10 w-full rounded-md border border-[#4e6485] bg-[#060b14] px-3 py-2 text-sm text-slate-100 transition-colors focus:border-sky-400 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-900 disabled:opacity-70'

export function Field({ id, label, hint, error, dark = false, children, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label
          htmlFor={id}
          className={cn('block text-xs font-semibold', dark ? 'text-slate-200' : 'text-slate-800')}
        >
          {label}
        </label>
      )}
      {children}
      {hint && !error && (
        <p id={id ? `${id}-hint` : undefined} className={cn('text-xs', dark ? 'text-slate-400' : 'text-slate-600')}>
          {hint}
        </p>
      )}
      {error && (
        <p
          id={id ? `${id}-error` : undefined}
          role="alert"
          className={cn('text-xs font-semibold', dark ? 'text-red-300' : 'text-red-700')}
        >
          {error}
        </p>
      )}
    </div>
  )
}

export function Input({ dark = false, className, invalid = false, ...props }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        dark ? inputClassDark : inputClassLight,
        invalid && (dark ? 'border-red-400' : 'border-red-700'),
        className
      )}
      {...props}
    />
  )
}

export function Textarea({ dark = false, className, invalid = false, ...props }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cn(
        dark ? inputClassDark : inputClassLight,
        invalid && (dark ? 'border-red-400' : 'border-red-700'),
        className
      )}
      {...props}
    />
  )
}

export function Select({ dark = false, className, invalid = false, children, ...props }) {
  return (
    <select
      aria-invalid={invalid || undefined}
      className={cn(
        dark ? inputClassDark : inputClassLight,
        invalid && (dark ? 'border-red-400' : 'border-red-700'),
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
}
