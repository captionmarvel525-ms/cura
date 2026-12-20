import {
  ArrowLeftRight,
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Clock3,
  EyeOff,
  MessageCircleQuestion,
  ScanLine,
  Sparkles,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import type { FlagStatus, FlagType } from '../lib/types'
import { FLAG_LABEL, STATUS_LABEL, cn } from '../lib/utils'

const TYPE_META: Record<FlagType, { icon: LucideIcon; classes: string; dot: string }> = {
  DOSE_INCREASED: {
    icon: ArrowUpRight,
    classes: 'border-primary/30 bg-primary-soft/70 text-primary',
    dot: 'bg-primary',
  },
  DOSE_DECREASED: {
    icon: ArrowDownRight,
    classes: 'border-primary/30 bg-primary-soft/70 text-primary',
    dot: 'bg-primary',
  },
  FREQUENCY_CHANGED: {
    icon: ArrowLeftRight,
    classes: 'border-primary/30 bg-primary-soft/70 text-primary',
    dot: 'bg-primary',
  },
  NEW_MEDICINE: {
    icon: Sparkles,
    classes: 'border-primary/30 bg-primary-soft/70 text-primary',
    dot: 'bg-primary',
  },
  NOT_LISTED_LATER: {
    icon: EyeOff,
    classes: 'border-warning/30 bg-warning-soft/80 text-warning',
    dot: 'bg-warning',
  },
  OUTDATED_COURSE: {
    icon: CalendarClock,
    classes: 'border-error/30 bg-error-soft/80 text-error',
    dot: 'bg-error',
  },
  LOW_CONFIDENCE: {
    icon: ScanLine,
    classes: 'border-warning/30 bg-warning-soft/80 text-warning',
    dot: 'bg-warning',
  },
  VERIFIED: {
    icon: BadgeCheck,
    classes: 'border-verified/30 bg-verified-soft/80 text-verified',
    dot: 'bg-verified',
  },
}

const STATUS_META: Record<FlagStatus, { icon: LucideIcon; classes: string }> = {
  open: { icon: Clock3, classes: 'border-warning/30 bg-warning-soft/80 text-warning' },
  approved: { icon: CheckCircle2, classes: 'border-verified/30 bg-verified-soft/80 text-verified' },
  rejected: { icon: XCircle, classes: 'border-error/30 bg-error-soft/80 text-error' },
  needs_info: { icon: MessageCircleQuestion, classes: 'border-primary/30 bg-primary-soft/70 text-primary' },
}

export function FlagBadge({ type, className, showText = true }: { type: FlagType; className?: string; showText?: boolean }) {
  const meta = TYPE_META[type]
  const Icon = meta.icon
  return (
    <span className={cn('status-pill', meta.classes, className)} title={FLAG_LABEL[type]}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {showText ? <span>{FLAG_LABEL[type]}</span> : <span className="sr-only">{FLAG_LABEL[type]}</span>}
    </span>
  )
}

export function FlagDot({ type }: { type: FlagType }) {
  const Icon = TYPE_META[type].icon
  return (
    <span className={cn('inline-flex h-5 w-5 items-center justify-center rounded-md', TYPE_META[type].classes)}>
      <Icon className="h-3 w-3" aria-hidden="true" />
    </span>
  )
}

export function StatusBadge({ status, className }: { status: FlagStatus; className?: string }) {
  const meta = STATUS_META[status]
  const Icon = meta.icon
  return (
    <span className={cn('status-pill', meta.classes, className)}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{STATUS_LABEL[status]}</span>
    </span>
  )
}

export function ReviewedBadge({ type }: { type: FlagType }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-verified">
      <BadgeCheck className="h-4 w-4" aria-hidden="true" />
      {FLAG_LABEL[type]}
    </span>
  )
}

export { TYPE_META }
