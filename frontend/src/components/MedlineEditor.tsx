import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, Save } from 'lucide-react'
import { api } from '../lib/api'
import type { MedLine } from '../lib/types'
import { useToast } from '../context/ToastContext'
import { Button } from './ui/button'
import { Input, Label } from './ui/input'
import { ConfidenceMeter } from './ConfidenceMeter'
import { FREQUENCIES, UNITS, cn } from '../lib/utils'

export function MedlineEditor({
  med,
  onSaved,
  compact = false,
}: {
  med: MedLine
  onSaved?: (med: MedLine) => void
  compact?: boolean
}) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [drug, setDrug] = useState(med.drug)
  const [strength, setStrength] = useState(String(med.strength))
  const [unit, setUnit] = useState(med.unit)
  const [frequency, setFrequency] = useState(med.frequency)
  const [duration, setDuration] = useState(med.duration_days == null ? '' : String(med.duration_days))
  const [instructions, setInstructions] = useState(med.instructions || '')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setDrug(med.drug)
    setStrength(String(med.strength))
    setUnit(med.unit)
    setFrequency(med.frequency)
    setDuration(med.duration_days == null ? '' : String(med.duration_days))
    setInstructions(med.instructions || '')
  }, [med])

  async function save() {
    setBusy(true)
    try {
      const payload: Record<string, unknown> = { drug, strength: Number(strength), unit, frequency, instructions }
      if (duration === '') payload.duration_days = null
      else payload.duration_days = Number(duration)
      const result = await api.patchMedline(med.id, payload)
      onSaved?.(result.medline)
      toast({ title: 'Medication line saved', description: 'The edit is recorded in the audit trail.', variant: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['comparison'] })
      void queryClient.invalidateQueries({ queryKey: ['documents'] })
    } catch (err) {
      toast({ title: 'Could not save', description: err instanceof Error ? err.message : 'Please check the values.', variant: 'error' })
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    setBusy(true)
    try {
      const result = await api.confirmMedline(med.id)
      onSaved?.(result.medline)
      toast({ title: 'Value confirmed', description: 'The original confidence and audit trail are kept.', variant: 'success' })
      void queryClient.invalidateQueries({ queryKey: ['comparison'] })
    } catch (err) {
      toast({ title: 'Could not confirm', description: err instanceof Error ? err.message : 'Try again.', variant: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn('grid gap-4', compact ? 'lg:grid-cols-[1fr_260px]' : 'lg:grid-cols-[1fr_300px]')}>
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-muted">Line {med.line_no}</p>
          <div className="w-40">
            <ConfidenceMeter value={med.confidence} compact />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor={`drug-${med.id}`}>Drug</Label>
            <Input id={`drug-${med.id}`} value={drug} onChange={(event) => setDrug(event.target.value)} autoComplete="off" />
          </div>
          <div>
            <Label htmlFor={`strength-${med.id}`}>Strength</Label>
            <Input id={`strength-${med.id}`} type="number" min="0.01" step="0.01" value={strength} onChange={(event) => setStrength(event.target.value)} />
          </div>
          <div>
            <Label htmlFor={`unit-${med.id}`}>Unit</Label>
            <select
              id={`unit-${med.id}`}
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm"
            >
              {UNITS.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor={`frequency-${med.id}`}>Frequency</Label>
            <select
              id={`frequency-${med.id}`}
              value={frequency}
              onChange={(event) => setFrequency(event.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm"
            >
              {FREQUENCIES.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor={`duration-${med.id}`}>Duration (days)</Label>
            <Input id={`duration-${med.id}`} type="number" min="0" max="3650" value={duration} onChange={(event) => setDuration(event.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor={`instructions-${med.id}`}>Instructions (from source)</Label>
            <Input id={`instructions-${med.id}`} value={instructions} onChange={(event) => setInstructions(event.target.value)} />
          </div>
        </div>
        <div className="mt-3 rounded-xl border border-line bg-bg/60 p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Source text · Doc{med.document_id}:L{med.line_no}</p>
          <p className="mt-1 font-mono text-xs leading-relaxed">{med.source_text || 'No source text recorded.'}</p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void save()} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
            Save edit
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void confirm()} disabled={busy}>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Confirm as read
          </Button>
          {med.edited_at && <span className="self-center text-[10px] text-muted">Edited {new Date(med.edited_at).toLocaleString()}</span>}
        </div>
      </div>
      <div className="min-w-0">
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Image crop</p>
        {med.bbox ? (
          <img
            src={api.cropUrl(med.document_id, med.bbox)}
            alt={`Source crop for ${med.drug}, line ${med.line_no}`}
            className="max-h-52 w-full rounded-xl border border-line bg-surface object-contain p-1"
            loading="lazy"
          />
        ) : (
          <img
            src={api.previewUrl(med.document_id)}
            alt={`Source document preview for line ${med.line_no}`}
            className="max-h-52 w-full rounded-xl border border-line object-contain"
            loading="lazy"
          />
        )}
        {med.confidence < 0.8 && (
          <p className="mt-1.5 rounded-lg border border-warning/30 bg-warning-soft/60 px-2 py-1.5 text-[10px] leading-relaxed text-warning">
            Confidence is below 80%. Compare the image and correct the value. Cura never silently fixes it.
          </p>
        )}
      </div>
    </div>
  )
}
