import { FileSearch, Inbox, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, buttonVariants } from './ui/button'
import { cn } from '../lib/utils'

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
  secondary,
}: {
  icon?: LucideIcon
  title: string
  description: string
  actionLabel?: string
  actionTo?: string
  onAction?: () => void
  secondary?: React.ReactNode
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-dashed border-line bg-surface/60 px-6 py-12 text-center">
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-40 w-64 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
        aria-hidden="true"
      />
      <div className="relative mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary-soft text-primary">
        <Icon className="h-7 w-7" aria-hidden="true" />
      </div>
      <h3 className="relative text-base font-bold text-text">{title}</h3>
      <p className="relative mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">{description}</p>
      {actionLabel && actionTo && (
        <Link to={actionTo} className={cn(buttonVariants({ variant: 'primary' }), 'relative mt-5')}>
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <Button className="relative mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
      {secondary && <div className="relative mt-5">{secondary}</div>}
      <div className="relative mt-4 flex items-center justify-center gap-1.5 text-[11px] text-muted">
        <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
        Synthetic demo data only
      </div>
    </div>
  )
}
