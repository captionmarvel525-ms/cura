import { ShieldAlert } from 'lucide-react'

export function DisclaimerBanner() {
  return (
    <div className="border-b border-[#FDBA74]/30 bg-[#1B1206] text-[#FFEDD5]">
      <div className="mx-auto flex h-8 w-full max-w-[1600px] items-center justify-center gap-2 px-4 text-[11px] font-semibold tracking-wide sm:justify-start">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#FDBA74]" aria-hidden="true" />
        <span>Synthetic data. Not medical advice.</span>
        <span className="hidden text-[#FDBA74]/80 sm:inline" aria-hidden="true">
          ·
        </span>
        <span className="hidden text-[10px] font-medium text-[#FFEDD5]/80 sm:inline">
          Cura never prescribes, substitutes or recommends dose changes.
        </span>
      </div>
    </div>
  )
}
