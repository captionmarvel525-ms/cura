import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { FLAG_MEANING, FLAG_LABEL, TYPE_ORDER } from '../lib/utils'
import { useToast } from '../context/ToastContext'
import { Button } from './ui/button'

const TONE: Record<string, string> = {
  DOSE_INCREASED: 'bg-primary',
  DOSE_DECREASED: 'bg-primary',
  FREQUENCY_CHANGED: 'bg-primary',
  NEW_MEDICINE: 'bg-primary',
  NOT_LISTED_LATER: 'bg-warning',
  OUTDATED_COURSE: 'bg-error',
  LOW_CONFIDENCE: 'bg-warning',
  VERIFIED: 'bg-verified',
}

export function FlagLegend({ includeLowConfidence = false }: { includeLowConfidence?: boolean }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {TYPE_ORDER.filter((type) => includeLowConfidence || type !== 'LOW_CONFIDENCE').map((type) => (
        <li key={type} className="flex items-start gap-2 text-xs leading-relaxed text-muted">
          <span className={`status-dot mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE[type]}`} aria-hidden="true" />
          <span>
            <strong className="font-semibold text-text">{FLAG_LABEL[type]}.</strong> {FLAG_MEANING[type]}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  const { toast } = useToast()

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      toast({ title: 'Copied', description: value, variant: 'success', duration: 3000 })
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast({ title: 'Copy failed', description: 'Select the text and copy it manually.', variant: 'error' })
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={copy} aria-label={`${label} ${value}`}>
      {copied ? (
        <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {copied ? 'Copied' : label}
    </Button>
  )
}
