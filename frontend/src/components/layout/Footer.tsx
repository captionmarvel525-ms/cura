import { ArrowUp, Activity, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'

export function Footer() {
  return (
    <footer className="border-t border-line bg-surface/60">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-primary">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold">Cura · medication reconciliation demo</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted">
              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
              Synthetic data. Not medical advice. Not a medical device.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-muted">
          <Link to="/faq" className="hover:text-text">FAQ &amp; flag meanings</Link>
          <Link to="/lab" className="hover:text-text">Accessibility lab</Link>
          <a href="#top" className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 hover:text-text">
            <ArrowUp className="h-3 w-3" aria-hidden="true" />
            Back to top
          </a>
        </div>
      </div>
    </footer>
  )
}
