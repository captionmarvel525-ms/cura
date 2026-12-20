import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  AlignHorizontalSpaceAround,
  ArrowLeftRight,
  Braces,
  FileOutput,
  Filter,
  GitCompareArrows,
  ScanText,
  ShieldCheck,
  Tags,
  UploadCloud,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '../lib/utils'

const STAGES: { label: string; icon: LucideIcon; hint: string }[] = [
  { label: 'Upload', icon: UploadCloud, hint: 'Files received' },
  { label: 'OCR', icon: ScanText, hint: 'Text + confidence' },
  { label: 'Parse', icon: Braces, hint: 'Medication lines' },
  { label: 'Clean', icon: Filter, hint: 'Normalise values' },
  { label: 'Align', icon: AlignHorizontalSpaceAround, hint: 'Group by visit' },
  { label: 'Compare', icon: GitCompareArrows, hint: 'Across dates' },
  { label: 'Classify', icon: Tags, hint: 'Deterministic flags' },
  { label: 'Verify', icon: ShieldCheck, hint: 'Source + confidence' },
  { label: 'Output', icon: FileOutput, hint: 'Review + handover' },
]

export function PipelineStrip({ processing, compact = false }: { processing: boolean; compact?: boolean }) {
  const reduce = useReducedMotion()
  const [stage, setStage] = useState(processing ? 0 : STAGES.length)

  useEffect(() => {
    if (!processing) {
      setStage(STAGES.length)
      return
    }
    if (reduce) {
      setStage(STAGES.length)
      return
    }
    setStage(0)
    let current = 0
    const timer = window.setInterval(() => {
      current += 1
      setStage(current)
      if (current >= STAGES.length) window.clearInterval(timer)
    }, 620)
    return () => window.clearInterval(timer)
  }, [processing, reduce])

  const activeIndex = Math.min(stage, STAGES.length - 1)
  const activeStage = STAGES[activeIndex]
  const statusText = processing && stage < STAGES.length
    ? `Processing stage ${stage + 1} of ${STAGES.length}: ${activeStage.label}`
    : 'Pipeline ready'

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted" aria-live="polite">
          {processing && stage < STAGES.length ? (
            <span className="inline-flex items-center gap-2 text-primary">
              <span className="h-2 w-2 animate-pulse-soft rounded-full bg-primary" aria-hidden="true" />
              {statusText}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-verified" aria-hidden="true" />
              Pipeline ready · deterministic, no LLM
            </span>
          )}
        </p>
        <span className="text-[11px] text-muted">9 stages</span>
      </div>
      <ol
        className={cn(
          'grid gap-2',
          compact ? 'grid-cols-3 sm:grid-cols-9' : 'grid-cols-3 sm:grid-cols-9',
        )}
        aria-label="Medication reconciliation pipeline, nine stages"
      >
        {STAGES.map((item, index) => {
          const state = index < stage ? 'done' : index === stage && processing ? 'active' : 'pending'
          const Icon = item.icon
          return (
            <motion.li
              key={item.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: reduce ? 0 : index * 0.045, duration: 0.3 }}
              className={cn(
                'relative flex min-w-0 flex-col gap-1.5 rounded-xl border px-2.5 py-2 transition-colors',
                state === 'done' && 'border-verified/30 bg-verified-soft/50 text-verified',
                state === 'active' && 'border-primary/50 bg-primary-soft/80 text-primary shadow-soft',
                state === 'pending' && 'border-line bg-surface/60 text-muted',
              )}
              aria-current={state === 'active' ? 'step' : undefined}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-md',
                    state === 'done' && 'bg-verified/15',
                    state === 'active' && 'bg-primary/15',
                    state === 'pending' && 'bg-primary-soft/60',
                  )}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                </span>
                <span className="truncate text-[11px] font-bold">{item.label}</span>
              </span>
              <span className="truncate text-[10px] leading-tight opacity-80">{item.hint}</span>
            </motion.li>
          )
        })}
      </ol>
    </div>
  )
}
