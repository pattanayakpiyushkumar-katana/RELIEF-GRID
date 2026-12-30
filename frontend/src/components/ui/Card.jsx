import { cn } from '../../lib/utils'

export function Card({
  children,
  dark = false,
  variant = 'default',
  className,
  ...props
}) {
  const lightVariants = {
    default: 'border-slate-300 bg-white text-slate-900 shadow-[var(--rg-shadow-xs)]',
    elevated: 'border-slate-300 bg-white text-slate-900 shadow-[var(--rg-shadow-sm)]',
    subtle: 'border-slate-300 bg-[#f5f7fa] text-slate-900',
    urgent: 'border-red-300 border-l-4 border-l-red-700 bg-white text-slate-900 shadow-[var(--rg-shadow-xs)]',
  }

  const darkVariants = {
    default: 'border-[#223352] bg-[#0c1526] text-slate-100',
    elevated: 'border-[#2b4066] bg-[#111d33] text-slate-100 shadow-[var(--rg-shadow-cmd)]',
    subtle: 'border-[#223352] bg-[#060b14] text-slate-100',
    urgent: 'border-red-500/50 border-l-4 border-l-red-600 bg-[#0c1526] text-slate-100',
  }

  return (
    <div
      className={cn(
        'rounded-lg border transition-colors',
        dark ? darkVariants[variant] || darkVariants.default : lightVariants[variant] || lightVariants.default,
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ children, className, dark = false }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3',
        dark ? 'border-[#223352]' : 'border-slate-200',
        className
      )}
    >
      {children}
    </div>
  )
}

export function CardTitle({ children, className, as: Tag = 'h2' }) {
  return <Tag className={cn('text-sm font-bold tracking-tight sm:text-base', className)}>{children}</Tag>
}

export function CardDescription({ children, dark = false, className }) {
  return (
    <p className={cn('text-xs', dark ? 'text-slate-300' : 'text-slate-600', className)}>
      {children}
    </p>
  )
}

export function CardContent({ children, className }) {
  return <div className={cn('p-4', className)}>{children}</div>
}

export function CardFooter({ children, dark = false, className }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3',
        dark ? 'border-[#223352]' : 'border-slate-200',
        className
      )}
    >
      {children}
    </div>
  )
}
