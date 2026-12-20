import type { PatientOption } from '../lib/hooks'
import { cn } from '../lib/utils'

export function PatientPicker({
  patients,
  value,
  onChange,
  className,
  label = 'Patient record',
}: {
  patients: PatientOption[]
  value: string | null
  onChange: (value: string) => void
  className?: string
  label?: string
}) {
  if (patients.length === 0) return null
  if (patients.length === 1) {
    return (
      <p className={cn('text-xs font-semibold text-muted', className)}>
        {label}: <span className="text-text">{patients[0].name}</span> ·{' '}
        <span className="font-mono">{patients[0].patient_id}</span>
      </p>
    )
  }
  return (
    <label className={cn('flex items-center gap-2 text-xs font-semibold text-muted', className)}>
      {label}
      <select
        value={value || ''}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-text"
      >
        {patients.map((patient) => (
          <option key={patient.patient_id} value={patient.patient_id}>
            {patient.name} · {patient.patient_id}
          </option>
        ))}
      </select>
    </label>
  )
}
