import { AlertTriangle, Check } from 'lucide-react'
import { cn } from '../lib/utils'

export function ConfidenceMeter({
  value,
  showLabel = true,
  compact = false,
  className,
}: {
  value: number
  showLabel?: boolean
  compact?: boolean
  className?: string
}) {
  const pct = Math.round(value * 100)
  const low = value < 0.8
  const Icon = low ? AlertTriangle : Check
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex items-center justify-between gap-2">
        {showLabel && <span className="text-[11px] font-medium text-muted">OCR confidence</span>}
        <span
          className={cn(
            'inline-flex items-center gap-1 text-[11px] font-bold tabular-nums',
            low ? 'text-warning' : 'text-verified',
          )}
        >
          <Icon className="h-3 w-3" aria-hidden="true" />
          {pct}%
          {low && <span className="sr-only">below threshold, verify the source</span>}
        </span>
      </div>
      <div
        role="meter"
        aria-label="OCR confidence"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct} percent${low ? ', below the 80 percent threshold' : ''}`}
        className={cn('mt-1 overflow-hidden rounded-full bg-primary-soft/80', compact ? 'h-1' : 'h-1.5')}
      >
        <div
          className={cn('h-full rounded-full transition-[width] duration-500', low ? 'bg-warning' : 'bg-verified')}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
