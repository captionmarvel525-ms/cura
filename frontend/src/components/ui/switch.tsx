import { cn } from '../../lib/utils'

interface SwitchProps {
  checked: boolean
  onChange: (value: boolean) => void
  label: string
  description?: string
  id?: string
}

export function Switch({ checked, onChange, label, description, id }: SwitchProps) {
  const switchId = id || `switch-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <label htmlFor={switchId} className="cursor-pointer text-sm font-semibold text-text">
          {label}
        </label>
        {description && <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>}
      </div>
      <button
        type="button"
        id={switchId}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors',
          checked ? 'border-primary bg-primary' : 'border-line bg-primary-soft/50',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-4.5 w-4.5 rounded-full bg-surface shadow transition-[left,background-color]',
            checked ? 'left-[22px]' : 'left-0.5',
          )}
          style={{ height: '18px', width: '18px' }}
          aria-hidden="true"
        />
      </button>
    </div>
  )
}
